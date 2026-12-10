import type { Aprovacao, Conversa as Conv, Mensagem as Msg, Participante } from '@broto/tipos'
import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api'
import { vai } from '../rota'
import { muda, ouveAvisos, useEstado } from '../store'
import { Broto } from '../ui/Broto'
import {
  AguardandoRespostas,
  Bolha,
  CampoMensagem,
  PrecisaDeVoce,
  precisaSeparador,
  Separador,
} from '../ui/Chat'
import { Icone } from '../ui/Icone'
import { sugestoesPara } from '../ui/sugestoes'
import { PainelAgente, PainelCanal } from './PainelAgente'

/** Duas mensagens seguidas do mesmo autor, em menos de dois minutos e sem cartões, se juntam. */
const junta = (m: Msg, ant: Msg | undefined) =>
  Boolean(
    ant &&
      ant.autorId === m.autorId &&
      ant.autorTipo === m.autorTipo &&
      m.criadoEm - ant.criadoEm < 120_000 &&
      !m.partes.some((p) => p.tipo === 'passos'),
  )

export function Conversa({
  id,
  thread,
  painel: painelAberto,
}: {
  id: string
  thread: string | null
  painel: boolean
}) {
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const execucoes = useEstado((e) => e.execucoes)
  const [conversa, setConversa] = useState<Conv | null>(null)
  const [participantes, setParticipantes] = useState<Participante[]>([])
  const [mensagens, setMensagens] = useState<Msg[] | null>(null)
  const [aprovacoes, setAprovacoes] = useState<Aprovacao[]>([])
  const [digitando, setDigitando] = useState(false)
  const [erro, setErro] = useState('')
  const rolagem = useRef<HTMLDivElement>(null)
  const colado = useRef(true)

  useEffect(() => {
    muda(() => ({ aberta: id }))
    let vivo = true
    Promise.all([api.conversa(ws, id), api.mensagens(ws, id), api.aprovacoes(ws)])
      .then(([c, ms, aps]) => {
        if (!vivo) return
        setConversa(c.conversa)
        setParticipantes(c.participantes)
        setMensagens(ms)
        setAprovacoes(aps)
      })
      .catch((e) => setErro(e.message))
    api.lida(ws, id).catch(() => {})
    muda((e) =>
      e.painel
        ? {
            painel: {
              ...e.painel,
              conversas: e.painel.conversas.map((c) => (c.id === id ? { ...c, naoLidas: 0 } : c)),
            },
          }
        : {},
    )
    const para = ouveAvisos((a) => {
      if (a.tipo === 'mensagem' && a.conversaId === id) {
        if (a.mensagem.threadId) {
          setMensagens(
            (ms) =>
              ms?.map((m) =>
                m.id === a.mensagem.threadId ? { ...m, respostas: (m.respostas ?? 0) + 1 } : m,
              ) ?? ms,
          )
        } else {
          setMensagens((ms) => (ms && !ms.some((m) => m.id === a.mensagem.id) ? [...ms, a.mensagem] : ms))
          api.lida(ws, id).catch(() => {})
        }
      }
      if (a.tipo === 'mensagem-alterada' && a.conversaId === id)
        setMensagens(
          (ms) =>
            ms?.map((m) => (m.id === a.mensagem.id ? { ...a.mensagem, respostas: m.respostas } : m)) ?? ms,
        )
      if (a.tipo === 'aprovacao')
        setAprovacoes((l) => [a.aprovacao, ...l.filter((x) => x.id !== a.aprovacao.id)])
      if (a.tipo === 'conversa' && a.conversa.id === id) {
        setConversa((c) => (c ? { ...c, ...a.conversa } : c))
        api
          .conversa(ws, id)
          .then((c) => setParticipantes(c.participantes))
          .catch(() => {})
      }
    })
    return () => {
      vivo = false
      para()
      muda(() => ({ aberta: null }))
    }
  }, [ws, id])

  const ativas = Object.values(execucoes).filter(
    (e) => e.conversaId === id && !e.threadId && ['na_fila', 'rodando', 'esperando'].includes(e.estado),
  )
  const pendentes = aprovacoes.filter((a) => a.estado === 'pendente' && a.conversaId === id)

  // desce sozinho quando chega algo, a não ser que a pessoa tenha subido para ler
  // biome-ignore lint/correctness/useExhaustiveDependencies: rola quando muda o que aparece embaixo
  useEffect(() => {
    const r = rolagem.current
    if (r && colado.current) r.scrollTop = r.scrollHeight
  }, [mensagens?.length, ativas.length, pendentes.length, digitando])

  const agente = useMemo(
    () => (conversa?.agenteId ? (painel?.agentes.find((a) => a.id === conversa.agenteId) ?? null) : null),
    [conversa, painel],
  )
  if (erro) return <p className="pagina erro-texto">{erro}</p>
  if (!conversa || !mensagens || !painel) return <div className="carregando" aria-busy="true" />

  const canal = conversa.tipo === 'canal'
  const nomeConversa = canal ? `#${conversa.nome}` : (agente?.nome ?? conversa.nome)
  const comoFiz = painel.workspace.ajustes.comoFizAberto
  const semPedido = !mensagens.some((m) => m.autorTipo === 'pessoa')
  const pensando = agente && (agente.estado === 'pensando' || ativas.some((e) => e.estado === 'na_fila'))

  return (
    <div className="conversa-tela">
      <section className="conversa-coluna">
        <div
          className="linha-tempo"
          ref={rolagem}
          aria-live="polite"
          onScroll={(e) => {
            const r = e.currentTarget
            colado.current = r.scrollHeight - r.scrollTop - r.clientHeight < 80
          }}
        >
          {semPedido && agente && (
            <div className="vazio-agente">
              <Broto
                cor={agente.cor}
                estado={agente.estado}
                expressao={digitando ? 'attentif' : agente.expressao}
                olhar={digitando ? 'baixo' : undefined}
                agenteId={agente.id}
                tamanho={96}
                seguir={!digitando}
                interativo
                reacao="piscadinha"
              />
              <h2>
                <span className="vazio-cinza">{agente.nome} está pronto.</span>
                <br />
                Peça e veja {agente.nome.length > 10 ? 'o agente' : agente.nome}{' '}
                <em className="palavra-viva">trabalhar</em>.
              </h2>
              <p className="discreto">{agente.funcao || 'Escreve, organiza, lembra e chama colegas.'}</p>
              <div className="vazio-sugestoes">
                {sugestoesPara(agente).map((t) => (
                  <button key={t} type="button" className="sugestao" onClick={() => api.envia(ws, id, t)}>
                    {t}
                  </button>
                ))}
                {painel.habilidades
                  .filter((h) => !h.agenteId || h.agenteId === agente.id)
                  .slice(0, 2)
                  .map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      className="sugestao"
                      onClick={() => api.envia(ws, id, `/${h.nome}`)}
                    >
                      <Icone nome="raio" tamanho={12} /> /{h.nome}
                    </button>
                  ))}
              </div>
            </div>
          )}
          {canal && mensagens.length === 0 && (
            <div className="vazio-agente">
              <span className="canal-icone enorme">
                <Icone nome="hash" tamanho={34} />
              </span>
              <h2>
                <span className="vazio-cinza">#{conversa.nome}</span>
                <br />
                Comece a conversa.
              </h2>
              <p className="discreto">Use @nome para chamar um agente. Todo mundo do canal vê.</p>
            </div>
          )}
          {mensagens.map((m, i) => {
            const ant = mensagens[i - 1]
            const sep = precisaSeparador(m, ant)
            return (
              <div key={m.id} className="linha-msg">
                {sep && <Separador em={m.criadoEm} />}
                <Bolha
                  m={m}
                  aprovacoes={aprovacoes}
                  canal={canal}
                  agrupada={!sep && junta(m, ant)}
                  comoFizAberto={comoFiz}
                  abreThread={(t) => vai(`/w/${ws}/c/${id}/t/${t}`)}
                />
              </div>
            )
          })}
          {pensando && (
            <output className="pensando-linha" aria-label={`${agente.nome} está pensando`}>
              <Broto cor={agente.cor} estado="pensando" tamanho={28} />
              <span className="pensando-texto">
                {agente.atividade || 'Pensando'}
                <span className="reticencias" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
              </span>
            </output>
          )}
        </div>

        <div className="conversa-rodape">
          <PrecisaDeVoce aprovacoes={pendentes} />
          <AguardandoRespostas
            ativas={pendentes.length ? ativas.filter((e) => e.estado !== 'esperando') : ativas}
          />
          <CampoMensagem
            para={nomeConversa}
            agente={agente}
            onDigitando={setDigitando}
            trabalhando={ativas.some((e) => e.estado !== 'esperando')}
            parar={() => {
              for (const e of ativas) if (e.estado !== 'esperando') api.para(ws, e.id)
            }}
            envia={async (t) => {
              colado.current = true
              await api.envia(ws, id, t)
            }}
            placeholder={canal ? `Mensagem para ${nomeConversa} · @ chama um agente` : undefined}
          />
        </div>
      </section>

      {thread ? (
        <Thread
          conversaId={id}
          threadId={thread}
          aprovacoes={aprovacoes}
          canal={canal}
          fecha={() => vai(`/w/${ws}/c/${id}`)}
        />
      ) : painelAberto ? (
        agente ? (
          <PainelAgente key={agente.id} agenteId={agente.id} />
        ) : canal ? (
          <PainelCanal conversa={conversa} participantes={participantes} />
        ) : null
      ) : null}
    </div>
  )
}

function Thread({
  conversaId,
  threadId,
  aprovacoes,
  canal,
  fecha,
}: {
  conversaId: string
  threadId: string
  aprovacoes: Aprovacao[]
  canal: boolean
  fecha: () => void
}) {
  const ws = useEstado((e) => e.ws) as string
  const comoFiz = useEstado((e) => e.painel?.workspace.ajustes.comoFizAberto ?? false)
  const [ms, setMs] = useState<Msg[]>([])
  useEffect(() => {
    api.mensagens(ws, conversaId, threadId).then(setMs)
    return ouveAvisos((a) => {
      if (a.tipo === 'mensagem' && a.mensagem.threadId === threadId)
        setMs((l) => (l.some((m) => m.id === a.mensagem.id) ? l : [...l, a.mensagem]))
    })
  }, [ws, conversaId, threadId])
  return (
    <aside className="painel-direito" aria-label="Thread">
      <header className="painel-topo">
        <span className="painel-titulo">Thread</span>
        <span className="discreto pequeno">{Math.max(0, ms.length - 1)} respostas</span>
        <span className="espaco" />
        <button type="button" className="topo-botao" aria-label="Fechar thread" onClick={fecha}>
          <Icone nome="x" tamanho={16} />
        </button>
      </header>
      <div className="linha-tempo estreita">
        {ms.map((m, i) => (
          <Bolha
            key={m.id}
            m={m}
            aprovacoes={aprovacoes}
            canal={canal}
            agrupada={junta(m, ms[i - 1])}
            comoFizAberto={comoFiz}
          />
        ))}
      </div>
      <div className="conversa-rodape">
        <CampoMensagem
          para="a thread"
          placeholder="Responder na thread"
          envia={async (t) => {
            await api.envia(ws, conversaId, t, threadId)
          }}
        />
      </div>
    </aside>
  )
}

import {
  type Aprovacao,
  type Conversa as Conv,
  type Mensagem as Msg,
  type Participante,
  podeFalar,
  podeNoCanal,
} from '@broto/tipos'
import { useEffect, useMemo, useRef, useState } from 'react'
import { api, ErroApi } from '../api'
import { vai } from '../rota'
import { muda, ouveAvisos, useEstado } from '../store'
import { Broto, reage } from '../ui/Broto'
import { AguardandoRespostas, Bolha, PrecisaDeVoce, precisaSeparador, Separador } from '../ui/Chat'
import { Icone } from '../ui/Icone'
import { sugestoesPara } from '../ui/sugestoes'
import { CampoRascunho } from './CampoRascunho'
import { CartaoComPonteiro } from './CartaoComPonteiro'
import { meuContexto } from './equipe/comum'
import { PainelAgente, PainelCanal } from './PainelAgente'
import { ResumoDeVolta } from './ResumoDeVolta'
import { rascunhos } from './rascunhoNoAparelho'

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
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const execucoes = useEstado((e) => e.execucoes)
  const [conversa, setConversa] = useState<Conv | null>(null)
  const [participantes, setParticipantes] = useState<Participante[]>([])
  const [mensagens, setMensagens] = useState<Msg[] | null>(null)
  const [aprovacoes, setAprovacoes] = useState<Aprovacao[]>([])
  const [digitando, setDigitando] = useState(false)
  const [erro, setErro] = useState('')
  // a região de status oculta da conversa: o leitor de tela lê só o que vai aqui
  const [aviso, setAviso] = useState('')
  const relogioAviso = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const anuncia = (t: string) => {
    clearTimeout(relogioAviso.current)
    setAviso('')
    relogioAviso.current = setTimeout(() => setAviso(t), 50)
  }
  useEffect(() => () => clearTimeout(relogioAviso.current), [])
  // buscar nesta conversa: ⌘F abre; Enter vai para a próxima ocorrência
  const [busca, setBusca] = useState<string | null>(null)
  const [achado, setAchado] = useState(0)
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
      .catch((e) => {
        // conversa apagada ou sem acesso: o rascunho dela some deste aparelho
        const semAcesso = e instanceof ErroApi && (e.status === 403 || e.status === 404)
        if (semAcesso) rascunhos.apagaDaConversa(ws, id)
        setErro(e.message)
      })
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

  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        setBusca((b) => b ?? '')
      }
    }
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  }, [])
  const termo = busca?.trim().toLowerCase() ?? ''
  const achados = useMemo(
    () =>
      termo && mensagens
        ? mensagens.filter((m) => m.texto.toLowerCase().includes(termo)).map((m) => m.id)
        : [],
    [termo, mensagens],
  )
  const atual = achados.length
    ? achados[((achado % achados.length) + achados.length) % achados.length]
    : undefined
  useEffect(() => {
    if (!atual) return
    colado.current = false
    document.getElementById(`msg-${atual}`)?.scrollIntoView({ block: 'center' })
  }, [atual])
  if (erro) return <p className="pagina erro-texto">{erro}</p>
  if (!conversa || !mensagens || !painel) return <div className="carregando" aria-busy="true" />

  const canal = conversa.tipo === 'canal'
  // numa direta em que outro agente respondeu (um pedido entre agentes), cada um aparece com o nome
  const variasVozes =
    canal || new Set(mensagens.filter((x) => x.autorTipo === 'agente').map((x) => x.autorId)).size > 1
  const ctx = meuContexto(painel, eu)
  const podeCanal = (acao: 'enviar' | 'chamar') =>
    !canal || podeNoCanal(acao, eu, ctx, conversa.permissoes ?? []).pode
  const podeEnviar = podeCanal('enviar')
  const podeChamar = podeCanal('chamar')
  const podeFalarAqui = !agente || podeFalar(eu, agente, ctx)
  const nomeConversa = canal ? `#${conversa.nome}` : (agente?.nome ?? conversa.nome)
  const comoFiz = painel.workspace.ajustes.comoFizAberto
  const semPedido = !mensagens.some((m) => m.autorTipo === 'pessoa')
  const pensando = agente && (agente.estado === 'pensando' || ativas.some((e) => e.estado === 'na_fila'))
  // refazer: só na última resposta de agente, e quando ninguém está trabalhando aqui
  const ultimaDoAgente = ativas.length
    ? undefined
    : [...mensagens].reverse().find((m) => m.autorTipo === 'agente')

  return (
    <div className="conversa-tela">
      <section className="conversa-coluna">
        {busca !== null ? (
          <form
            className="busca-conversa"
            onSubmit={(e) => {
              e.preventDefault()
              setAchado((n) => n + 1)
            }}
          >
            <Icone nome="busca" tamanho={15} />
            <input
              autoFocus
              value={busca}
              onChange={(e) => {
                setBusca(e.target.value)
                setAchado(0)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setBusca(null)
                if (e.key === 'Enter' && e.shiftKey) {
                  e.preventDefault()
                  setAchado((n) => n - 1)
                }
              }}
              placeholder={`Buscar em ${nomeConversa}`}
              aria-label="Buscar nesta conversa"
            />
            <span className="discreto pequeno">
              {termo
                ? achados.length
                  ? `${achados.indexOf(atual ?? '') + 1} de ${achados.length}`
                  : 'nada'
                : ''}
            </span>
            <button
              type="button"
              className="botao-icone"
              aria-label="Anterior"
              disabled={!achados.length}
              onClick={() => setAchado((n) => n - 1)}
            >
              <Icone nome="cima" tamanho={15} />
            </button>
            <button
              type="button"
              className="botao-icone"
              aria-label="Próxima"
              disabled={!achados.length}
              onClick={() => setAchado((n) => n + 1)}
            >
              <Icone nome="baixo" tamanho={15} />
            </button>
            <button
              type="button"
              className="botao-icone"
              aria-label="Fechar a busca"
              onClick={() => setBusca(null)}
            >
              <Icone nome="x" tamanho={15} />
            </button>
          </form>
        ) : (
          <button
            type="button"
            className="busca-conversa-abre"
            aria-label="Buscar nesta conversa (⌘F)"
            title="Buscar nesta conversa (⌘F)"
            onClick={() => setBusca('')}
          >
            <Icone nome="busca" tamanho={15} />
          </button>
        )}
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
            <CartaoComPonteiro agente={agente} className="vazio-agente">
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
            </CartaoComPonteiro>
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
              <div
                key={m.id}
                id={`msg-${m.id}`}
                className={`linha-msg ${achados.includes(m.id) ? 'achada' : ''} ${m.id === atual ? 'achada-atual' : ''}`}
              >
                {sep && <Separador em={m.criadoEm} />}
                <Bolha
                  m={m}
                  aprovacoes={aprovacoes}
                  canal={variasVozes}
                  agrupada={!sep && junta(m, ant)}
                  comoFizAberto={comoFiz}
                  abreThread={(t) => vai(`/w/${ws}/c/${id}/t/${t}`)}
                  edita={(mid, t) => api.editaMensagem(ws, mid, t)}
                  aoEditar={agente ? () => reage(agente.id, 'inclina-curioso') : undefined}
                  refaz={m.id === ultimaDoAgente?.id ? () => api.refaz(ws, id).catch(() => {}) : undefined}
                />
              </div>
            )
          })}
          {pensando && (
            <output className="pensando-linha" aria-label={`${agente.nome} está pensando`}>
              <Broto cor={agente.cor} agenteId={agente.id} estado="pensando" tamanho={28} />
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
          <ResumoDeVolta />
          <PrecisaDeVoce aprovacoes={pendentes} />
          <AguardandoRespostas
            ativas={pendentes.length ? ativas.filter((e) => e.estado !== 'esperando') : ativas}
          />
          {!podeEnviar || !podeFalarAqui ? (
            <p className="campo-bloqueado">
              <Icone nome="cadeado" tamanho={14} />
              {!podeEnviar
                ? `Você não pode enviar mensagens em #${conversa.nome}.`
                : `Você não está entre quem pode falar com ${agente?.nome ?? 'este agente'}.`}{' '}
              Peça a quem cuida {canal ? 'do canal' : 'dele'}.
            </p>
          ) : (
            <CampoRascunho
              chave={{ pessoa: eu, ws, conversa: id, thread: null }}
              anuncia={anuncia}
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
              placeholder={
                canal
                  ? podeChamar
                    ? `Mensagem para ${nomeConversa} · @ chama um agente`
                    : `Mensagem para ${nomeConversa} · aqui você não chama agentes`
                  : undefined
              }
            />
          )}
        </div>
      </section>

      {thread ? (
        <Thread
          conversaId={id}
          threadId={thread}
          anuncia={anuncia}
          aprovacoes={aprovacoes}
          canal={variasVozes}
          fecha={() => vai(`/w/${ws}/c/${id}`)}
        />
      ) : painelAberto ? (
        agente ? (
          <PainelAgente key={agente.id} agenteId={agente.id} />
        ) : canal ? (
          <PainelCanal conversa={conversa} participantes={participantes} />
        ) : null
      ) : null}
      <p className="so-leitor" role="status">
        {aviso}
      </p>
    </div>
  )
}

function Thread({
  conversaId,
  threadId,
  anuncia,
  aprovacoes,
  canal,
  fecha,
}: {
  conversaId: string
  threadId: string
  anuncia: (t: string) => void
  aprovacoes: Aprovacao[]
  canal: boolean
  fecha: () => void
}) {
  const ws = useEstado((e) => e.ws) as string
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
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
        <CampoRascunho
          chave={{ pessoa: eu, ws, conversa: conversaId, thread: threadId }}
          anuncia={anuncia}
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

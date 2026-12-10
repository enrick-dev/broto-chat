import type { Aprovacao, Conversa as Conv, Mensagem as Msg, Participante } from '@broto/tipos'
import { useEffect, useMemo, useRef, useState } from 'react'
import { type Arquivo, api } from '../api'
import { vai } from '../rota'
import { muda, ouveAvisos, useEstado } from '../store'
import { Broto } from '../ui/Broto'
import { Botao, BotaoIcone, duracao, ESTADO_INFO, Etiqueta } from '../ui/base'
import { Icone } from '../ui/Icone'
import { Composer, Mensagem } from '../ui/pecas'
import { sugestoesPara } from '../ui/sugestoes'

export function Conversa({ id, thread }: { id: string; thread: string | null }) {
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const execucoes = useEstado((e) => e.execucoes)
  const [conversa, setConversa] = useState<Conv | null>(null)
  const [participantes, setParticipantes] = useState<Participante[]>([])
  const [mensagens, setMensagens] = useState<Msg[] | null>(null)
  const [aprovacoes, setAprovacoes] = useState<Aprovacao[]>([])
  const [digitando, setDigitando] = useState(false)
  const [lateral, setLateral] = useState(() => window.innerWidth > 1280)
  const [erro, setErro] = useState('')
  const fim = useRef<HTMLDivElement>(null)
  const [, tique] = useState(0)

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
    const relogio = setInterval(() => tique((n) => n + 1), 15_000)
    return () => {
      vivo = false
      para()
      clearInterval(relogio)
      muda(() => ({ aberta: null }))
    }
  }, [ws, id])

  // biome-ignore lint/correctness/useExhaustiveDependencies: rola quando chega mensagem nova
  useEffect(() => {
    fim.current?.scrollIntoView({ block: 'end' })
  }, [mensagens?.length])

  const agente = useMemo(
    () => (conversa?.agenteId ? (painel?.agentes.find((a) => a.id === conversa.agenteId) ?? null) : null),
    [conversa, painel],
  )
  const ativas = Object.values(execucoes).filter((e) => e.conversaId === id && !e.threadId)
  if (erro) return <p className="pagina erro-texto">{erro}</p>
  if (!conversa || !mensagens || !painel) return <div className="carregando" aria-busy="true" />

  const nomeConversa = conversa.tipo === 'canal' ? `#${conversa.nome}` : (agente?.nome ?? conversa.nome)
  const agentesNoCanal = participantes
    .filter((p) => p.tipo === 'agente')
    .map((p) => painel.agentes.find((a) => a.id === p.id))
    .filter(Boolean)
  const comoFiz = painel.workspace.ajustes.comoFizAberto

  return (
    <div className="conversa">
      <section className="conversa-principal">
        <header className="cabecalho">
          {agente ? (
            <Broto
              cor={agente.cor}
              estado={agente.estado}
              tamanho={42}
              agenteId={agente.id}
              interativo
              // enquanto você escreve, ele olha para o campo e presta atenção
              expressao={digitando && agente.estado === 'parado' ? 'attentif' : agente.expressao}
              olhar={digitando && agente.estado === 'parado' ? 'baixo' : undefined}
            />
          ) : (
            <span className="icone-canal">
              <Icone nome="hash" tamanho={16} />
            </span>
          )}
          <div className="cabecalho-textos">
            <h1>{nomeConversa}</h1>
            <p className={agente ? `papel-texto-${ESTADO_INFO[agente.estado].papel}` : ''}>
              {agente
                ? agente.atividade && agente.estado !== 'parado'
                  ? `${ESTADO_INFO[agente.estado].texto} · ${agente.atividade}`
                  : `${agente.funcao || 'Agente'} · ${ESTADO_INFO[agente.estado].texto}`
                : conversa.descricao ||
                  `${participantes.filter((p) => p.tipo === 'pessoa').length} pessoas · ${agentesNoCanal.length} agentes`}
            </p>
          </div>
          <span className="espaco" />
          {agente && (
            <BotaoIcone
              icone="agente"
              rotulo="Perfil do agente"
              onClick={() => vai(`/w/${ws}/a/${agente.id}`)}
            />
          )}
          <BotaoIcone
            icone="painel"
            rotulo={lateral ? 'Fechar painel' : 'Abrir painel'}
            ativo={lateral}
            onClick={() => setLateral((v) => !v)}
          />
        </header>

        <div className="mensagens" aria-live="polite">
          {mensagens.length === 0 && (
            <div className="conversa-vazia">
              {agente ? (
                <div className="vazio-broto">
                  <span className="balao balao-cima">Oi! Sou {agente.nome}. No que posso ajudar?</span>
                  <Broto
                    cor={agente.cor}
                    estado="parado"
                    tamanho={140}
                    seguir={!digitando}
                    interativo
                    agenteId={agente.id}
                    expressao={digitando ? 'attentif' : agente.expressao}
                    olhar={digitando ? 'baixo' : undefined}
                    reacao="piscadinha"
                  />
                </div>
              ) : (
                <Icone nome="hash" tamanho={40} />
              )}
              <p>
                {agente
                  ? `Peça algo para ${agente.nome}: escrever arquivos, organizar tarefas, lembrar de coisas e chamar colegas.`
                  : 'Comece a conversa. Use @nome para chamar um agente.'}
              </p>
            </div>
          )}
          {mensagens.map((m, i) => {
            const ant = mensagens[i - 1]
            const agrupada = Boolean(
              ant &&
                ant.autorId === m.autorId &&
                ant.autorTipo === m.autorTipo &&
                m.criadoEm - ant.criadoEm < 120_000 &&
                !m.partes.length &&
                !ant.partes.length,
            )
            return (
              <Mensagem
                key={m.id}
                m={m}
                aprovacoes={aprovacoes}
                comoFizAberto={comoFiz}
                agrupada={agrupada}
                abreThread={(t) => vai(`/w/${ws}/c/${id}/t/${t}`)}
              />
            )
          })}
          {agente && (agente.estado === 'pensando' || ativas.some((e) => e.estado === 'na_fila')) && (
            <output className="digitando-agente" aria-label={`${agente.nome} está pensando`}>
              <Broto cor={agente.cor} estado="pensando" tamanho={44} />
              <span className="balao balao-pontos">
                <i />
                <i />
                <i />
              </span>
            </output>
          )}
          {agente && !mensagens.some((m) => m.autorTipo === 'pessoa') && !ativas.length && (
            <div className="sugestoes-inicio">
              <p className="discreto pequeno">Para começar</p>
              <div className="filtros">
                {sugestoesPara(agente).map((t) => (
                  <button key={t} type="button" className="pilula" onClick={() => api.envia(ws, id, t)}>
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
                      className="pilula"
                      onClick={() => api.envia(ws, id, `/${h.nome}`)}
                    >
                      <Icone nome="raio" tamanho={12} /> /{h.nome}
                    </button>
                  ))}
              </div>
            </div>
          )}
          <div ref={fim} />
        </div>

        {ativas.length > 0 && (
          <div className="trabalhando-agora" aria-live="polite">
            {ativas.map((e) => {
              const a = painel.agentes.find((x) => x.id === e.agenteId)
              const passo = e.passos.at(-1)
              return (
                <div key={e.id} className="linha">
                  {a && <Broto cor={a.cor} estado={a.estado} expressao={a.expressao} tamanho={26} />}
                  <span>
                    <strong>{a?.nome}</strong>{' '}
                    {e.estado === 'na_fila'
                      ? 'vai começar já'
                      : e.estado === 'esperando'
                        ? 'espera a sua aprovação'
                        : `${a ? ESTADO_INFO[a.estado].texto : 'trabalhando'}${passo ? ` · ${passo.texto.replace(/`/g, '')}` : ''}`}
                    <span className="discreto"> · {duracao(e.criadoEm)}</span>
                  </span>
                  <span className="espaco" />
                  {e.estado !== 'esperando' && (
                    <Botao tipo="fantasma" pequeno icone="parar" onClick={() => api.para(ws, e.id)}>
                      Parar
                    </Botao>
                  )}
                </div>
              )
            })}
          </div>
        )}

        <Composer
          para={nomeConversa}
          agente={agente}
          onDigitando={setDigitando}
          envia={async (t) => {
            await api.envia(ws, id, t)
          }}
          {...(conversa.tipo === 'canal'
            ? { placeholder: `Mensagem para ${nomeConversa} · use @ para chamar um agente` }
            : {})}
        />
      </section>

      {thread ? (
        <Thread
          conversaId={id}
          threadId={thread}
          aprovacoes={aprovacoes}
          fecha={() => vai(`/w/${ws}/c/${id}`)}
        />
      ) : lateral ? (
        agente ? (
          <PainelAgente agenteId={agente.id} />
        ) : (
          <PainelCanal conversa={conversa} participantes={participantes} />
        )
      ) : null}
    </div>
  )
}

function Thread({
  conversaId,
  threadId,
  aprovacoes,
  fecha,
}: {
  conversaId: string
  threadId: string
  aprovacoes: Aprovacao[]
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
    <aside className="lateral thread" aria-label="Thread">
      <header className="cabecalho">
        <div className="cabecalho-textos">
          <h2>Thread</h2>
          <p>{Math.max(0, ms.length - 1)} respostas</p>
        </div>
        <span className="espaco" />
        <BotaoIcone icone="x" rotulo="Fechar thread" onClick={fecha} />
      </header>
      <div className="mensagens">
        {ms.map((m) => (
          <Mensagem key={m.id} m={m} aprovacoes={aprovacoes} comoFizAberto={comoFiz} />
        ))}
      </div>
      <Composer
        para="a thread"
        placeholder="Responder na thread"
        envia={async (t) => {
          await api.envia(ws, conversaId, t, threadId)
        }}
      />
    </aside>
  )
}

function PainelCanal({ conversa, participantes }: { conversa: Conv; participantes: Participante[] }) {
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const [adiciona, setAdiciona] = useState(false)
  if (!painel) return null
  const agentes = participantes
    .filter((p) => p.tipo === 'agente')
    .map((p) => painel.agentes.find((a) => a.id === p.id))
    .filter((a) => a !== undefined)
  const pessoas = participantes
    .filter((p) => p.tipo === 'pessoa')
    .map((p) => painel.membros.find((m) => m.id === p.id))
    .filter((m) => m !== undefined)
  const fora = painel.agentes.filter((a) => !agentes.some((x) => x.id === a.id))
  return (
    <aside className="lateral" aria-label="Detalhes do canal">
      <header className="cabecalho">
        <div className="cabecalho-textos">
          <h2>#{conversa.nome}</h2>
          <p>{conversa.descricao || 'Sem descrição'}</p>
        </div>
      </header>
      <div className="lateral-rolagem">
        <p className="secao-titulo">AGENTES · {agentes.length}</p>
        <ul className="lista-simples">
          {agentes.map((a) => (
            <li key={a.id}>
              <Broto cor={a.cor} estado={a.estado} expressao={a.expressao} tamanho={26} />
              <span className="item-textos">
                <span className="item-nome">{a.nome}</span>
                <span className={`item-sub papel-texto-${ESTADO_INFO[a.estado].papel}`}>
                  {ESTADO_INFO[a.estado].texto}
                </span>
              </span>
              <BotaoIcone
                icone="x"
                rotulo={`Tirar ${a.nome} do canal`}
                onClick={() => api.participante(ws, conversa.id, { tipo: 'agente', id: a.id, remover: true })}
              />
            </li>
          ))}
        </ul>
        {adiciona ? (
          <ul className="lista-simples">
            {fora.map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  className="item-lista"
                  onClick={() => {
                    api.participante(ws, conversa.id, { tipo: 'agente', id: a.id })
                    setAdiciona(false)
                  }}
                >
                  <Broto cor={a.cor} expressao={a.expressao} tamanho={22} /> {a.nome}
                </button>
              </li>
            ))}
            {fora.length === 0 && <li className="discreto">Todos os agentes já estão aqui.</li>}
          </ul>
        ) : (
          <button type="button" className="item-acao" onClick={() => setAdiciona(true)}>
            <Icone nome="mais" tamanho={15} /> Adicionar agente
          </button>
        )}
        <p className="secao-titulo">PESSOAS · {pessoas.length}</p>
        <ul className="lista-simples">
          {pessoas.map((p) => (
            <li key={p.id}>
              <span className="avatar-pessoa">{p.nome.slice(0, 2).toUpperCase()}</span>
              <span className="item-textos">
                <span className="item-nome">{p.nome}</span>
                <span className="item-sub">{p.cargo}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </aside>
  )
}

function PainelAgente({ agenteId }: { agenteId: string }) {
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const [arquivos, setArquivos] = useState<Arquivo[] | null>(null)
  const [rotinas, setRotinas] = useState<
    { id: string; nome: string; descricao: string; ativa: boolean; proximaEm: number | null }[]
  >([])
  const agente = painel?.agentes.find((a) => a.id === agenteId)
  useEffect(() => {
    api
      .arquivos(ws, agenteId)
      .then(setArquivos)
      .catch(() => setArquivos([]))
    api
      .agente(ws, agenteId)
      .then((d) => setRotinas(d.rotinas))
      .catch(() => {})
    return ouveAvisos((a) => {
      if (a.tipo === 'execucao' && a.execucao.agenteId === agenteId && a.execucao.estado === 'pronta') {
        api
          .arquivos(ws, agenteId)
          .then(setArquivos)
          .catch(() => {})
      }
      if (a.tipo === 'rotina' && a.rotina.agenteId === agenteId)
        api
          .agente(ws, agenteId)
          .then((d) => setRotinas(d.rotinas))
          .catch(() => {})
    })
  }, [ws, agenteId])
  if (!agente || !painel) return null
  const provedor = painel.provedores.find((p) => p.id === agente.provedor)
  return (
    <aside className="lateral" aria-label={`Painel de ${agente.nome}`}>
      <div className="lateral-rolagem">
        <div className="painel-agente-topo">
          <Broto
            cor={agente.cor}
            estado={agente.estado}
            expressao={agente.expressao}
            agenteId={agente.id}
            tamanho={112}
            seguir
            interativo
          />
          <h2>{agente.nome}</h2>
          <p className={`papel-texto-${ESTADO_INFO[agente.estado].papel}`}>
            {agente.funcao || 'Agente'} · {ESTADO_INFO[agente.estado].texto}
          </p>
        </div>
        <p className="secao-titulo">CÉREBRO</p>
        <button type="button" className="linha-config" onClick={() => vai(`/w/${ws}/a/${agente.id}/cerebro`)}>
          <Icone nome="ia" tamanho={16} className="papel-texto-ia" />
          <span>{provedor?.nome ?? agente.provedor}</span>
          <span className="discreto">{agente.provedor === 'demo' ? 'sem IA' : agente.modelo}</span>
          <Icone nome="direita" tamanho={14} />
        </button>
        <p className="secao-titulo">COMPUTADOR</p>
        <div className="computador">
          {arquivos === null ? (
            <p className="discreto">Abrindo…</p>
          ) : arquivos.length === 0 ? (
            <p className="discreto">Pasta vazia. O que {agente.nome} criar aparece aqui.</p>
          ) : (
            <ul>
              {arquivos.slice(0, 8).map((f) => (
                <li key={f.nome}>
                  <Icone nome={f.pasta ? 'pasta' : 'arquivo'} tamanho={14} />
                  {f.pasta ? (
                    <span>{f.nome}/</span>
                  ) : (
                    <a href={api.urlArquivo(ws, agente.id, f.nome)} target="_blank" rel="noreferrer">
                      {f.nome}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
        <p className="secao-titulo">ROTINAS</p>
        {rotinas.length === 0 ? (
          <p className="discreto">Nenhuma rotina. Peça: “todo dia às 9h, me mande um resumo”.</p>
        ) : (
          <ul className="lista-simples">
            {rotinas.map((r) => (
              <li key={r.id}>
                <Icone nome="relogio" tamanho={15} className="papel-texto-agendado" />
                <span className="item-textos">
                  <span className="item-nome">{r.nome}</span>
                  <span className="item-sub">{r.descricao}</span>
                </span>
                {!r.ativa && <Etiqueta papel="neutro">pausada</Etiqueta>}
              </li>
            ))}
          </ul>
        )}
        <button type="button" className="item-acao" onClick={() => vai(`/w/${ws}/a/${agente.id}`)}>
          Abrir perfil completo <Icone nome="direita" tamanho={14} />
        </button>
      </div>
    </aside>
  )
}

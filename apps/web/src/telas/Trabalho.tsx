import type { EstadoTarefa, Execucao, Tarefa } from '@broto/tipos'
import { type FormEvent, useEffect, useState } from 'react'
import { api, type RotinaD } from '../api'
import { vai } from '../rota'
import { ouveAvisos, useEstado } from '../store'
import { Broto } from '../ui/Broto'
import { Botao, Campo, duracao, Etiqueta, Interruptor, quando, Segmentado, Vazio } from '../ui/base'
import { Icone } from '../ui/Icone'
import { PaginaComNav, TopoSecao } from '../ui/Pagina'

const ABAS: [string, string][] = [
  ['agora', 'Agora'],
  ['tarefas', 'Tarefas'],
  ['rotinas', 'Rotinas'],
]

export function Trabalho({ aba }: { aba: string }) {
  const ws = useEstado((e) => e.ws) as string
  const titulos: Record<string, [string, string]> = {
    agora: ['Trabalho', 'O que pede você, o que está em andamento e o que já ficou pronto.'],
    tarefas: ['Tarefas', 'O quadro do time. Arraste, ou peça a um agente para começar uma tarefa.'],
    rotinas: ['Rotinas', 'O que roda sozinho: por horário ou quando alguém chama o endereço da rotina.'],
  }
  const [t, texto] = titulos[aba] ?? titulos.agora ?? ['', '']
  return (
    <PaginaComNav
      titulo="Trabalho"
      atual={aba}
      ir={(k) => vai(`/w/${ws}/trabalho/${k}`)}
      largura={aba === 'tarefas' ? 'larga' : 'media'}
      grupos={[
        {
          itens: ABAS.map(([k, r]) => ({
            chave: k,
            rotulo: r,
            icone: k === 'agora' ? 'tarefas' : k === 'tarefas' ? 'trabalho' : 'relogio',
          })),
        },
      ]}
    >
      {aba !== 'agora' && <TopoSecao titulo={t} texto={texto} />}
      {aba === 'agora' && <Agora />}
      {aba === 'tarefas' && <Tarefas />}
      {aba === 'rotinas' && <Rotinas />}
    </PaginaComNav>
  )
}

const ESTADO_EXEC: Record<
  Execucao['estado'],
  { papel: 'ao-vivo' | 'atencao' | 'pronto' | 'erro' | 'neutro'; texto: string }
> = {
  na_fila: { papel: 'neutro', texto: 'Na fila' },
  rodando: { papel: 'ao-vivo', texto: 'Trabalhando' },
  esperando: { papel: 'atencao', texto: 'Esperando você' },
  pronta: { papel: 'pronto', texto: 'Pronta' },
  falhou: { papel: 'erro', texto: 'Falhou' },
  parada: { papel: 'erro', texto: 'Parada' },
}

/**
 * Tudo o que os agentes fazem, em grupos: o que pede você, o que está em andamento e o que já
 * ficou pronto. Em cima, um pedido rápido para qualquer agente.
 */
function Agora() {
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const [lista, setLista] = useState<Execucao[]>([])
  const [todas, setTodas] = useState(false)
  const [para, setPara] = useState('')
  const [pedido, setPedido] = useState('')
  const [enviando, setEnviando] = useState(false)
  useEffect(() => {
    api
      .execucoes(ws)
      .then(setLista)
      .catch(() => {})
    return ouveAvisos((a) => {
      if (a.tipo === 'execucao')
        setLista((l) =>
          l.some((x) => x.id === a.execucao.id)
            ? l.map((x) => (x.id === a.execucao.id ? a.execucao : x))
            : [a.execucao, ...l],
        )
    })
  }, [ws])
  if (!painel) return null
  const agentes = painel.agentes
  const alvo =
    agentes.find((a) => a.id === para) ??
    agentes.find((a) => a.id === painel.workspace.ajustes.principalId) ??
    agentes[0]
  const recente = Date.now() - 3 * 86_400_000
  const pede = lista.filter(
    (e) => e.estado === 'esperando' || (e.estado === 'falhou' && e.atualizadoEm > recente),
  )
  const andando = lista.filter((e) => e.estado === 'rodando' || e.estado === 'na_fila')
  const prontas = lista.filter(
    (e) =>
      e.estado === 'pronta' || e.estado === 'parada' || (e.estado === 'falhou' && e.atualizadoEm <= recente),
  )

  const manda = async (ev: FormEvent) => {
    ev.preventDefault()
    if (!alvo || !pedido.trim()) return
    setEnviando(true)
    try {
      const c =
        painel.conversas.find((x) => x.tipo === 'direta' && x.agenteId === alvo.id) ??
        (await api.conversaCom(ws, alvo.id))
      await api.envia(ws, c.id, pedido.trim())
      setPedido('')
    } finally {
      setEnviando(false)
    }
  }

  const linha = (e: Execucao) => {
    const a = agentes.find((x) => x.id === e.agenteId)
    const est = ESTADO_EXEC[e.estado]
    const passo = e.passos.at(-1)?.texto.replace(/`/g, '')
    const viva = e.estado === 'rodando' || e.estado === 'na_fila'
    return (
      <li key={e.id}>
        <button
          type="button"
          className={`fio ${e.estado === 'pronta' || e.estado === 'parada' ? 'apagado' : ''}`}
          onClick={() => e.conversaId && vai(`/w/${ws}/c/${e.conversaId}`)}
        >
          {viva ? (
            <span className="girando" />
          ) : e.estado === 'esperando' ? (
            <span className="fio-espera" />
          ) : (
            <Icone
              nome={e.estado === 'pronta' ? 'feito' : 'falhou'}
              tamanho={17}
              className={e.estado === 'pronta' ? 'fio-ok' : 'fio-erro'}
            />
          )}
          <span className="fio-titulo">{e.titulo}</span>
          <span className={`fio-estado papel-texto-${viva && passo ? 'neutro' : est.papel}`}>
            {viva && passo ? passo : est.texto}
          </span>
          <span className="fio-quando">{viva ? duracao(e.criadoEm) : quando(e.atualizadoEm)}</span>
          {a && <Broto cor={a.cor} estado={a.estado} expressao={a.expressao} tamanho={22} />}
        </button>
      </li>
    )
  }

  const grupo = (titulo: string, itens: Execucao[], limite?: number) =>
    itens.length > 0 && (
      <section className="fios-grupo">
        <p className="fios-titulo">
          {titulo} <span className="discreto">{itens.length}</span>
        </p>
        <ul className="fios">{(limite ? itens.slice(0, limite) : itens).map(linha)}</ul>
        {limite && itens.length > limite && (
          <button type="button" className="link-botao fios-mais" onClick={() => setTodas(true)}>
            Mostrar todas ({itens.length})
          </button>
        )}
      </section>
    )

  return (
    <div className="trabalho-agora">
      <h1 className="fios-cabeca">Trabalho</h1>
      <form className="pedido-rapido" onSubmit={manda}>
        <label className="pedido-agente-pilula">
          {alvo && <Broto cor={alvo.cor} expressao={alvo.expressao} tamanho={20} />}
          <select
            value={alvo?.id ?? ''}
            onChange={(e) => setPara(e.target.value)}
            aria-label="Para qual agente"
          >
            {agentes.map((a) => (
              <option key={a.id} value={a.id}>
                {a.nome}
              </option>
            ))}
          </select>
          <Icone nome="baixo" tamanho={12} />
        </label>
        <input
          value={pedido}
          onChange={(e) => setPedido(e.target.value)}
          placeholder="O que você quer que seja feito?"
          aria-label="Pedido"
        />
        <button
          type="submit"
          className="campo-enviar"
          aria-label="Pedir"
          disabled={!pedido.trim() || enviando}
        >
          <Icone nome="enviar" tamanho={15} />
        </button>
      </form>
      {lista.length === 0 ? (
        <Vazio
          titulo="Nada por aqui ainda"
          texto="Quando um agente começar algo, aparece nesta lista."
          estado="parado"
        />
      ) : (
        <>
          {grupo('Precisa de você', pede)}
          {grupo('Trabalhando', andando)}
          {grupo('Prontas', prontas, todas ? undefined : 8)}
        </>
      )}
    </div>
  )
}

const COLUNAS: [EstadoTarefa, string][] = [
  ['a_fazer', 'A fazer'],
  ['fazendo', 'Fazendo'],
  ['revisao', 'Em revisão'],
  ['feita', 'Feito'],
]

function Tarefas() {
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const [tarefas, setTarefas] = useState<Tarefa[]>([])
  const [titulo, setTitulo] = useState('')
  const [agenteId, setAgenteId] = useState('')
  const [aberta, setAberta] = useState<string | null>(null)
  useEffect(() => {
    api
      .tarefas(ws)
      .then(setTarefas)
      .catch(() => {})
    return ouveAvisos((a) => {
      if (a.tipo === 'tarefa')
        setTarefas((l) =>
          l.some((x) => x.id === a.tarefa.id)
            ? l.map((x) => (x.id === a.tarefa.id ? a.tarefa : x))
            : [a.tarefa, ...l],
        )
    })
  }, [ws])
  const cria = async (e: FormEvent) => {
    e.preventDefault()
    if (!titulo.trim()) return
    await api.criaTarefa(ws, { titulo, agenteId: agenteId || null })
    setTitulo('')
  }
  const move = (t: Tarefa, estado: EstadoTarefa) => api.mudaTarefa(ws, t.id, { estado })
  return (
    <section>
      <form className="nova-tarefa" onSubmit={cria}>
        <input
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
          placeholder="Nova tarefa…"
          aria-label="Título da tarefa"
        />
        <select value={agenteId} onChange={(e) => setAgenteId(e.target.value)} aria-label="Para quem">
          <option value="">Sem agente</option>
          {agentes.map((a) => (
            <option key={a.id} value={a.id}>
              {a.nome}
            </option>
          ))}
        </select>
        <Botao tipo="principal" type="submit" icone="mais" pequeno disabled={!titulo.trim()}>
          Criar
        </Botao>
      </form>
      <div className="quadro">
        {COLUNAS.map(([estado, nome]) => {
          const doEstado = tarefas.filter((t) => t.estado === estado)
          return (
            <section
              key={estado}
              className="coluna-quadro"
              aria-label={nome}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                const id = e.dataTransfer.getData('text/plain')
                const t = tarefas.find((x) => x.id === id)
                if (t && t.estado !== estado) move(t, estado)
              }}
            >
              <h2>
                {nome} <span className="discreto">{doEstado.length}</span>
              </h2>
              {doEstado.map((t) => {
                const a = agentes.find((x) => x.id === t.agenteId)
                return (
                  <article
                    key={t.id}
                    className="cartao-tarefa"
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData('text/plain', t.id)}
                  >
                    <button
                      type="button"
                      className="cartao-tarefa-titulo"
                      onClick={() => setAberta(aberta === t.id ? null : t.id)}
                    >
                      {t.titulo}
                    </button>
                    <div className="linha">
                      <span className="discreto">#{t.numero}</span>
                      {a && (
                        <span className="linha pequeno">
                          <Broto cor={a.cor} estado={a.estado} expressao={a.expressao} tamanho={18} />{' '}
                          {a.nome}
                        </span>
                      )}
                      <span className="espaco" />
                      {estado === 'a_fazer' && a && (
                        <Botao
                          pequeno
                          tipo="fantasma"
                          icone="play"
                          onClick={() => api.comecaTarefa(ws, t.id)}
                        >
                          Começar
                        </Botao>
                      )}
                    </div>
                    {aberta === t.id && (
                      <div className="tarefa-detalhe">
                        <select
                          value={t.agenteId ?? ''}
                          onChange={(e) => api.mudaTarefa(ws, t.id, { agenteId: e.target.value || null })}
                          aria-label="Agente"
                        >
                          <option value="">Sem agente</option>
                          {agentes.map((x) => (
                            <option key={x.id} value={x.id}>
                              {x.nome}
                            </option>
                          ))}
                        </select>
                        <select
                          value={t.estado}
                          onChange={(e) => move(t, e.target.value as EstadoTarefa)}
                          aria-label="Etapa"
                        >
                          {COLUNAS.map(([k, n]) => (
                            <option key={k} value={k}>
                              {n}
                            </option>
                          ))}
                        </select>
                        <Botao
                          pequeno
                          tipo="perigo"
                          icone="lixo"
                          onClick={async () => {
                            await api.apagaTarefa(ws, t.id)
                            setTarefas((l) => l.filter((x) => x.id !== t.id))
                          }}
                        >
                          Apagar
                        </Botao>
                      </div>
                    )}
                  </article>
                )
              })}
              {doEstado.length === 0 && <p className="discreto coluna-vazia">Nada aqui.</p>}
            </section>
          )
        })}
      </div>
    </section>
  )
}

const SUGESTOES: [string, string][] = [
  ['0 9 * * 1-5', 'Dias úteis às 9h'],
  ['0 8 * * *', 'Todo dia às 8h'],
  ['0 18 * * 5', 'Sexta às 18h'],
  ['0 * * * *', 'A cada hora'],
]

export function NovaRotina({ agenteId, fecha }: { agenteId?: string; fecha: () => void }) {
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const [agente, setAgente] = useState(agenteId ?? agentes[0]?.id ?? '')
  const [nome, setNome] = useState('')
  const [quando, setQuando] = useState('0 9 * * 1-5')
  const [gatilho, setGatilho] = useState<'agenda' | 'webhook'>('agenda')
  const [instrucao, setInstrucao] = useState('')
  const [erro, setErro] = useState('')
  const cria = async (e: FormEvent) => {
    e.preventDefault()
    setErro('')
    try {
      await api.criaRotina(ws, {
        agenteId: agente,
        nome,
        gatilho,
        instrucao,
        ...(gatilho === 'agenda' ? { quando } : {}),
      })
      fecha()
    } catch (x) {
      setErro((x as Error).message)
    }
  }
  return (
    <form className="nova-rotina" onSubmit={cria}>
      <div className="grade-2">
        <Campo rotulo="Nome">
          <input
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            required
            placeholder="Resumo da manhã"
          />
        </Campo>
        {!agenteId && (
          <Campo rotulo="Agente">
            <select value={agente} onChange={(e) => setAgente(e.target.value)}>
              {agentes.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nome}
                </option>
              ))}
            </select>
          </Campo>
        )}
      </div>
      <div>
        <p className="campo-rotulo">Quando roda</p>
        <Segmentado
          rotulo="Quando roda"
          valor={gatilho}
          opcoes={[
            { valor: 'agenda', texto: 'Num horário' },
            { valor: 'webhook', texto: 'Quando chamarem um endereço' },
          ]}
          muda={setGatilho}
        />
      </div>
      {gatilho === 'agenda' ? (
        <>
          <Campo rotulo="Horário" dica="Formato cron: minuto hora dia mês dia-da-semana.">
            <input value={quando} onChange={(e) => setQuando(e.target.value)} required className="mono" />
          </Campo>
          <div className="filtros">
            {SUGESTOES.map(([c, t]) => (
              <button
                key={c}
                type="button"
                className={`pilula ${quando === c ? 'sel' : ''}`}
                onClick={() => setQuando(c)}
              >
                {t}
              </button>
            ))}
          </div>
        </>
      ) : (
        <p className="discreto pequeno">
          A rotina ganha um endereço secreto. Um POST nele (de um formulário, de outro sistema, do Zapier) faz
          o agente rodar com o corpo do pedido como dado.
        </p>
      )}
      <Campo rotulo="O que fazer">
        <textarea
          value={instrucao}
          onChange={(e) => setInstrucao(e.target.value)}
          required
          rows={3}
          placeholder="Leia os e-mails da manhã e me mande um resumo em 5 linhas."
        />
      </Campo>
      {erro && <p className="erro-texto">{erro}</p>}
      <div className="linha">
        <span className="espaco" />
        <Botao tipo="fantasma" onClick={fecha}>
          Cancelar
        </Botao>
        <Botao tipo="principal" type="submit" icone="ok">
          Criar rotina
        </Botao>
      </div>
    </form>
  )
}

function Rotinas() {
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const [rotinas, setRotinas] = useState<RotinaD[]>([])
  const [nova, setNova] = useState(false)
  useEffect(() => {
    const carrega = () =>
      api
        .rotinas(ws)
        .then(setRotinas)
        .catch(() => {})
    carrega()
    return ouveAvisos((a) => {
      if (a.tipo === 'rotina') carrega()
    })
  }, [ws])
  const ativas = rotinas.filter((r) => r.ativa)
  const paradas = rotinas.filter((r) => !r.ativa)
  const linha = (r: RotinaD) => {
    const a = agentes.find((x) => x.id === r.agenteId)
    return (
      <li key={r.id}>
        {a && <Broto cor={a.cor} estado={a.estado} expressao={a.expressao} tamanho={28} />}
        <span className="item-textos">
          <span className="item-nome">{r.nome}</span>
          <span className="item-sub">
            {a?.nome} · {r.descricao}
            {r.ativa && r.proximaEm ? ` · próxima ${quando(r.proximaEm)}` : ''}
            {r.ultimaEm ? ` · última ${quando(r.ultimaEm)}` : ''}
          </span>
          {r.gatilho === 'webhook' && r.token && <EnderecoWebhook token={r.token} />}
        </span>
        {r.ultimoEstado === 'falhou' && <Etiqueta papel="erro">falhou</Etiqueta>}
        {r.ultimoEstado === 'pronta' && (
          <Etiqueta papel="pronto" icone="ok">
            última ok
          </Etiqueta>
        )}
        <Botao pequeno tipo="fantasma" icone="play" onClick={() => api.rodaRotina(ws, r.id)}>
          Rodar agora
        </Botao>
        {r.quando !== 'uma vez' && r.gatilho !== 'webhook' && (
          <Interruptor
            rotulo={`Rotina ${r.nome} ligada`}
            ligado={r.ativa}
            muda={(v) => api.mudaRotina(ws, r.id, { ativa: v })}
          />
        )}
        <button
          type="button"
          className="botao-icone"
          aria-label={`Apagar ${r.nome}`}
          onClick={async () => {
            await api.apagaRotina(ws, r.id)
            setRotinas((l) => l.filter((x) => x.id !== r.id))
          }}
        >
          <Icone nome="lixo" tamanho={15} />
        </button>
      </li>
    )
  }
  return (
    <section>
      <div className="linha margem-baixo">
        <p className="discreto">
          Rotinas fazem um agente trabalhar sozinho: num horário ou quando alguém chama o endereço da rotina.
          Ele responde na conversa direta com você.
        </p>
        <span className="espaco" />
        <Botao tipo="principal" pequeno icone="mais" onClick={() => setNova(true)}>
          Nova rotina
        </Botao>
      </div>
      {nova && (
        <section className="cartao">
          <NovaRotina fecha={() => setNova(false)} />
        </section>
      )}
      {rotinas.length === 0 && !nova ? (
        <Vazio
          titulo="Nenhuma rotina ainda"
          texto="Por exemplo: todo dia às 8h, o agente resume as notícias do seu setor."
        >
          <Botao tipo="principal" icone="mais" onClick={() => setNova(true)}>
            Nova rotina
          </Botao>
        </Vazio>
      ) : (
        <>
          {ativas.length > 0 && <ul className="lista-rotinas-grande">{ativas.map(linha)}</ul>}
          {paradas.length > 0 && (
            <>
              <p className="secao-titulo">PAUSADAS OU JÁ RODADAS</p>
              <ul className="lista-rotinas-grande">{paradas.map(linha)}</ul>
            </>
          )}
        </>
      )}
    </section>
  )
}

function EnderecoWebhook({ token }: { token: string }) {
  const [copiado, setCopiado] = useState(false)
  const url = api.urlGatilho(token)
  return (
    <span className="webhook">
      <Icone nome="link" tamanho={13} />
      <code title={url}>POST {url.replace(token, `${token.slice(0, 6)}…`)}</code>
      <button
        type="button"
        className="link-botao pequeno"
        onClick={() =>
          navigator.clipboard
            ?.writeText(url)
            .then(() => {
              setCopiado(true)
              setTimeout(() => setCopiado(false), 1500)
            })
            .catch(() => {})
        }
      >
        {copiado ? 'Copiado' : 'Copiar endereço'}
      </button>
    </span>
  )
}

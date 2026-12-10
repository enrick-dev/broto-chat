import type { EstadoTarefa, Execucao, Tarefa } from '@broto/tipos'
import { type FormEvent, useEffect, useState } from 'react'
import { proxima } from '../../../../packages/motor/src/cron'
import { api, type RotinaD } from '../api'
import { vai } from '../rota'
import { ouveAvisos, useEstado } from '../store'
import { Broto } from '../ui/Broto'
import { Botao, Campo, duracao, Etiqueta, hora, Interruptor, quando, Segmentado, Vazio } from '../ui/base'
import { Icone } from '../ui/Icone'
import { PaginaComAbas } from '../ui/Pagina'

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
  const [, texto] = titulos[aba] ?? titulos.agora ?? ['', '']
  return (
    <PaginaComAbas
      titulo="Trabalho"
      texto={texto}
      atual={aba}
      ir={(k) => vai(`/w/${ws}/trabalho/${k}`)}
      largura={aba === 'tarefas' ? 'larga' : 'media'}
      abas={ABAS.map(([k, r]) => ({
        chave: k,
        rotulo: r,
        icone: k === 'agora' ? 'tarefas' : k === 'tarefas' ? 'trabalho' : 'relogio',
      }))}
    >
      {aba === 'agora' && <Agora />}
      {aba === 'tarefas' && <Tarefas />}
      {aba === 'rotinas' && <Rotinas />}
    </PaginaComAbas>
  )
}

const ESTADO_EXEC: Record<
  Execucao['estado'],
  { papel: 'ao-vivo' | 'atencao' | 'pronto' | 'erro' | 'neutro'; texto: string }
> = {
  na_fila: { papel: 'neutro', texto: 'Na fila' },
  rodando: { papel: 'ao-vivo', texto: 'Trabalhando' },
  esperando: { papel: 'atencao', texto: 'Esperando você' },
  pronta: { papel: 'neutro', texto: 'Pronta' },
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
  const recente = Date.now() - 3 * 86_400_000
  const pede = lista.filter(
    (e) => e.estado === 'esperando' || (e.estado === 'falhou' && e.atualizadoEm > recente),
  )
  const andando = lista.filter((e) => e.estado === 'rodando' || e.estado === 'na_fila')
  const prontas = lista.filter(
    (e) =>
      e.estado === 'pronta' || e.estado === 'parada' || (e.estado === 'falhou' && e.atualizadoEm <= recente),
  )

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
          <span className="fio-quem">
            {a ? (
              <Broto cor={a.cor} estado={a.estado} expressao={a.expressao} tamanho={32} />
            ) : (
              <Icone nome="bot" tamanho={18} />
            )}
            <span className="fio-marca">
              {viva ? (
                <span className="girando pequeno" />
              ) : e.estado === 'esperando' ? (
                <span className="fio-espera" />
              ) : (
                <Icone
                  nome={e.estado === 'pronta' ? 'ok' : 'x'}
                  tamanho={10}
                  className={e.estado === 'pronta' ? 'fio-ok' : 'fio-erro'}
                />
              )}
            </span>
          </span>
          <span className="fio-textos">
            <span className="fio-titulo">{e.titulo}</span>
            <span className={`fio-estado papel-texto-${viva && passo ? 'neutro' : est.papel}`}>
              {a?.nome}
              {viva && passo ? ` · ${passo}` : e.estado === 'pronta' ? '' : ` · ${est.texto.toLowerCase()}`}
            </span>
          </span>
          <span className="fio-quando">{viva ? duracao(e.criadoEm) : quando(e.atualizadoEm)}</span>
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
  const [arrastando, setArrastando] = useState<string | null>(null)
  const [sobre, setSobre] = useState<EstadoTarefa | null>(null)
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
    if (!titulo.trim()) {
      ;(e.currentTarget as HTMLFormElement).querySelector('input')?.focus()
      return
    }
    await api.criaTarefa(ws, { titulo, agenteId: agenteId || null })
    setTitulo('')
  }
  // muda na hora; o servidor confirma pelo aviso
  const move = (t: Tarefa, estado: EstadoTarefa) => {
    setTarefas((l) => l.map((x) => (x.id === t.id ? { ...x, estado } : x)))
    return api.mudaTarefa(ws, t.id, { estado })
  }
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
        <Botao tipo="principal" type="submit" icone="mais" pequeno>
          Criar
        </Botao>
      </form>
      <div className="quadro">
        {COLUNAS.map(([estado, nome]) => {
          const doEstado = tarefas.filter((t) => t.estado === estado)
          return (
            <section
              key={estado}
              className={`coluna-quadro ${sobre === estado && arrastando ? 'sobre' : ''}`}
              aria-label={nome}
              onDragOver={(e) => {
                e.preventDefault()
                if (sobre !== estado) setSobre(estado)
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) setSobre(null)
              }}
              onDrop={(e) => {
                const id = e.dataTransfer.getData('text/plain')
                const t = tarefas.find((x) => x.id === id)
                if (t && t.estado !== estado) move(t, estado)
                setSobre(null)
                setArrastando(null)
              }}
            >
              <h2>
                {nome} <span className="discreto">{doEstado.length}</span>
              </h2>
              {doEstado.length === 0 && <p className="coluna-vazia">Arraste uma tarefa para cá</p>}
              {doEstado.map((t) => {
                const a = agentes.find((x) => x.id === t.agenteId)
                return (
                  <article
                    key={t.id}
                    className={`cartao-tarefa ${arrastando === t.id ? 'arrastando' : ''}`}
                    draggable
                    title="Arraste para mudar de etapa"
                    onDragStart={(e) => {
                      e.dataTransfer.setData('text/plain', t.id)
                      e.dataTransfer.effectAllowed = 'move'
                      setArrastando(t.id)
                    }}
                    onDragEnd={() => {
                      setArrastando(null)
                      setSobre(null)
                    }}
                  >
                    <span className="cartao-tarefa-alca" aria-hidden="true">
                      <Icone nome="alca" tamanho={14} />
                    </span>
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
                          <Broto cor={a.cor} estado={a.estado} expressao={a.expressao} tamanho={24} />{' '}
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
  const [apagar, setApagar] = useState<string | null>(null)
  const [vista, setVista] = useState<'lista' | 'semana'>('lista')
  const fuso = useEstado((e) => e.painel?.workspace.ajustes.fuso) ?? 'America/Sao_Paulo'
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
        {/* só o que precisa de atenção ganha selo: a última vez que falhou */}
        <span className="rotina-selo">
          {r.ultimoEstado === 'falhou' && (
            <Etiqueta papel="erro" icone="aviso">
              falhou
            </Etiqueta>
          )}
        </span>
        <Botao pequeno tipo="fantasma" icone="play" onClick={() => api.rodaRotina(ws, r.id)}>
          Rodar agora
        </Botao>
        <span className="rotina-interruptor">
          {r.quando !== 'uma vez' && r.gatilho !== 'webhook' && (
            <Interruptor
              rotulo={`Rotina ${r.nome} ligada`}
              ligado={r.ativa}
              muda={(v) => api.mudaRotina(ws, r.id, { ativa: v })}
            />
          )}
        </span>
        <button
          type="button"
          className={`botao-icone ${apagar === r.id ? 'perigo' : ''}`}
          aria-label={apagar === r.id ? `Confirmar: apagar ${r.nome}` : `Apagar ${r.nome}`}
          title={apagar === r.id ? 'Clique de novo para apagar' : 'Apagar'}
          onClick={async () => {
            if (apagar !== r.id) {
              setApagar(r.id)
              setTimeout(() => setApagar((x) => (x === r.id ? null : x)), 3000)
              return
            }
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
        <Segmentado
          rotulo="Ver as rotinas"
          valor={vista}
          muda={setVista}
          opcoes={[
            { valor: 'lista', texto: 'Lista' },
            { valor: 'semana', texto: 'Semana' },
          ]}
        />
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
      ) : vista === 'semana' ? (
        <SemanaRotinas rotinas={rotinas} fuso={fuso} />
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

/** Os próximos sete dias, com cada vez que uma rotina vai rodar (e o que já rodou hoje). */
function SemanaRotinas({ rotinas, fuso }: { rotinas: RotinaD[]; fuso: string }) {
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const hoje = new Date()
  hoje.setHours(0, 0, 0, 0)
  const ini = hoje.getTime()
  const fim = ini + 7 * 86_400_000
  type Vez = { r: RotinaD; em: number; feita: boolean }
  const vezes: Vez[] = []
  for (const r of rotinas) {
    if (r.ultimaEm && r.ultimaEm >= ini) vezes.push({ r, em: r.ultimaEm, feita: true })
    if (!r.ativa || r.gatilho === 'webhook') continue
    if (r.quando === 'uma vez') {
      if (r.proximaEm && r.proximaEm < fim) vezes.push({ r, em: r.proximaEm, feita: false })
      continue
    }
    let t = Date.now()
    for (let i = 0; i < 40; i++) {
      try {
        t = proxima(r.quando, t, fuso)
      } catch {
        break
      }
      if (t >= fim) break
      vezes.push({ r, em: t, feita: false })
    }
  }
  const dias = Array.from({ length: 7 }, (_, i) => ini + i * 86_400_000)
  return (
    <div className="semana-rotinas">
      {dias.map((d, i) => {
        const doDia = vezes.filter((v) => v.em >= d && v.em < d + 86_400_000).sort((a, b) => a.em - b.em)
        const data = new Date(d)
        return (
          <section key={d} className={`semana-dia ${i === 0 ? 'hoje' : ''}`}>
            <header>
              <span>{i === 0 ? 'Hoje' : data.toLocaleDateString('pt-BR', { weekday: 'short' })}</span>
              <strong>{data.getDate()}</strong>
            </header>
            {doDia.length === 0 ? (
              <p className="discreto pequeno">nada</p>
            ) : (
              doDia.map((v) => {
                const a = agentes.find((x) => x.id === v.r.agenteId)
                const falhou = v.feita && v.r.ultimoEstado === 'falhou'
                return (
                  <div
                    key={`${v.r.id}-${v.em}`}
                    className={`semana-vez ${v.feita ? 'feita' : ''} ${falhou ? 'falhou' : ''}`}
                    title={`${v.r.nome} · ${a?.nome ?? ''}`}
                  >
                    <span className="semana-hora">{hora(v.em)}</span>
                    {a && <Broto cor={a.cor} estado={a.estado} expressao={a.expressao} tamanho={20} />}
                    <span className="semana-nome">{v.r.nome}</span>
                  </div>
                )
              })
            )}
          </section>
        )
      })}
    </div>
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

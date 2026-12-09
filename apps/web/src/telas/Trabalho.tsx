import type { EstadoTarefa, Execucao, Tarefa } from '@broto/tipos'
import { type FormEvent, useEffect, useState } from 'react'
import { api, type RotinaD } from '../api'
import { vai } from '../rota'
import { ouveAvisos, useEstado } from '../store'
import { Broto } from '../ui/Broto'
import { Botao, Campo, duracao, ESTADO_INFO, Etiqueta, Interruptor, quando, Vazio } from '../ui/base'
import { Icone } from '../ui/Icone'

const ABAS: [string, string][] = [
  ['agora', 'Agora'],
  ['tarefas', 'Tarefas'],
  ['rotinas', 'Rotinas'],
  ['agentes', 'Agentes'],
  ['entregas', 'Entregas'],
]

export function Trabalho({ aba }: { aba: string }) {
  const ws = useEstado((e) => e.ws) as string
  return (
    <div className="pagina">
      <header className="pagina-topo">
        <div>
          <h1>Trabalho</h1>
          <p className="discreto">O que cada agente faz agora, o que está na fila e o que vem depois.</p>
        </div>
      </header>
      <nav className="abas" aria-label="Seções">
        {ABAS.map(([k, t]) => (
          <a
            key={k}
            href={`/w/${ws}/trabalho/${k}`}
            className={aba === k ? 'sel' : ''}
            aria-current={aba === k ? 'page' : undefined}
            onClick={(e) => {
              e.preventDefault()
              vai(`/w/${ws}/trabalho/${k}`)
            }}
          >
            {t}
          </a>
        ))}
      </nav>
      {aba === 'agora' && <Agora />}
      {aba === 'tarefas' && <Tarefas />}
      {aba === 'rotinas' && <Rotinas />}
      {aba === 'agentes' && <Equipe />}
      {aba === 'entregas' && <Entregas />}
    </div>
  )
}

const ESTADO_EXEC: Record<
  Execucao['estado'],
  { papel: 'ao-vivo' | 'atencao' | 'pronto' | 'erro' | 'neutro'; texto: string }
> = {
  na_fila: { papel: 'neutro', texto: 'na fila' },
  rodando: { papel: 'ao-vivo', texto: 'trabalhando' },
  esperando: { papel: 'atencao', texto: 'esperando você' },
  pronta: { papel: 'pronto', texto: 'pronta' },
  falhou: { papel: 'erro', texto: 'falhou' },
  parada: { papel: 'neutro', texto: 'parada' },
}

function Agora() {
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes)
  const [lista, setLista] = useState<Execucao[]>([])
  const [filtro, setFiltro] = useState<string>('todas')
  useEffect(() => {
    const carrega = () =>
      api
        .execucoes(ws)
        .then(setLista)
        .catch(() => {})
    carrega()
    return ouveAvisos((a) => {
      if (a.tipo === 'execucao')
        setLista((l) =>
          l.some((x) => x.id === a.execucao.id)
            ? l.map((x) => (x.id === a.execucao.id ? a.execucao : x))
            : [a.execucao, ...l],
        )
    })
  }, [ws])
  const conta = (es: string[]) => lista.filter((e) => es.includes(e.estado)).length
  const filtros: [string, string, string[]][] = [
    ['todas', 'Todas', []],
    ['ativas', 'Trabalhando', ['rodando', 'na_fila']],
    ['esperando', 'Esperando você', ['esperando']],
    ['falhou', 'Falhou', ['falhou']],
  ]
  const ativos = filtros.find((f) => f[0] === filtro)?.[2] ?? []
  const vistas = ativos.length ? lista.filter((e) => ativos.includes(e.estado)) : lista
  return (
    <section>
      <div className="filtros">
        {filtros.map(([k, t, es]) => (
          <button
            key={k}
            type="button"
            className={`pilula ${filtro === k ? 'sel' : ''}`}
            onClick={() => setFiltro(k)}
          >
            {t} {es.length ? conta(es) : lista.length}
          </button>
        ))}
      </div>
      {vistas.length === 0 ? (
        <Vazio
          titulo="Nada por aqui"
          texto="Quando um agente começar algo, aparece nesta lista."
          estado="parado"
        />
      ) : (
        <div className="tabela">
          <div className="tabela-cabeca">
            <span>Agente</span>
            <span>O que faz</span>
            <span>Estado</span>
            <span>Tempo</span>
            <span />
          </div>
          {vistas.map((e) => {
            const a = agentes?.find((x) => x.id === e.agenteId)
            const feitos = e.passos.filter((p) => p.estado === 'feito').length
            const viva = ['rodando', 'na_fila', 'esperando'].includes(e.estado)
            return (
              <div key={e.id} className="tabela-linha">
                <span className="linha">
                  {a && <Broto cor={a.cor} estado={a.estado} tamanho={24} />}
                  <strong>{a?.nome ?? '—'}</strong>
                </span>
                <span className="celula-titulo">
                  <span className="item-nome">{e.titulo}</span>
                  {e.passos.length > 0 && (
                    <span className="progresso" title={`${feitos} de ${e.passos.length} passos`}>
                      <span
                        style={{ width: `${Math.round((feitos / e.passos.length) * 100)}%` }}
                        className={`papel-fundo-${ESTADO_EXEC[e.estado].papel}`}
                      />
                    </span>
                  )}
                  {e.erro && <span className="erro-texto pequeno">{e.erro}</span>}
                </span>
                <span>
                  <Etiqueta papel={ESTADO_EXEC[e.estado].papel}>{ESTADO_EXEC[e.estado].texto}</Etiqueta>
                </span>
                <span className="discreto">{viva ? duracao(e.criadoEm) : quando(e.atualizadoEm)}</span>
                <span className="celula-acoes">
                  {e.conversaId && (
                    <Botao pequeno tipo="fantasma" onClick={() => vai(`/w/${ws}/c/${e.conversaId}`)}>
                      Ver
                    </Botao>
                  )}
                  {viva && e.estado !== 'esperando' && (
                    <Botao pequeno tipo="fantasma" icone="parar" onClick={() => api.para(ws, e.id)}>
                      Parar
                    </Botao>
                  )}
                </span>
              </div>
            )
          })}
        </div>
      )}
    </section>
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
                          <Broto cor={a.cor} estado={a.estado} tamanho={18} /> {a.nome}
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
  const [instrucao, setInstrucao] = useState('')
  const [erro, setErro] = useState('')
  const cria = async (e: FormEvent) => {
    e.preventDefault()
    setErro('')
    try {
      await api.criaRotina(ws, { agenteId: agente, nome, quando, instrucao })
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
      <Campo rotulo="Quando" dica="Formato cron: minuto hora dia mês dia-da-semana.">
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
        {a && <Broto cor={a.cor} estado={a.estado} tamanho={28} />}
        <span className="item-textos">
          <span className="item-nome">{r.nome}</span>
          <span className="item-sub">
            {a?.nome} · {r.descricao}
            {r.ativa && r.proximaEm ? ` · próxima ${quando(r.proximaEm)}` : ''}
          </span>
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
        {r.quando !== 'uma vez' && (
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
          Rotinas fazem um agente trabalhar sozinho, num horário. Ele responde na conversa direta com você.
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

function Equipe() {
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  if (!painel) return null
  return (
    <section className="grade-agentes">
      {painel.agentes.map((a) => {
        const info = ESTADO_INFO[a.estado]
        return (
          <button
            key={a.id}
            type="button"
            className="cartao-agente"
            onClick={() => vai(`/w/${ws}/a/${a.id}`)}
          >
            <Broto cor={a.cor} estado={a.estado} tamanho={64} />
            <strong>{a.nome}</strong>
            <span className="discreto">{a.funcao || 'Agente'}</span>
            <span className={`papel-texto-${info.papel} pequeno`}>
              {a.atividade && a.estado !== 'parado' ? a.atividade : info.texto}
            </span>
          </button>
        )
      })}
    </section>
  )
}

function Entregas() {
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const [lista, setLista] = useState<Awaited<ReturnType<typeof api.entregas>>>([])
  useEffect(() => {
    api
      .entregas(ws)
      .then(setLista)
      .catch(() => {})
  }, [ws])
  if (lista.length === 0)
    return (
      <Vazio
        titulo="Nenhuma entrega ainda"
        texto="Documentos, relatórios e planilhas dos agentes aparecem aqui."
        estado="parado"
      />
    )
  return (
    <ul className="lista-entregas grande">
      {lista.map((e) => {
        const a = agentes.find((x) => x.id === e.agenteId)
        return (
          <li key={e.id}>
            <span className="entrega-icone">
              <Icone nome="arquivo" tamanho={18} />
            </span>
            <span className="item-textos">
              <span className="item-nome">{e.titulo}</span>
              <span className="item-sub">
                {a?.nome ?? '—'} · {quando(e.criadoEm)} · {e.formato.toUpperCase()} · {e.caminho}
              </span>
            </span>
            <a
              className="botao botao-secundario botao-p"
              href={api.urlEntrega(ws, e.id)}
              target="_blank"
              rel="noreferrer"
            >
              Abrir
            </a>
          </li>
        )
      })}
    </ul>
  )
}

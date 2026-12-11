import type { EstadoTarefa, Execucao, Tarefa } from '@broto/tipos'
import { type FormEvent, useEffect, useState } from 'react'
import { descreve, proxima, valida } from '../../../../packages/motor/src/cron'
import { api, type RotinaD } from '../api'
import { vai } from '../rota'
import { ouveAvisos, useEstado } from '../store'
import { Broto } from '../ui/Broto'
import { Botao, Campo, Etiqueta, hora, Interruptor, quando, Segmentado, Vazio } from '../ui/base'
import { DataEscolha, Escolha, HoraEscolha, Numero } from '../ui/Escolha'
import { Icone } from '../ui/Icone'
import { opcoesAgentes } from '../ui/opcoes'
import { PaginaComAbas } from '../ui/Pagina'

const ABAS: [string, string][] = [
  ['tarefas', 'Tarefas'],
  ['rotinas', 'Rotinas'],
]

export function Trabalho({ aba }: { aba: string }) {
  const ws = useEstado((e) => e.ws) as string
  return (
    <PaginaComAbas
      titulo="Trabalho"
      atual={aba}
      ir={(k) => vai(`/w/${ws}/trabalho/${k}`)}
      largura={aba === 'tarefas' ? 'larga' : 'media'}
      abas={ABAS.map(([k, r]) => ({
        chave: k,
        rotulo: r,
        icone: k === 'tarefas' ? 'trabalho' : 'relogio',
      }))}
    >
      {aba === 'tarefas' && <Tarefas />}
      {aba === 'rotinas' && <Rotinas />}
    </PaginaComAbas>
  )
}

const COLUNAS: [EstadoTarefa, string][] = [
  ['a_fazer', 'A fazer'],
  ['fazendo', 'Fazendo'],
  ['revisao', 'Em revisão'],
  ['feita', 'Feito'],
]

/** Prazo em palavras: "hoje", "amanhã", "atrasada 2 dias", "sex, 12 dez". */
function textoPrazo(prazo: number) {
  const hoje = new Date().setHours(0, 0, 0, 0)
  const dias = Math.round((new Date(prazo).setHours(0, 0, 0, 0) - hoje) / 86_400_000)
  if (dias < 0) return { texto: `atrasada ${-dias} ${dias === -1 ? 'dia' : 'dias'}`, papel: 'erro' }
  if (dias === 0) return { texto: 'hoje', papel: 'atencao' }
  if (dias === 1) return { texto: 'amanhã', papel: 'atencao' }
  return {
    texto: new Date(prazo)
      .toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' })
      .replace(/\./g, ''),
    papel: 'neutro',
  }
}
const diaDoInput = (t: number | null) => {
  if (!t) return ''
  const d = new Date(t)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const PESO: Record<Tarefa['prioridade'], number> = { alta: 0, normal: 1, baixa: 2 }

function Tarefas() {
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const membros = useEstado((e) => e.painel?.membros) ?? []
  const [tarefas, setTarefas] = useState<Tarefa[]>([])
  const [titulo, setTitulo] = useState('')
  const [agenteId, setAgenteId] = useState('')
  const [filtro, setFiltro] = useState('')
  const [aberta, setAberta] = useState<string | null>(null)
  const [arrastando, setArrastando] = useState<string | null>(null)
  const [sobre, setSobre] = useState<EstadoTarefa | null>(null)
  const [comentario, setComentario] = useState('')
  const [descricao, setDescricao] = useState<{ id: string; texto: string } | null>(null)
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
  const muda = (t: Tarefa, d: Partial<Tarefa>) => {
    setTarefas((l) => l.map((x) => (x.id === t.id ? { ...x, ...d } : x)))
    return api.mudaTarefa(ws, t.id, d)
  }
  const autor = (c: Tarefa['comentarios'][number]) =>
    c.autorTipo === 'agente'
      ? (agentes.find((a) => a.id === c.autorId)?.nome ?? 'Agente')
      : (membros.find((m) => m.id === c.autorId)?.nome ?? 'Alguém')
  const visiveis = tarefas.filter(
    (t) => !t.arquivada && (!filtro || (filtro === 'sem' ? !t.agenteId : t.agenteId === filtro)),
  )
  const arquivadas = tarefas.filter((t) => t.arquivada).length
  return (
    <section>
      <form className="nova-tarefa" onSubmit={cria}>
        <input
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
          placeholder="Nova tarefa…"
          aria-label="Título da tarefa"
        />
        <Escolha
          rotulo="Para quem"
          valor={agenteId}
          opcoes={opcoesAgentes(agentes, [{ valor: '', rotulo: 'Sem agente' }])}
          muda={setAgenteId}
        />
        <Botao tipo="principal" type="submit" icone="mais" pequeno>
          Criar
        </Botao>
      </form>
      <div className="linha margem-baixo filtros-tarefas">
        <Escolha
          rotulo="Mostrar tarefas de"
          tamanho="p"
          valor={filtro}
          opcoes={opcoesAgentes(agentes, [
            { valor: '', rotulo: 'Todos os agentes' },
            { valor: 'sem', rotulo: 'Sem agente' },
          ])}
          muda={setFiltro}
        />
        <span className="espaco" />
        {arquivadas > 0 && (
          <span className="discreto pequeno">
            {arquivadas} {arquivadas === 1 ? 'arquivada' : 'arquivadas'}
          </span>
        )}
      </div>
      <div className="quadro">
        {COLUNAS.map(([estado, nome]) => {
          const doEstado = visiveis
            .filter((t) => t.estado === estado)
            .sort(
              (x, y) =>
                PESO[x.prioridade] - PESO[y.prioridade] ||
                (x.prazo ?? Number.MAX_SAFE_INTEGER) - (y.prazo ?? Number.MAX_SAFE_INTEGER) ||
                y.numero - x.numero,
            )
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
                {estado === 'feita' && doEstado.length > 0 && (
                  <button
                    type="button"
                    className="link-botao pequeno coluna-acao"
                    onClick={() => api.arquivaFeitas(ws)}
                    title="Tirar as feitas do quadro"
                  >
                    Arquivar
                  </button>
                )}
              </h2>
              {doEstado.length === 0 && <p className="coluna-vazia">Arraste uma tarefa para cá</p>}
              {doEstado.map((t) => {
                const a = agentes.find((x) => x.id === t.agenteId)
                const p = t.prazo && t.estado !== 'feita' ? textoPrazo(t.prazo) : null
                return (
                  <article
                    key={t.id}
                    className={`cartao-tarefa prioridade-${t.prioridade} ${arrastando === t.id ? 'arrastando' : ''}`}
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
                      aria-expanded={aberta === t.id}
                      onClick={() => {
                        setAberta(aberta === t.id ? null : t.id)
                        setComentario('')
                        setDescricao(null)
                      }}
                    >
                      {t.prioridade === 'alta' && (
                        <span className="marca-prioridade" title="Prioridade alta">
                          <Icone nome="bandeira" tamanho={12} />
                        </span>
                      )}
                      {t.titulo}
                    </button>
                    <div className="linha">
                      <span className="discreto">#{t.numero}</span>
                      {p && (
                        <span className={`prazo-tarefa papel-texto-${p.papel}`}>
                          <Icone nome="calendario" tamanho={12} /> {p.texto}
                        </span>
                      )}
                      {t.comentarios.length > 0 && (
                        <span className="discreto pequeno">
                          <Icone nome="conversa" tamanho={12} /> {t.comentarios.length}
                        </span>
                      )}
                      <span className="espaco" />
                      {a && (
                        <span className="linha pequeno" title={a.nome}>
                          <Broto
                            cor={a.cor}
                            agenteId={a.id}
                            estado={a.estado}
                            expressao={a.expressao}
                            tamanho={24}
                          />
                        </span>
                      )}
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
                        {descricao?.id === t.id ? (
                          <form
                            className="tarefa-descricao"
                            onSubmit={async (e) => {
                              e.preventDefault()
                              await muda(t, { descricao: descricao.texto })
                              setDescricao(null)
                            }}
                          >
                            <textarea
                              autoFocus
                              rows={3}
                              value={descricao.texto}
                              onChange={(e) => setDescricao({ id: t.id, texto: e.target.value })}
                              aria-label="Detalhes da tarefa"
                            />
                            <span className="linha">
                              <span className="espaco" />
                              <Botao pequeno tipo="fantasma" onClick={() => setDescricao(null)}>
                                Cancelar
                              </Botao>
                              <Botao pequeno tipo="principal" type="submit">
                                Salvar
                              </Botao>
                            </span>
                          </form>
                        ) : (
                          <button
                            type="button"
                            className="tarefa-descricao-texto"
                            onClick={() => setDescricao({ id: t.id, texto: t.descricao })}
                          >
                            {t.descricao || <span className="discreto">Adicionar detalhes…</span>}
                          </button>
                        )}
                        <div className="tarefa-campos">
                          <label>
                            <span>Agente</span>
                            <Escolha
                              rotulo="Agente"
                              tamanho="p"
                              cheia
                              valor={t.agenteId ?? ''}
                              opcoes={opcoesAgentes(agentes, [{ valor: '', rotulo: 'Sem agente' }])}
                              muda={(v) => muda(t, { agenteId: v || null })}
                            />
                          </label>
                          <label>
                            <span>Etapa</span>
                            <Escolha<EstadoTarefa>
                              rotulo="Etapa"
                              tamanho="p"
                              cheia
                              valor={t.estado}
                              opcoes={COLUNAS.map(([k, n]) => ({ valor: k, rotulo: n }))}
                              muda={(v) => move(t, v)}
                            />
                          </label>
                          <label>
                            <span>Prazo</span>
                            <DataEscolha
                              rotulo="Prazo"
                              tamanho="p"
                              valor={diaDoInput(t.prazo)}
                              muda={(v) => muda(t, { prazo: v ? new Date(`${v}T00:00:00`).getTime() : null })}
                            />
                          </label>
                          <label>
                            <span>Prioridade</span>
                            <Escolha<Tarefa['prioridade']>
                              rotulo="Prioridade"
                              tamanho="p"
                              cheia
                              valor={t.prioridade}
                              opcoes={[
                                {
                                  valor: 'alta',
                                  rotulo: 'Alta',
                                  marca: <Icone nome="bandeira" tamanho={13} className="papel-texto-erro" />,
                                },
                                { valor: 'normal', rotulo: 'Normal' },
                                { valor: 'baixa', rotulo: 'Baixa' },
                              ]}
                              muda={(v) => muda(t, { prioridade: v })}
                            />
                          </label>
                        </div>
                        {t.plano.length > 0 && (
                          <div className="tarefa-plano">
                            <div className="linha">
                              <strong className="pequeno">
                                Plano do agente · {t.plano.filter((i) => i.feito).length}/{t.plano.length}
                              </strong>
                              <span className="espaco" />
                              <span className="pequeno discreto linha-curta">
                                <Interruptor
                                  rotulo="Continuar sozinho"
                                  ligado={t.continuar}
                                  muda={(v) => muda(t, { continuar: v })}
                                />
                                Continua sozinho
                              </span>
                            </div>
                            <ol>
                              {t.plano.map((i) => (
                                <li key={i.id} className={i.feito ? 'feito' : ''}>
                                  <Icone nome={i.feito ? 'feito' : 'relogio'} tamanho={13} />
                                  <span>
                                    {i.texto}
                                    {i.verificacao && <small className="discreto">{i.verificacao}</small>}
                                  </span>
                                </li>
                              ))}
                            </ol>
                            {t.progresso.length > 0 && (
                              <p className="discreto pequeno">Último registro: {t.progresso.at(-1)?.texto}</p>
                            )}
                          </div>
                        )}
                        {t.comentarios.length > 0 && (
                          <ul className="tarefa-comentarios">
                            {t.comentarios.map((c) => (
                              <li key={c.id}>
                                <strong>{autor(c)}</strong>{' '}
                                <span className="discreto pequeno">{quando(c.em)}</span>
                                <p>{c.texto}</p>
                              </li>
                            ))}
                          </ul>
                        )}
                        <form
                          className="linha"
                          onSubmit={async (e) => {
                            e.preventDefault()
                            if (!comentario.trim()) return
                            await api.comentaTarefa(ws, t.id, comentario.trim())
                            setComentario('')
                          }}
                        >
                          <input
                            value={comentario}
                            onChange={(e) => setComentario(e.target.value)}
                            placeholder="Comentar…"
                            aria-label="Comentário"
                          />
                          <Botao pequeno type="submit" disabled={!comentario.trim()}>
                            Enviar
                          </Botao>
                        </form>
                        <div className="linha">
                          {t.conversaId && (
                            <Botao
                              pequeno
                              tipo="fantasma"
                              icone="conversa"
                              onClick={() => vai(`/w/${ws}/c/${t.conversaId}`)}
                            >
                              Conversa
                            </Botao>
                          )}
                          <span className="espaco" />
                          {t.estado === 'feita' && (
                            <Botao
                              pequeno
                              tipo="fantasma"
                              icone="arquivo"
                              onClick={() => muda(t, { arquivada: true })}
                            >
                              Arquivar
                            </Botao>
                          )}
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
                      </div>
                    )}
                  </article>
                )
              })}
            </section>
          )
        })}
      </div>
    </section>
  )
}

const DIAS: [number, string][] = [
  [1, 'seg'],
  [2, 'ter'],
  [3, 'qua'],
  [4, 'qui'],
  [5, 'sex'],
  [6, 'sáb'],
  [0, 'dom'],
]

/** Lê um cron simples ("30 9 * * 1-5") nos campos do editor; null se for complicado. */
function leCron(c: string): { hora: string; dias: number[] | null; cadaHora: boolean } | null {
  const [mi, h, dm, me, ds] = c.trim().split(/\s+/)
  if (!mi || !h || dm !== '*' || me !== '*' || !ds || !/^\d+$/.test(mi)) return null
  const minuto = mi.padStart(2, '0')
  if (h === '*') return ds === '*' ? { hora: `00:${minuto}`, dias: null, cadaHora: true } : null
  if (!/^\d+$/.test(h)) return null
  const hora = `${h.padStart(2, '0')}:${minuto}`
  if (ds === '*') return { hora, dias: null, cadaHora: false }
  const dias = new Set<number>()
  for (const parte of ds.split(',')) {
    const [a, b] = parte.split('-').map(Number)
    if (a === undefined || Number.isNaN(a)) return null
    for (let d = a; d <= (b ?? a); d++) dias.add(d % 7)
  }
  return { hora, dias: [...dias], cadaHora: false }
}

/** Escreve o cron a partir dos campos. */
function escreveCron(hora: string, dias: number[] | null, cadaHora: boolean) {
  const [h, m] = hora.split(':').map(Number)
  if (cadaHora) return `${m ?? 0} * * * *`
  const d = dias && dias.length < 7 ? [...dias].sort((x, y) => x - y).join(',') : '*'
  return `${m ?? 0} ${h ?? 9} * * ${d === '1,2,3,4,5' ? '1-5' : d}`
}

/** Escolher o horário sem saber cron: dias da semana e hora; "avançado" abre o cron. */
export function EditorHorario({ valor, muda }: { valor: string; muda: (c: string) => void }) {
  const lido = leCron(valor)
  const [avancado, setAvancado] = useState(!lido)
  const atual = lido ?? { hora: '09:00', dias: [1, 2, 3, 4, 5], cadaHora: false }
  const dias = atual.dias ?? [0, 1, 2, 3, 4, 5, 6]
  let texto = ''
  try {
    texto = valida(valor) === null ? descreve(valor) : ''
  } catch {}
  return (
    <div className="editor-horario">
      {!avancado ? (
        <>
          <div className="linha editor-horario-linha">
            <Segmentado
              rotulo="Frequência"
              valor={atual.cadaHora ? 'hora' : 'dias'}
              opcoes={[
                { valor: 'dias', texto: 'Em dias' },
                { valor: 'hora', texto: 'A cada hora' },
              ]}
              muda={(v) => muda(escreveCron(atual.hora, atual.dias, v === 'hora'))}
            />
            {!atual.cadaHora && (
              <HoraEscolha
                rotulo="Hora"
                valor={atual.hora}
                muda={(v) => muda(escreveCron(v, atual.dias, false))}
              />
            )}
            {atual.cadaHora && (
              <span className="linha pequeno">
                no minuto
                <Numero
                  rotulo="Minuto"
                  min={0}
                  max={59}
                  passo={5}
                  valor={Number(atual.hora.split(':')[1])}
                  muda={(n) => muda(escreveCron(`00:${String(n).padStart(2, '0')}`, null, true))}
                />
              </span>
            )}
          </div>
          {!atual.cadaHora && (
            <fieldset className="dias-semana" aria-label="Dias da semana">
              {DIAS.map(([d, n]) => {
                const on = dias.includes(d)
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={on}
                    className={`pilula ${on ? 'sel' : ''}`}
                    onClick={() => {
                      const novo = on ? dias.filter((x) => x !== d) : [...dias, d]
                      if (novo.length) muda(escreveCron(atual.hora, novo.length === 7 ? null : novo, false))
                    }}
                  >
                    {n}
                  </button>
                )
              })}
            </fieldset>
          )}
        </>
      ) : (
        <Campo rotulo="Cron" dica="minuto hora dia mês dia-da-semana">
          <input value={valor} onChange={(e) => muda(e.target.value)} required className="mono" />
        </Campo>
      )}
      <p className="linha discreto pequeno">
        {texto ? `Roda ${texto}.` : 'Horário inválido.'}
        <span className="espaco" />
        <button
          type="button"
          className="link-botao pequeno"
          onClick={() => {
            if (avancado && !leCron(valor)) muda('0 9 * * 1-5')
            setAvancado((v) => !v)
          }}
        >
          {avancado ? 'Escolher na semana' : 'Avançado (cron)'}
        </button>
      </p>
    </div>
  )
}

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
            <Escolha rotulo="Agente" cheia valor={agente} opcoes={opcoesAgentes(agentes)} muda={setAgente} />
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
        <EditorHorario valor={quando} muda={setQuando} />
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
  const [aberta, setAberta] = useState<string | null>(null)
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
      <li key={r.id} className={`rotina-cartao ${aberta === r.id ? 'aberta' : ''}`}>
        {a && <Broto cor={a.cor} agenteId={a.id} estado={a.estado} expressao={a.expressao} tamanho={28} />}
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
        <span className="linha acao-ao-passar">
          <Botao pequeno tipo="fantasma" icone="play" onClick={() => api.rodaRotina(ws, r.id)}>
            Rodar agora
          </Botao>
          <button
            type="button"
            className="botao-icone"
            aria-label={`Editar e ver o histórico de ${r.nome}`}
            aria-expanded={aberta === r.id}
            title="Editar e histórico"
            onClick={() => setAberta(aberta === r.id ? null : r.id)}
          >
            <Icone nome={aberta === r.id ? 'cima' : 'historico'} tamanho={15} />
          </button>
        </span>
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
        {aberta === r.id && <DetalheRotina rotina={r} fecha={() => setAberta(null)} />}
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

/** Editar a rotina e ver as últimas vezes que ela rodou (com o resultado de cada uma). */
function DetalheRotina({ rotina: r, fecha }: { rotina: RotinaD; fecha: () => void }) {
  const ws = useEstado((e) => e.ws) as string
  const [nome, setNome] = useState(r.nome)
  const [quandoR, setQuandoR] = useState(r.quando === 'uma vez' || r.gatilho === 'webhook' ? '' : r.quando)
  const [instrucao, setInstrucao] = useState(r.instrucao)
  const [vezes, setVezes] = useState<Execucao[] | null>(null)
  const [erro, setErro] = useState('')
  useEffect(() => {
    api
      .execucoesDaRotina(ws, r.id)
      .then(setVezes)
      .catch(() => setVezes([]))
  }, [ws, r.id])
  const mudou = nome !== r.nome || instrucao !== r.instrucao || (quandoR && quandoR !== r.quando)
  return (
    <div className="rotina-detalhe">
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          setErro('')
          try {
            await api.mudaRotina(ws, r.id, {
              nome,
              instrucao,
              ...(quandoR && quandoR !== r.quando ? { quando: quandoR } : {}),
            })
            fecha()
          } catch (x) {
            setErro((x as Error).message)
          }
        }}
      >
        <Campo rotulo="Nome">
          <input value={nome} onChange={(e) => setNome(e.target.value)} required />
        </Campo>
        {quandoR && <EditorHorario valor={quandoR} muda={setQuandoR} />}
        <Campo rotulo="O que fazer">
          <textarea value={instrucao} onChange={(e) => setInstrucao(e.target.value)} rows={3} required />
        </Campo>
        {erro && <p className="erro-texto">{erro}</p>}
        {mudou && (
          <div className="linha">
            <span className="espaco" />
            <Botao pequeno tipo="principal" type="submit">
              Salvar
            </Botao>
          </div>
        )}
      </form>
      <p className="campo-rotulo">Últimas vezes</p>
      {vezes === null ? (
        <p className="discreto pequeno">Carregando…</p>
      ) : vezes.length === 0 ? (
        <p className="discreto pequeno">Ainda não rodou.</p>
      ) : (
        <ul className="historico-rotina">
          {vezes.map((e) => (
            <li key={e.id}>
              <Icone
                nome={e.estado === 'pronta' ? 'feito' : e.estado === 'falhou' ? 'falhou' : 'relogio'}
                tamanho={14}
                className={`papel-texto-${e.estado === 'falhou' ? 'erro' : e.estado === 'pronta' ? 'pronto' : 'neutro'}`}
              />
              <span className="item-textos">
                <span className="item-nome">
                  {quando(e.criadoEm)} · {hora(e.criadoEm)}
                </span>
                <span className="item-sub">
                  {e.erro ??
                    (e.estado === 'pronta'
                      ? `${e.passos.length} ${e.passos.length === 1 ? 'passo' : 'passos'} · ${(e.tokensEntrada + e.tokensSaida).toLocaleString('pt-BR')} tokens`
                      : e.estado)}
                </span>
              </span>
              {e.conversaId && (
                <button
                  type="button"
                  className="link-botao pequeno"
                  onClick={() => vai(`/w/${ws}/c/${e.conversaId}`)}
                >
                  Ver
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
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
                    {a && (
                      <Broto
                        cor={a.cor}
                        agenteId={a.id}
                        estado={a.estado}
                        expressao={a.expressao}
                        tamanho={20}
                      />
                    )}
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

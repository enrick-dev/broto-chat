import {
  completaSecoes,
  confereSensivel,
  corpoModelo,
  linksDe,
  MODELOS_CEREBRO,
  type PaginaWiki,
  type RegrasCerebro,
  type SaudeCerebro,
  saudeDo,
  secoesDe,
  TIPO_SOLTO,
  type TipoNota,
  tipoDe,
  tokensDe,
} from '@broto/tipos'
import { type MouseEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api'
import { vai } from '../rota'
import { ouveAvisos, pode, recarrega, useEstado } from '../store'
import { Broto } from '../ui/Broto'
import { Botao, Campo, COR_HEX, Etiqueta, Interruptor, quando, Segmentado, Vazio } from '../ui/base'
import { Escolha } from '../ui/Escolha'
import { Icone } from '../ui/Icone'
import { Texto } from '../ui/Texto'
import { zipa } from '../ui/zip'

/**
 * O cérebro do time: notas com tipo, resumo e seções, que pessoas e agentes leem e escrevem.
 * Os agentes recebem só um índice curto e buscam o resto; por isso o resumo de uma linha e as
 * seções importam: é o que deixa a leitura barata. Rotas especiais: _revisar, _saude, _regras.
 */

const VISTAS = ['_revisar', '_saude', '_regras'] as const
type Vista = (typeof VISTAS)[number]

const ordena = (x: PaginaWiki, y: PaginaWiki) =>
  Number(y.fixada) - Number(x.fixada) || y.atualizadoEm - x.atualizadoEm

const fmt = new Intl.NumberFormat('pt-BR')
/** Trecho de busca sem a marcação do markdown. */
const limpa = (s: string) =>
  s
    .replace(/\[\[([^\]|]+)(\|[^\]]*)?\]\]/g, '$1')
    .replace(/[#*`>_]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
const tokens = (n: number) => `≈ ${fmt.format(n)} tokens`

export function Cerebro({ id }: { id: string | undefined }) {
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const [notas, setNotas] = useState<PaginaWiki[] | null>(null)
  const [busca, setBusca] = useState('')
  const [achados, setAchados] = useState<{ id: string; trecho: string }[] | null>(null)
  const [editando, setEditando] = useState<PaginaWiki | 'nova' | null>(null)
  const [fechados, setFechados] = useState<Set<string>>(new Set())
  const [arquivadas, setArquivadas] = useState(false)

  useEffect(() => {
    api
      .wiki(ws)
      .then((ps) => setNotas(ps.sort(ordena)))
      .catch(() => setNotas([]))
    return ouveAvisos((a) => {
      if (a.tipo !== 'pagina') return
      setNotas((ps) => {
        if (!ps) return ps
        const sem = ps.filter((p) => p.id !== a.pagina.id)
        return a.removida ? sem : [a.pagina, ...sem].sort(ordena)
      })
    })
  }, [ws])

  // a busca roda no servidor (índice de texto, com trecho); espera a pessoa parar de digitar
  useEffect(() => {
    const q = busca.trim()
    if (!q) {
      setAchados(null)
      return
    }
    const t = setTimeout(() => {
      api
        .buscaCerebro(ws, q)
        .then(setAchados)
        .catch(() => setAchados([]))
    }, 180)
    return () => clearTimeout(t)
  }, [busca, ws])

  const regras = painel?.workspace.ajustes.cerebro
  const saude = useMemo(() => (notas && regras ? saudeDo(notas, regras) : null), [notas, regras])

  if (!notas || !painel || !regras || !saude) return <p className="discreto">Carregando…</p>

  const vista = VISTAS.includes(id as Vista) ? (id as Vista) : null
  const visiveis = notas.filter((n) => arquivadas || n.estado !== 'arquivada')
  const aberta = vista ? null : ((id ? notas.find((p) => p.id === id || p.slug === id) : visiveis[0]) ?? null)
  const abre = (p: PaginaWiki | Vista | null) => {
    setEditando(null)
    vai(`/w/${ws}/biblioteca/wiki${p ? `/${typeof p === 'string' ? p : p.id}` : ''}`)
  }
  const autor = (tipo: string, quem: string | null) =>
    tipo === 'agente' ? painel.agentes.find((a) => a.id === quem) : painel.membros.find((m) => m.id === quem)
  const paraRevisar = saude.sugeridas.length + saude.propostas.length
  const problemas = saude.quebrados.length + saude.vencidas.length + saude.semResumo.length

  if (notas.length === 0 && !editando && !vista)
    return (
      <Vazio
        titulo="O cérebro do time está vazio"
        texto="Guarde o que todo mundo precisa saber: como a empresa funciona, regras, decisões, clientes, lições. Os agentes buscam aqui antes de perguntar e registram o que aprenderam."
        estado="parado"
      >
        <div className="linha">
          <Botao tipo="principal" icone="mais" onClick={() => setEditando('nova')}>
            Escrever a primeira nota
          </Botao>
          <Botao tipo="secundario" icone="regras" onClick={() => abre('_regras')}>
            Escolher modelos
          </Botao>
        </div>
      </Vazio>
    )

  // índice: um grupo por tipo, na ordem das regras; notas de tipo apagado caem em "Nota"
  const grupos: { tipo: TipoNota; notas: PaginaWiki[] }[] = []
  for (const t of [...regras.tipos, TIPO_SOLTO]) {
    const ns = visiveis.filter((n) => tipoDe(regras, n.tipo).id === t.id)
    if (ns.length) grupos.push({ tipo: t, notas: ns })
  }

  return (
    // no largo, sem nota escolhida, a primeira já aparece aberta; no celular, o índice vem primeiro
    <div className={`wiki cerebro ${id || editando || vista ? 'com-pagina' : ''}`}>
      <aside className="wiki-indice">
        <div className="linha">
          <input
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar no cérebro"
            aria-label="Buscar no cérebro"
          />
          <button
            type="button"
            className="botao-icone"
            aria-label="Nova nota"
            title="Nova nota"
            onClick={() => setEditando('nova')}
          >
            <Icone nome="mais" tamanho={16} />
          </button>
        </div>
        <nav className="cerebro-atalhos" aria-label="Cuidar do cérebro">
          <Atalho
            icone="caixa"
            texto="Para revisar"
            conta={paraRevisar}
            sel={vista === '_revisar'}
            destaque
            onClick={() => abre('_revisar')}
          />
          <Atalho
            icone="escudo"
            texto="Saúde"
            conta={problemas}
            sel={vista === '_saude'}
            onClick={() => abre('_saude')}
          />
          <Atalho
            icone="regras"
            texto="Regras e modelos"
            sel={vista === '_regras'}
            onClick={() => abre('_regras')}
          />
        </nav>

        {achados ? (
          <ul>
            {achados.map((r) => {
              const n = notas.find((x) => x.id === r.id)
              if (!n) return null
              const t = tipoDe(regras, n.tipo)
              return (
                <li key={r.id}>
                  <button
                    type="button"
                    className={`wiki-item ${aberta?.id === n.id ? 'sel' : ''}`}
                    onClick={() => abre(n)}
                  >
                    <span className="wiki-item-titulo">
                      <Ponto cor={t.cor} /> {n.titulo}
                    </span>
                    <span className="item-sub cerebro-trecho">{limpa(r.trecho) || n.resumo}</span>
                  </button>
                </li>
              )
            })}
            {achados.length === 0 && <li className="discreto pequeno">Nada com essa busca.</li>}
          </ul>
        ) : (
          <div className="cerebro-grupos">
            {grupos.map(({ tipo, notas: ns }) => {
              const fechado = fechados.has(tipo.id)
              return (
                <section key={tipo.id}>
                  <button
                    type="button"
                    className="cerebro-grupo"
                    aria-expanded={!fechado}
                    title={tipo.descricao}
                    onClick={() =>
                      setFechados((s) => {
                        const n = new Set(s)
                        if (n.has(tipo.id)) n.delete(tipo.id)
                        else n.add(tipo.id)
                        return n
                      })
                    }
                  >
                    <Icone nome={fechado ? 'direita' : 'baixo'} tamanho={11} />
                    <Ponto cor={tipo.cor} />
                    <span>{tipo.nome}</span>
                    <span className="espaco" />
                    <span className="discreto">{ns.length}</span>
                  </button>
                  {!fechado && (
                    <ul>
                      {ns.map((p) => (
                        <li key={p.id}>
                          <button
                            type="button"
                            className={`wiki-item ${aberta?.id === p.id ? 'sel' : ''} ${p.estado !== 'ativa' ? 'apagado' : ''}`}
                            onClick={() => abre(p)}
                          >
                            <span className="wiki-item-titulo">
                              {p.fixada && <Icone nome="fixar" tamanho={12} />}
                              {p.titulo}
                              {p.estado === 'sugerida' && <Etiqueta papel="ia">sugerida</Etiqueta>}
                              {p.proposta && <Etiqueta papel="atencao">mudança</Etiqueta>}
                            </span>
                            {p.resumo && <span className="item-sub">{p.resumo}</span>}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )
            })}
            {notas.some((n) => n.estado === 'arquivada') && (
              <button
                type="button"
                className="link-botao pequeno discreto"
                onClick={() => setArquivadas((v) => !v)}
              >
                {arquivadas ? 'Esconder arquivadas' : 'Mostrar arquivadas'}
              </button>
            )}
          </div>
        )}
      </aside>

      <article className="wiki-pagina">
        {editando ? (
          <Editor
            nota={editando === 'nova' ? null : editando}
            regras={regras}
            fecha={(p) => {
              setEditando(null)
              if (p) abre(p)
            }}
          />
        ) : vista === '_revisar' ? (
          <Revisar
            notas={notas}
            saude={saude}
            regras={regras}
            autor={autor}
            abre={abre}
            edita={setEditando}
          />
        ) : vista === '_saude' ? (
          <Saude notas={notas} saude={saude} regras={regras} abre={abre} />
        ) : vista === '_regras' ? (
          <Regras regras={regras} notas={notas} abre={abre} />
        ) : aberta ? (
          <Leitura
            nota={aberta}
            notas={notas}
            regras={regras}
            autor={autor}
            abre={abre}
            edita={() => setEditando(aberta)}
          />
        ) : (
          <div className="wiki-dica">
            <Broto cor="ouro" expressao="curieux" tamanho={96} interativo seguir />
            <p className="discreto">
              Escolha uma nota. Para ligar uma nota a outra, escreva <code>[[endereço]]</code>.
            </p>
          </div>
        )}
      </article>
    </div>
  )
}

function Ponto({ cor }: { cor: string }) {
  return <span className="cerebro-ponto" style={{ background: COR_HEX[cor] ?? COR_HEX.ouro }} />
}

function Atalho({
  icone,
  texto,
  conta,
  sel,
  destaque,
  onClick,
}: {
  icone: string
  texto: string
  conta?: number
  sel: boolean
  destaque?: boolean
  onClick: () => void
}) {
  return (
    <button type="button" className={`cerebro-atalho ${sel ? 'sel' : ''}`} onClick={onClick}>
      <Icone nome={icone} tamanho={14} />
      <span>{texto}</span>
      <span className="espaco" />
      {!!conta && <span className={`cerebro-conta ${destaque ? 'forte' : ''}`}>{conta}</span>}
    </button>
  )
}

function Voltar({ abre }: { abre: (p: null) => void }) {
  return (
    <button type="button" className="link-botao so-celular" onClick={() => abre(null)}>
      <Icone nome="esquerda" tamanho={14} /> Cérebro
    </button>
  )
}

function ChipTipo({ tipo }: { tipo: TipoNota }) {
  return (
    <span
      className="cerebro-chip"
      style={{ '--cor': COR_HEX[tipo.cor] ?? COR_HEX.ouro } as React.CSSProperties}
    >
      <Icone nome={tipo.icone} tamanho={12} />
      {tipo.nome}
    </span>
  )
}

const ESCRITA: Record<TipoNota['escrita'], string> = {
  livre: 'os agentes escrevem direto',
  revisao: 'os agentes propõem, uma pessoa aprova',
  pessoas: 'só pessoas escrevem',
}

// ---- leitura

type Autor = (tipo: string, quem: string | null) => { nome: string } | undefined

function Leitura({
  nota,
  notas,
  regras,
  autor,
  abre,
  edita,
}: {
  nota: PaginaWiki
  notas: PaginaWiki[]
  regras: RegrasCerebro
  autor: Autor
  abre: (p: PaginaWiki | Vista | null) => void
  edita: () => void
}) {
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const [apagar, setApagar] = useState(false)
  const [erro, setErro] = useState('')
  const tipo = tipoDe(regras, nota.tipo)
  const editor = autor(nota.editorTipo, nota.editorId)
  const setor = painel?.setores.find((s) => s.id === nota.setorId)
  const saem = linksDe(nota.corpo)
  const mencionam = notas.filter((p) => p.id !== nota.id && linksDe(p.corpo).includes(nota.slug))
  const secoes = secoesDe(nota.corpo).filter((s) => s.titulo !== 'Abertura')
  const faltam = tipo.secoes.filter(
    (s) => !secoes.some((x) => x.titulo.toLowerCase() === s.titulo.toLowerCase()),
  )
  const diasDesde = Math.floor((Date.now() - nota.revisadaEm) / 86_400_000)
  const vencida = nota.estado === 'ativa' && tipo.revisarDias !== null && diasDesde > tipo.revisarDias
  const age = async (f: () => Promise<unknown>) => {
    setErro('')
    try {
      await f()
    } catch (x) {
      setErro((x as Error).message)
    }
  }
  const clique = (e: MouseEvent) => {
    const a = (e.target as HTMLElement).closest('a[data-wiki]')
    if (!a) return
    e.preventDefault()
    const alvo = notas.find((p) => p.slug === a.getAttribute('data-wiki'))
    if (alvo) abre(alvo)
  }
  return (
    <>
      <header className="wiki-topo">
        <Voltar abre={abre} />
        <div className="linha">
          <ChipTipo tipo={tipo} />
          {setor && <span className="pilula pequena">{setor.nome}</span>}
          {nota.estado === 'arquivada' && <Etiqueta papel="neutro">arquivada</Etiqueta>}
        </div>
        <div className="linha">
          <h2>{nota.titulo}</h2>
          <span className="espaco" />
          <button
            type="button"
            className={`botao-icone ${nota.fixada ? 'ativo' : ''}`}
            aria-pressed={nota.fixada}
            aria-label={nota.fixada ? 'Desafixar' : 'Fixar: os agentes sempre veem o resumo'}
            title={nota.fixada ? 'Desafixar' : 'Fixar: os agentes sempre veem o resumo'}
            onClick={() => age(() => api.mudaPagina(ws, nota.id, { fixada: !nota.fixada }))}
          >
            <Icone nome="fixar" tamanho={15} />
          </button>
          <Botao pequeno tipo="secundario" icone="lapis" onClick={edita}>
            Editar
          </Botao>
        </div>
        {nota.resumo ? (
          <p className="cerebro-resumo">{nota.resumo}</p>
        ) : (
          <p className="cerebro-resumo falta">Sem resumo: no índice dos agentes aparece só o endereço.</p>
        )}
        <p className="discreto pequeno cerebro-meta">
          <code>{nota.slug}</code>
          <span>
            editada por {editor?.nome ?? '?'} {quando(nota.atualizadoEm)}
          </span>
          <span title="Quanto custa um agente ler esta nota inteira">{tokens(tokensDe(nota.corpo))}</span>
          {nota.tags.map((t) => (
            <span key={t} className="cerebro-tag">
              #{t}
            </span>
          ))}
        </p>
      </header>

      {nota.estado === 'sugerida' && (
        <Aviso icone="ia" papel="ia">
          <span>
            <b>{autor(nota.autorTipo, nota.autorId)?.nome ?? 'Um agente'}</b> sugeriu esta nota. Ela só entra
            no cérebro quando alguém aceitar.
          </span>
          <Botao pequeno tipo="principal" onClick={() => age(() => api.revisaNota(ws, nota.id, 'aceitar'))}>
            Aceitar
          </Botao>
          <Botao
            pequeno
            tipo="fantasma"
            onClick={() =>
              age(async () => {
                await api.revisaNota(ws, nota.id, 'descartar')
                abre('_revisar')
              })
            }
          >
            Descartar
          </Botao>
        </Aviso>
      )}
      {nota.proposta && <Proposta nota={nota} autor={autor} age={age} />}
      {vencida && (
        <Aviso icone="relogio" papel="atencao">
          <span>
            Revisada há {diasDesde} dias ({tipo.nome.toLowerCase()} vence a cada {tipo.revisarDias}). Ainda
            vale?
          </span>
          <Botao pequeno tipo="secundario" onClick={() => age(() => api.confirmaNota(ws, nota.id))}>
            Ainda vale
          </Botao>
          <Botao pequeno tipo="fantasma" onClick={edita}>
            Atualizar
          </Botao>
        </Aviso>
      )}
      {erro && (
        <p className="erro-texto" role="alert">
          {erro}
        </p>
      )}

      {(secoes.length > 1 || faltam.length > 0) && (
        <p className="cerebro-secoes pequeno discreto">
          {secoes.map((s) => (
            <span key={s.titulo}>
              {s.titulo} <small>{fmt.format(tokensDe(s.texto))}</small>
            </span>
          ))}
          {faltam.length > 0 && (
            <span className="falta">faltam: {faltam.map((f) => f.titulo).join(', ')}</span>
          )}
        </p>
      )}

      {/* biome-ignore lint/a11y/useKeyWithClickEvents lint/a11y/noStaticElementInteractions: só delega o clique dos links [[...]] */}
      <div className="wiki-corpo" onClick={clique}>
        {nota.corpo.trim() ? (
          <Texto
            texto={nota.corpo.replace(/^\s*#\s+(.+)\n+/, (l, t: string) =>
              t.trim() === nota.titulo ? '' : l,
            )}
          />
        ) : (
          <p className="discreto">Nota em branco. Clique em Editar para escrever.</p>
        )}
      </div>

      {(saem.length > 0 || mencionam.length > 0) && (
        <footer className="wiki-mencoes cerebro-ligacoes">
          {saem.length > 0 && (
            <div>
              <p className="secao-titulo">LIGA PARA</p>
              <div className="filtros">
                {saem.map((s) => {
                  const alvo = notas.find((p) => p.slug === s)
                  return alvo ? (
                    <button key={s} type="button" className="pilula" onClick={() => abre(alvo)}>
                      {alvo.titulo}
                    </button>
                  ) : (
                    <span key={s} className="pilula quebrada" title="Nenhuma nota com este endereço">
                      {s}
                    </span>
                  )
                })}
              </div>
            </div>
          )}
          {mencionam.length > 0 && (
            <div>
              <p className="secao-titulo">CITADA EM</p>
              <div className="filtros">
                {mencionam.map((p) => (
                  <button key={p.id} type="button" className="pilula" onClick={() => abre(p)}>
                    {p.titulo}
                  </button>
                ))}
              </div>
            </div>
          )}
        </footer>
      )}
      <div className="linha wiki-rodape">
        {apagar ? (
          <>
            <span className="papel-texto-erro">Apagar "{nota.titulo}" para todo o time?</span>
            <Botao
              pequeno
              tipo="perigo"
              onClick={() =>
                age(async () => {
                  await api.apagaPagina(ws, nota.id)
                  abre(null)
                })
              }
            >
              Apagar
            </Botao>
            <Botao pequeno tipo="fantasma" onClick={() => setApagar(false)}>
              Cancelar
            </Botao>
          </>
        ) : (
          <>
            <button
              type="button"
              className="link-botao pequeno discreto"
              onClick={() =>
                age(() =>
                  api.mudaPagina(ws, nota.id, {
                    estado: nota.estado === 'arquivada' ? 'ativa' : 'arquivada',
                  }),
                )
              }
            >
              <Icone nome="pasta" tamanho={13} />{' '}
              {nota.estado === 'arquivada' ? 'Trazer de volta' : 'Arquivar'}
            </button>
            <button type="button" className="link-botao pequeno discreto" onClick={() => setApagar(true)}>
              <Icone nome="lixo" tamanho={13} /> Apagar
            </button>
          </>
        )}
      </div>
    </>
  )
}

function Aviso({ icone, papel, children }: { icone: string; papel: string; children: ReactNode }) {
  return (
    <div className={`cerebro-aviso papel-${papel}`}>
      <Icone nome={icone} tamanho={15} />
      {children}
    </div>
  )
}

function Proposta({
  nota,
  autor,
  age,
}: {
  nota: PaginaWiki
  autor: Autor
  age: (f: () => Promise<unknown>) => Promise<void>
}) {
  const ws = useEstado((e) => e.ws) as string
  const [ver, setVer] = useState(false)
  const p = nota.proposta
  if (!p) return null
  return (
    <div className="cerebro-proposta">
      <Aviso icone="lapis" papel="atencao">
        <span>
          <b>{autor('agente', p.agenteId)?.nome ?? 'Um agente'}</b> propôs mudar esta nota {quando(p.em)}.
          {p.motivo && <span className="discreto"> “{p.motivo}”</span>}
        </span>
        <Botao pequeno tipo="fantasma" onClick={() => setVer((v) => !v)}>
          {ver ? 'Esconder' : 'Ver mudança'}
        </Botao>
        <Botao pequeno tipo="principal" onClick={() => age(() => api.revisaNota(ws, nota.id, 'aceitar'))}>
          Aceitar
        </Botao>
        <Botao pequeno tipo="fantasma" onClick={() => age(() => api.revisaNota(ws, nota.id, 'descartar'))}>
          Descartar
        </Botao>
      </Aviso>
      {ver && <Diferenca antes={`${nota.resumo}\n\n${nota.corpo}`} depois={`${p.resumo}\n\n${p.corpo}`} />}
    </div>
  )
}

/** Diferença por linha (maior subsequência comum): notas são curtas, o custo é pequeno. */
function Diferenca({ antes, depois }: { antes: string; depois: string }) {
  const a = antes.split('\n')
  const b = depois.split('\n')
  const m = a.length
  const n = b.length
  const t: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0))
  for (let i = m - 1; i >= 0; i--)
    for (let j = n - 1; j >= 0; j--)
      (t[i] as number[])[j] =
        a[i] === b[j]
          ? ((t[i + 1] as number[])[j + 1] as number) + 1
          : Math.max((t[i + 1] as number[])[j] as number, (t[i] as number[])[j + 1] as number)
  const linhas: { tipo: ' ' | '-' | '+'; texto: string }[] = []
  let i = 0
  let j = 0
  while (i < m || j < n) {
    if (i < m && j < n && a[i] === b[j]) {
      linhas.push({ tipo: ' ', texto: a[i] as string })
      i++
      j++
    } else if (
      j < n &&
      (i >= m || ((t[i] as number[])[j + 1] as number) >= ((t[i + 1] as number[])[j] as number))
    ) {
      linhas.push({ tipo: '+', texto: b[j] as string })
      j++
    } else {
      linhas.push({ tipo: '-', texto: a[i] as string })
      i++
    }
  }
  return (
    <pre className="cerebro-diff">
      {linhas.map((l, k) => (
        <span key={k} className={l.tipo === '+' ? 'mais' : l.tipo === '-' ? 'menos' : ''}>
          {l.tipo} {l.texto || ' '}
          {'\n'}
        </span>
      ))}
    </pre>
  )
}

// ---- editor

function Editor({
  nota,
  regras,
  fecha,
}: {
  nota: PaginaWiki | null
  regras: RegrasCerebro
  fecha: (p?: PaginaWiki) => void
}) {
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const inicial = nota ? nota.tipo : (regras.tipos[0]?.id ?? 'nota')
  const [tipoId, setTipoId] = useState(inicial)
  const [titulo, setTitulo] = useState(nota?.titulo ?? '')
  const [resumo, setResumo] = useState(nota?.resumo ?? '')
  const [tags, setTags] = useState(nota?.tags.join(', ') ?? '')
  const [setorId, setSetorId] = useState(nota?.setorId ?? '')
  const [corpo, setCorpo] = useState(nota?.corpo ?? corpoModelo(tipoDe(regras, inicial)))
  const [previa, setPrevia] = useState(false)
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const area = useRef<HTMLTextAreaElement>(null)
  const tipo = tipoDe(regras, tipoId)
  const presentes = new Set(secoesDe(corpo).map((s) => s.titulo.toLowerCase()))
  const sensivel = confereSensivel(`${titulo}\n${resumo}\n${corpo}`, regras.nuncaGuardar)

  const trocaTipo = (id: string) => {
    // nota nova ainda só com as seções do tipo anterior: troca o molde inteiro
    if (!nota && corpo.trim() === corpoModelo(tipo).trim()) setCorpo(corpoModelo(tipoDe(regras, id)))
    setTipoId(id)
  }
  const salva = async () => {
    if (sensivel.length) return
    setErro('')
    setSalvando(true)
    const d = {
      titulo,
      corpo,
      tipo: tipoId,
      resumo: resumo.trim(),
      tags: tags
        .split(',')
        .map((t) => t.trim().replace(/^#/, ''))
        .filter(Boolean),
      setorId: setorId || null,
    }
    try {
      fecha(nota ? await api.mudaPagina(ws, nota.id, d) : await api.criaPagina(ws, d))
    } catch (x) {
      setErro((x as Error).message)
    } finally {
      setSalvando(false)
    }
  }
  const insere = (s: string) => {
    setCorpo((c) => `${c.replace(/\s*$/, '')}\n\n## ${s}\n\n`)
    requestAnimationFrame(() => {
      const t = area.current
      if (t) {
        t.focus()
        t.selectionStart = t.selectionEnd = t.value.length
      }
    })
  }

  const grupos = Object.entries(MODELOS_CEREBRO)
  const opcoesTipo = [
    ...regras.tipos.map((t) => ({
      valor: t.id,
      rotulo: t.nome,
      sub: t.descricao,
      grupo: grupos.find(([k]) => k === t.modelo)?.[1].nome ?? 'Do time',
      marca: <Ponto cor={t.cor} />,
    })),
    ...(regras.tipos.some((t) => t.id === 'nota')
      ? []
      : [
          {
            valor: 'nota',
            rotulo: 'Nota solta',
            sub: 'Sem tipo',
            grupo: 'Outros',
            marca: <Ponto cor="ouro" />,
          },
        ]),
  ]

  return (
    <form
      className="wiki-editor"
      onSubmit={(e) => {
        e.preventDefault()
        salva()
      }}
    >
      <input
        className="wiki-editor-titulo"
        value={titulo}
        onChange={(e) => setTitulo(e.target.value)}
        placeholder="Título da nota"
        aria-label="Título"
        required
        maxLength={120}
      />
      <div className="cerebro-campos">
        <Campo rotulo="Tipo" dica={ESCRITA[tipo.escrita]}>
          <Escolha valor={tipoId} opcoes={opcoesTipo} muda={trocaTipo} rotulo="Tipo da nota" cheia />
        </Campo>
        <Campo
          rotulo="Quem vê"
          dica={setorId ? 'Agentes de outros setores não leem' : 'Todos os agentes leem'}
        >
          <Escolha
            valor={setorId}
            opcoes={[
              { valor: '', rotulo: 'Todo o time' },
              ...(painel?.setores ?? []).map((s) => ({ valor: s.id, rotulo: s.nome })),
            ]}
            muda={setSetorId}
            rotulo="Setor"
            cheia
          />
        </Campo>
      </div>
      <Campo
        rotulo="Resumo de uma linha"
        dica={`O que o agente vê no índice antes de abrir a nota. ${resumo.length}/160`}
      >
        <input
          value={resumo}
          onChange={(e) => setResumo(e.target.value)}
          maxLength={160}
          placeholder="Ex.: sai às sextas, depois do teste no celular"
        />
      </Campo>
      <Campo rotulo="Etiquetas" dica="Separadas por vírgula. Ajudam a busca.">
        <input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="deploy, celular" />
      </Campo>

      <div className="abas abas-p">
        <button type="button" className={previa ? '' : 'sel'} onClick={() => setPrevia(false)}>
          Escrever
        </button>
        <button type="button" className={previa ? 'sel' : ''} onClick={() => setPrevia(true)}>
          Ver como fica
        </button>
      </div>
      <div className="cerebro-escrita">
        {previa ? (
          <div className="wiki-corpo wiki-previa">
            <Texto texto={corpo || '_Nada escrito ainda._'} />
          </div>
        ) : (
          <textarea
            ref={area}
            value={corpo}
            onChange={(e) => setCorpo(e.target.value)}
            rows={18}
            aria-label="Texto da nota"
            placeholder={'Texto com **negrito**, listas com -, `código` e [[outra-nota]].'}
            onKeyDown={(e) => {
              if (e.key === 's' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault()
                salva()
              }
            }}
          />
        )}
        {tipo.secoes.length > 0 && (
          <aside className="cerebro-modelo">
            <p className="secao-titulo">SEÇÕES DE {tipo.nome.toUpperCase()}</p>
            <ul>
              {tipo.secoes.map((s) => {
                const tem = presentes.has(s.titulo.toLowerCase())
                return (
                  <li key={s.titulo} className={tem ? 'feita' : ''}>
                    <button type="button" disabled={tem} onClick={() => insere(s.titulo)}>
                      <Icone nome={tem ? 'ok' : 'mais'} tamanho={12} />
                      {s.titulo}
                    </button>
                    <span>{s.dica}</span>
                  </li>
                )
              })}
            </ul>
            {tipo.secoes.some((s) => !presentes.has(s.titulo.toLowerCase())) && (
              <button
                type="button"
                className="link-botao pequeno"
                onClick={() => setCorpo(completaSecoes(corpo, tipo))}
              >
                Inserir as que faltam
              </button>
            )}
            <p className="discreto pequeno">
              Seções deixam o agente ler só a parte que precisa, em vez da nota inteira.
            </p>
          </aside>
        )}
      </div>
      {sensivel.length > 0 && (
        <p className="erro-texto" role="alert">
          Não dá para guardar: {sensivel.join('; ')}. Segredos vão no cofre, não no cérebro.
        </p>
      )}
      {erro && (
        <p className="erro-texto" role="alert">
          {erro}
        </p>
      )}
      <div className="linha">
        <span className="discreto pequeno">
          {tokens(tokensDe(corpo))} por leitura inteira · Markdown · ⌘S salva
        </span>
        <span className="espaco" />
        <Botao tipo="fantasma" pequeno onClick={() => fecha()}>
          Cancelar
        </Botao>
        <Botao
          tipo="principal"
          pequeno
          type="submit"
          disabled={salvando || !titulo.trim() || sensivel.length > 0}
        >
          {nota ? 'Salvar' : 'Guardar no cérebro'}
        </Botao>
      </div>
    </form>
  )
}

// ---- para revisar

function Revisar({
  notas,
  saude,
  regras,
  autor,
  abre,
  edita,
}: {
  notas: PaginaWiki[]
  saude: SaudeCerebro
  regras: RegrasCerebro
  autor: Autor
  abre: (p: PaginaWiki | Vista | null) => void
  edita: (p: PaginaWiki) => void
}) {
  const ws = useEstado((e) => e.ws) as string
  const [erro, setErro] = useState('')
  const itens = notas.filter((n) => saude.sugeridas.includes(n.id) || saude.propostas.includes(n.id))
  const age = async (f: () => Promise<unknown>) => {
    setErro('')
    try {
      await f()
    } catch (x) {
      setErro((x as Error).message)
    }
  }
  return (
    <div className="cerebro-vista">
      <Voltar abre={abre} />
      <h2>Para revisar</h2>
      <p className="discreto">
        Tipos marcados como “os agentes propõem” chegam aqui antes de valer para o time. O que está aqui os
        agentes ainda não leem.
      </p>
      {erro && (
        <p className="erro-texto" role="alert">
          {erro}
        </p>
      )}
      {itens.length === 0 ? (
        <div className="cerebro-vazio">
          <Broto cor="vert" expressao="content" tamanho={64} />
          <p className="discreto">Nada esperando revisão.</p>
        </div>
      ) : (
        <ul className="cerebro-cartoes">
          {itens.map((n) => {
            const t = tipoDe(regras, n.tipo)
            const sugerida = n.estado === 'sugerida'
            const quem = sugerida
              ? autor(n.autorTipo, n.autorId)
              : autor('agente', n.proposta?.agenteId ?? null)
            return (
              <li key={n.id} className="cerebro-cartao">
                <div className="linha">
                  <ChipTipo tipo={t} />
                  <Etiqueta papel={sugerida ? 'ia' : 'atencao'}>
                    {sugerida ? 'nota nova' : 'mudança'}
                  </Etiqueta>
                  <span className="espaco" />
                  <span className="discreto pequeno">
                    {quem?.nome ?? 'Um agente'} ·{' '}
                    {quando(sugerida ? n.criadoEm : (n.proposta?.em ?? n.criadoEm))}
                  </span>
                </div>
                <button type="button" className="cerebro-cartao-titulo" onClick={() => abre(n)}>
                  {sugerida ? n.titulo : (n.proposta?.titulo ?? n.titulo)}
                </button>
                <p className="discreto">{sugerida ? n.resumo : n.proposta?.motivo || n.proposta?.resumo}</p>
                {!sugerida && n.proposta && (
                  <Diferenca
                    antes={`${n.resumo}\n\n${n.corpo}`}
                    depois={`${n.proposta.resumo}\n\n${n.proposta.corpo}`}
                  />
                )}
                <div className="linha">
                  <Botao
                    pequeno
                    tipo="principal"
                    onClick={() => age(() => api.revisaNota(ws, n.id, 'aceitar'))}
                  >
                    Aceitar
                  </Botao>
                  {sugerida && (
                    <Botao pequeno tipo="secundario" icone="lapis" onClick={() => edita(n)}>
                      Editar antes
                    </Botao>
                  )}
                  <Botao
                    pequeno
                    tipo="fantasma"
                    onClick={() => age(() => api.revisaNota(ws, n.id, 'descartar'))}
                  >
                    Descartar
                  </Botao>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

// ---- saúde

/** O índice que vai no prompt de cada agente, do mesmo jeito que o motor monta: só tipos e endereços. */
function custoDoIndice(notas: PaginaWiki[], regras: RegrasCerebro) {
  const ativas = notas.filter((n) => n.estado === 'ativa')
  let texto = ''
  for (const t of [...regras.tipos, TIPO_SOLTO]) {
    const ns = ativas.filter((n) => tipoDe(regras, n.tipo).id === t.id)
    if (ns.length)
      texto += `${t.nome} (${ns.length}): ${ns
        .slice(0, 6)
        .map((n) => n.slug)
        .join(', ')}\n`
  }
  for (const n of ativas.filter((x) => x.fixada)) texto += `${n.slug}: ${n.resumo}\n`
  return tokensDe(texto) + 80
}

function Saude({
  notas,
  saude,
  regras,
  abre,
}: {
  notas: PaginaWiki[]
  saude: SaudeCerebro
  regras: RegrasCerebro
  abre: (p: PaginaWiki | Vista | null) => void
}) {
  const [aberto, setAberto] = useState<string | null>(null)
  const ativas = notas.filter((n) => n.estado === 'ativa')
  const total = ativas.reduce((s, n) => s + tokensDe(n.corpo), 0)
  const indice = custoDoIndice(notas, regras)
  const lista = (ids: string[]) => notas.filter((n) => ids.includes(n.id))
  const blocos: { chave: string; titulo: string; dica: string; notas: PaginaWiki[]; papel: string }[] = [
    {
      chave: 'quebrados',
      titulo: 'Ligações quebradas',
      dica: '[[endereço]] que não leva a nenhuma nota',
      notas: lista(saude.quebrados.map((q) => q.notaId)),
      papel: 'erro',
    },
    {
      chave: 'vencidas',
      titulo: 'Vencidas',
      dica: 'Passaram do prazo de revisão do tipo',
      notas: lista(saude.vencidas),
      papel: 'atencao',
    },
    {
      chave: 'semResumo',
      titulo: 'Sem resumo',
      dica: 'O agente precisa abrir para saber do que trata',
      notas: lista(saude.semResumo),
      papel: 'atencao',
    },
    {
      chave: 'vazias',
      titulo: 'Quase vazias',
      dica: 'Só o molde, sem conteúdo',
      notas: lista(saude.vazias),
      papel: 'neutro',
    },
    {
      chave: 'orfas',
      titulo: 'Soltas',
      dica: 'Nenhuma outra nota liga para elas',
      notas: lista(saude.orfas),
      papel: 'neutro',
    },
  ]
  return (
    <div className="cerebro-vista">
      <Voltar abre={abre} />
      <h2>Saúde do cérebro</h2>
      <div className="cerebro-custos">
        <div>
          <strong>{fmt.format(ativas.length)}</strong>
          <span>notas valendo</span>
        </div>
        <div>
          <strong>{tokens(indice)}</strong>
          <span>o índice em cada conversa de agente</span>
        </div>
        <div>
          <strong>{tokens(Math.min(regras.orcamento, 9600) / 4)}</strong>
          <span>no máximo por busca ou leitura</span>
        </div>
        <div>
          <strong>{tokens(total)}</strong>
          <span>o cérebro inteiro, que nenhum agente lê de uma vez</span>
        </div>
      </div>
      <ul className="cerebro-saude">
        {blocos.map((b) => (
          <li key={b.chave}>
            <button
              type="button"
              className="cerebro-saude-linha"
              aria-expanded={aberto === b.chave}
              disabled={b.notas.length === 0}
              onClick={() => setAberto(aberto === b.chave ? null : b.chave)}
            >
              <span className={`cerebro-saude-n papel-${b.notas.length ? b.papel : 'pronto'}`}>
                {b.notas.length || <Icone nome="ok" tamanho={13} />}
              </span>
              <span>
                <b>{b.titulo}</b>
                <span className="discreto pequeno"> · {b.dica}</span>
              </span>
              <span className="espaco" />
              {b.notas.length > 0 && <Icone nome={aberto === b.chave ? 'cima' : 'baixo'} tamanho={12} />}
            </button>
            {aberto === b.chave && (
              <div className="filtros cerebro-saude-notas">
                {b.notas.map((n) => (
                  <button key={n.id} type="button" className="pilula" onClick={() => abre(n)}>
                    {n.titulo}
                    {b.chave === 'quebrados' && (
                      <span className="discreto">
                        {' → '}
                        {saude.quebrados
                          .filter((q) => q.notaId === n.id)
                          .map((q) => q.alvo)
                          .join(', ')}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

// ---- regras

const PRAZOS = [
  { valor: 'nunca', rotulo: 'Não vence' },
  { valor: '30', rotulo: 'A cada 30 dias' },
  { valor: '90', rotulo: 'A cada 90 dias' },
  { valor: '120', rotulo: 'A cada 120 dias' },
  { valor: '180', rotulo: 'A cada 180 dias' },
  { valor: '365', rotulo: 'Uma vez por ano' },
]

function Regras({
  regras,
  notas,
  abre,
}: {
  regras: RegrasCerebro
  notas: PaginaWiki[]
  abre: (p: PaginaWiki | Vista | null) => void
}) {
  const ws = useEstado((e) => e.ws) as string
  const podeMudar = pode('workspace.ajustes')
  const podeImportar = pode('wiki.editar')
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState('')
  const [proibidas, setProibidas] = useState(regras.nuncaGuardar.join('\n'))
  const [novo, setNovo] = useState('')
  const arquivos = useRef<HTMLInputElement>(null)
  const pasta = useRef<HTMLInputElement>(null)

  const salva = async (d: Partial<RegrasCerebro>) => {
    setErro('')
    try {
      await api.ajusta(ws, { ajustes: { cerebro: { ...regras, ...d } } })
      await recarrega()
    } catch (x) {
      setErro((x as Error).message)
    }
  }
  const mudaTipo = (id: string, d: Partial<TipoNota>) =>
    salva({ tipos: regras.tipos.map((t) => (t.id === id ? { ...t, ...d } : t)) })
  const aplica = (modelo: string) => {
    const m = MODELOS_CEREBRO[modelo]
    if (!m) return
    const novos = m.tipos.filter((t) => !regras.tipos.some((x) => x.id === t.id))
    salva({ tipos: [...regras.tipos, ...novos], modelos: [...new Set([...regras.modelos, modelo])] })
  }
  const criaTipo = () => {
    const nome = novo.trim()
    const id = nome
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
    if (!id || regras.tipos.some((t) => t.id === id)) return setErro('Já existe um tipo com esse nome.')
    setNovo('')
    salva({
      tipos: [
        ...regras.tipos,
        {
          id,
          nome,
          descricao: 'Tipo do time',
          icone: 'wiki',
          cor: 'rose',
          secoes: [],
          escrita: 'revisao',
          revisarDias: null,
          modelo: 'proprio',
        },
      ],
    })
  }
  const exporta = async () => {
    setErro('')
    try {
      const { regras: r, arquivos: fs } = await api.exportaCerebro(ws)
      const blob = zipa([...fs, { caminho: 'regras-do-cerebro.json', conteudo: JSON.stringify(r, null, 2) }])
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `cerebro-${ws}.zip`
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 1000)
    } catch (x) {
      setErro((x as Error).message)
    }
  }
  const importa = async (lista: FileList | null) => {
    if (!lista?.length) return
    setErro('')
    setAviso('')
    try {
      const fs = await Promise.all(
        [...lista]
          .filter((f) => /\.md$/i.test(f.name) && f.size < 512_000)
          .slice(0, 500)
          .map(async (f) => ({ caminho: f.webkitRelativePath || f.name, conteudo: await f.text() })),
      )
      const r = await api.importaCerebro(ws, fs)
      setAviso(
        `${r.criadas} notas novas, ${r.atualizadas} atualizadas${
          r.recusadas.length
            ? `. Ficaram de fora (dado sensível): ${r.recusadas.map((x) => x.caminho).join(', ')}`
            : ''
        }.`,
      )
    } catch (x) {
      setErro((x as Error).message)
    }
  }
  const usados = (id: string) => notas.filter((n) => n.tipo === id).length

  return (
    <div className="cerebro-vista cerebro-regras">
      <Voltar abre={abre} />
      <h2>Regras e modelos</h2>
      <p className="discreto">
        Cada empresa guarda coisas diferentes. Escolha os tipos de nota do time, quem escreve cada um e o que
        nunca entra.
      </p>
      {!podeMudar && (
        <p className="discreto pequeno">Só quem cuida dos ajustes do workspace muda as regras.</p>
      )}
      {erro && (
        <p className="erro-texto" role="alert">
          {erro}
        </p>
      )}

      <h3>Modelos</h3>
      <div className="cerebro-modelos">
        {Object.entries(MODELOS_CEREBRO).map(([k, m]) => {
          const ja = regras.modelos.includes(k)
          return (
            <div key={k} className={`cerebro-modelo-cartao ${ja ? 'ja' : ''}`}>
              <div className="linha">
                <b>{m.nome}</b>
                <span className="espaco" />
                {ja ? (
                  <Etiqueta papel="pronto" icone="ok">
                    aplicado
                  </Etiqueta>
                ) : (
                  <Botao pequeno tipo="secundario" disabled={!podeMudar} onClick={() => aplica(k)}>
                    Aplicar
                  </Botao>
                )}
              </div>
              <p className="discreto pequeno">{m.descricao}</p>
              <div className="filtros">
                {m.tipos.map((t) => (
                  <span key={t.id} className="pilula pequena">
                    <Ponto cor={t.cor} /> {t.nome}
                  </span>
                ))}
              </div>
            </div>
          )
        })}
      </div>

      <h3>Tipos de nota</h3>
      <ul className="cerebro-tipos">
        {regras.tipos.map((t) => (
          <li key={t.id}>
            <div className="cerebro-tipo-nome">
              <Ponto cor={t.cor} />
              <span>
                <b>{t.nome}</b>
                <span className="discreto pequeno">
                  {' '}
                  · {usados(t.id)} {usados(t.id) === 1 ? 'nota' : 'notas'}
                  {t.secoes.length > 0 && ` · ${t.secoes.length} seções`}
                </span>
                <br />
                <span className="discreto pequeno">{t.descricao}</span>
              </span>
            </div>
            <div className="cerebro-tipo-controles">
              <Segmentado
                rotulo={`Quem escreve ${t.nome}`}
                valor={t.escrita}
                muda={(v) => podeMudar && mudaTipo(t.id, { escrita: v })}
                opcoes={[
                  { valor: 'livre', texto: 'Agente escreve' },
                  { valor: 'revisao', texto: 'Agente propõe' },
                  { valor: 'pessoas', texto: 'Só pessoas' },
                ]}
              />
              <Escolha
                valor={t.revisarDias === null ? 'nunca' : String(t.revisarDias)}
                opcoes={PRAZOS}
                muda={(v) => mudaTipo(t.id, { revisarDias: v === 'nunca' ? null : Number(v) })}
                rotulo={`Revisão de ${t.nome}`}
                tamanho="p"
                desativado={!podeMudar}
              />
              <button
                type="button"
                className="botao-icone"
                aria-label={`Tirar o tipo ${t.nome}`}
                title={usados(t.id) ? 'As notas deste tipo viram “Nota”' : 'Tirar o tipo'}
                disabled={!podeMudar}
                onClick={() => salva({ tipos: regras.tipos.filter((x) => x.id !== t.id) })}
              >
                <Icone nome="x" tamanho={14} />
              </button>
            </div>
          </li>
        ))}
      </ul>
      {podeMudar && (
        <form
          className="linha cerebro-novo-tipo"
          onSubmit={(e) => {
            e.preventDefault()
            criaTipo()
          }}
        >
          <input
            value={novo}
            onChange={(e) => setNovo(e.target.value)}
            placeholder="Novo tipo, ex.: Fornecedor"
            maxLength={40}
          />
          <Botao pequeno tipo="secundario" type="submit" disabled={!novo.trim()}>
            Criar tipo
          </Botao>
        </form>
      )}

      <h3>Os agentes</h3>
      <div className="cerebro-interruptores">
        <div className="linha">
          <span>
            <b>Buscar antes de agir</b>
            <br />
            <span className="discreto pequeno">
              Num assunto do time, o agente procura no cérebro antes de perguntar.
            </span>
          </span>
          <span className="espaco" />
          <Interruptor
            rotulo="Buscar antes de agir"
            ligado={regras.lerAntes}
            muda={(v) => podeMudar && salva({ lerAntes: v })}
          />
        </div>
        <div className="linha">
          <span>
            <b>Registrar depois de concluir</b>
            <br />
            <span className="discreto pequeno">
              Decisões, lições e regras que valem para o time viram nota (ou sugestão, conforme o tipo).
            </span>
          </span>
          <span className="espaco" />
          <Interruptor
            rotulo="Registrar depois de concluir"
            ligado={regras.escreverDepois}
            muda={(v) => podeMudar && salva({ escreverDepois: v })}
          />
        </div>
        <div className="linha">
          <span>
            <b>Quanto cada leitura traz</b>
            <br />
            <span className="discreto pequeno">
              Busca e leitura param aqui; o agente pede uma seção específica se precisar de mais.
            </span>
          </span>
          <span className="espaco" />
          <Segmentado
            rotulo="Tamanho de cada leitura"
            valor={String(regras.orcamento)}
            muda={(v) => podeMudar && salva({ orcamento: Number(v) })}
            opcoes={[
              { valor: '2000', texto: '≈ 500 tokens' },
              { valor: '6000', texto: '≈ 1.500' },
              { valor: '12000', texto: '≈ 3.000' },
            ]}
          />
        </div>
      </div>

      <h3>O que nunca entra</h3>
      <p className="discreto pequeno">
        Senhas, chaves de API, tokens, chaves privadas, CPF e cartões já são barrados para todo mundo,
        inclusive para os agentes. Acrescente palavras e assuntos do seu time, uma por linha.
      </p>
      <textarea
        className="cerebro-proibidas"
        rows={4}
        value={proibidas}
        disabled={!podeMudar}
        onChange={(e) => setProibidas(e.target.value)}
        onBlur={() => {
          const lista = [
            ...new Set(
              proibidas
                .split('\n')
                .map((x) => x.trim())
                .filter(Boolean),
            ),
          ].slice(0, 100)
          if (lista.join('\n') !== regras.nuncaGuardar.join('\n')) salva({ nuncaGuardar: lista })
        }}
        placeholder={'salário\nprocesso trabalhista'}
        aria-label="Palavras que nunca entram no cérebro"
      />

      <h3>Levar e trazer</h3>
      <p className="discreto pequeno">
        Uma pasta de Markdown com uma subpasta por tipo e o resumo no cabeçalho: abre no Obsidian, num
        repositório git ou em qualquer editor.
      </p>
      <div className="linha">
        <Botao pequeno tipo="secundario" icone="download" onClick={exporta}>
          Exportar (.zip)
        </Botao>
        <Botao pequeno tipo="secundario" disabled={!podeImportar} onClick={() => arquivos.current?.click()}>
          Importar arquivos .md
        </Botao>
        <Botao
          pequeno
          tipo="fantasma"
          icone="pasta"
          disabled={!podeImportar}
          onClick={() => pasta.current?.click()}
        >
          Importar uma pasta
        </Botao>
        <input
          ref={arquivos}
          type="file"
          accept=".md,text/markdown"
          multiple
          hidden
          onChange={(e) => importa(e.target.files)}
        />
        <input
          ref={pasta}
          type="file"
          multiple
          hidden
          // @ts-expect-error: atributo do navegador para escolher uma pasta inteira
          webkitdirectory=""
          onChange={(e) => importa(e.target.files)}
        />
      </div>
      {aviso && <p className="discreto pequeno">{aviso}</p>}
    </div>
  )
}

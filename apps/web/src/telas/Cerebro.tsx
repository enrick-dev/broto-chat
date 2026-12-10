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
import { baixa } from '../ui/baixar'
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


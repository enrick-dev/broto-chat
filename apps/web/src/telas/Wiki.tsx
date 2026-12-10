import type { PaginaWiki } from '@broto/tipos'
import { type MouseEvent, useEffect, useMemo, useState } from 'react'
import { api } from '../api'
import { vai } from '../rota'
import { ouveAvisos, useEstado } from '../store'
import { Broto } from '../ui/Broto'
import { Botao, quando, Vazio } from '../ui/base'
import { Icone } from '../ui/Icone'
import { Texto } from '../ui/Texto'

/**
 * A wiki do time: páginas em markdown que pessoas e agentes leem e escrevem. Os agentes veem o
 * índice no sistema e abrem uma página com ler_wiki quando precisam.
 */
export function Wiki({ id }: { id: string | undefined }) {
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const [paginas, setPaginas] = useState<PaginaWiki[] | null>(null)
  const [busca, setBusca] = useState('')
  const [editando, setEditando] = useState<PaginaWiki | 'nova' | null>(null)

  useEffect(() => {
    api
      .wiki(ws)
      .then(setPaginas)
      .catch(() => setPaginas([]))
    return ouveAvisos((a) => {
      if (a.tipo !== 'pagina') return
      setPaginas((ps) => {
        if (!ps) return ps
        const sem = ps.filter((p) => p.id !== a.pagina.id)
        if (a.removida) return sem
        return [a.pagina, ...sem].sort(
          (x, y) => Number(y.fixada) - Number(x.fixada) || y.atualizadoEm - x.atualizadoEm,
        )
      })
    })
  }, [ws])

  const filtrada = useMemo(() => {
    const t = busca.trim().toLowerCase()
    if (!paginas || !t) return paginas ?? []
    return paginas.filter((p) => p.titulo.toLowerCase().includes(t) || p.corpo.toLowerCase().includes(t))
  }, [paginas, busca])

  if (!paginas || !painel) return <p className="discreto">Carregando…</p>
  // sem página escolhida, abre a primeira (a fixada no topo) em vez de uma tela vazia
  const aberta = (id ? paginas.find((p) => p.id === id || p.slug === id) : paginas[0]) ?? null
  const abre = (p: PaginaWiki | null) => {
    setEditando(null)
    vai(`/w/${ws}/biblioteca/wiki${p ? `/${p.id}` : ''}`)
  }
  const autor = (tipo: string, quem: string | null) =>
    tipo === 'agente' ? painel.agentes.find((a) => a.id === quem) : painel.membros.find((m) => m.id === quem)

  if (paginas.length === 0 && !editando)
    return (
      <Vazio
        titulo="A wiki do time está vazia"
        texto="Escreva o que todo mundo precisa saber: clientes, jeito de escrever, como fazer deploy. Os agentes leem antes de perguntar, e você pode pedir para eles documentarem o que fizeram."
        estado="parado"
      >
        <Botao tipo="principal" icone="mais" onClick={() => setEditando('nova')}>
          Escrever a primeira página
        </Botao>
      </Vazio>
    )

  return (
    <div className={`wiki ${aberta || editando ? 'com-pagina' : ''}`}>
      <aside className="wiki-indice">
        <div className="linha">
          <input
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar na wiki"
            aria-label="Buscar na wiki"
          />
          <button
            type="button"
            className="botao-icone"
            aria-label="Nova página"
            title="Nova página"
            onClick={() => setEditando('nova')}
          >
            <Icone nome="mais" tamanho={16} />
          </button>
        </div>
        <ul>
          {filtrada.map((p) => {
            const quem = autor(p.editorTipo, p.editorId)
            return (
              <li key={p.id}>
                <button
                  type="button"
                  className={`wiki-item ${aberta?.id === p.id ? 'sel' : ''}`}
                  onClick={() => abre(p)}
                >
                  <span className="wiki-item-titulo">
                    {p.fixada && <Icone nome="fixar" tamanho={12} />}
                    {p.titulo}
                  </span>
                  <span className="item-sub">
                    {p.editorTipo === 'agente' && quem && 'cor' in quem && (
                      <Broto cor={quem.cor} expressao={quem.expressao} tamanho={14} />
                    )}
                    {quem?.nome ?? '?'} · {quando(p.atualizadoEm)}
                  </span>
                </button>
              </li>
            )
          })}
          {filtrada.length === 0 && <li className="discreto pequeno">Nada com essa busca.</li>}
        </ul>
      </aside>

      <article className="wiki-pagina">
        {editando ? (
          <Editor
            pagina={editando === 'nova' ? null : editando}
            fecha={(p) => {
              setEditando(null)
              if (p) abre(p)
            }}
          />
        ) : aberta ? (
          <Leitura
            pagina={aberta}
            paginas={paginas}
            autor={autor}
            abre={abre}
            edita={() => setEditando(aberta)}
          />
        ) : (
          <div className="wiki-dica">
            <Broto cor="ouro" expressao="curieux" tamanho={96} interativo seguir />
            <p className="discreto">
              Escolha uma página. Para ligar uma página a outra, escreva <code>[[endereço]]</code>.
            </p>
          </div>
        )}
      </article>
    </div>
  )
}

function Leitura({
  pagina,
  paginas,
  autor,
  abre,
  edita,
}: {
  pagina: PaginaWiki
  paginas: PaginaWiki[]
  autor: (tipo: string, quem: string | null) => { nome: string } | undefined
  abre: (p: PaginaWiki | null) => void
  edita: () => void
}) {
  const ws = useEstado((e) => e.ws) as string
  const [apagar, setApagar] = useState(false)
  const criador = autor(pagina.autorTipo, pagina.autorId)
  const editor = autor(pagina.editorTipo, pagina.editorId)
  const mencionam = paginas.filter((p) => p.id !== pagina.id && p.corpo.includes(`[[${pagina.slug}`))
  // [[slug]] no texto abre a página
  const clique = (e: MouseEvent) => {
    const a = (e.target as HTMLElement).closest('a[data-wiki]')
    if (!a) return
    e.preventDefault()
    const alvo = paginas.find((p) => p.slug === a.getAttribute('data-wiki'))
    if (alvo) abre(alvo)
  }
  return (
    <>
      <header className="wiki-topo">
        <button type="button" className="link-botao so-celular" onClick={() => abre(null)}>
          <Icone nome="esquerda" tamanho={14} /> Wiki
        </button>
        <div className="linha">
          <h2>{pagina.titulo}</h2>
          <span className="espaco" />
          <button
            type="button"
            className={`botao-icone ${pagina.fixada ? 'ativo' : ''}`}
            aria-pressed={pagina.fixada}
            aria-label={pagina.fixada ? 'Desafixar' : 'Fixar no topo'}
            title={pagina.fixada ? 'Desafixar' : 'Fixar no topo'}
            onClick={() => api.mudaPagina(ws, pagina.id, { fixada: !pagina.fixada })}
          >
            <Icone nome="fixar" tamanho={15} />
          </button>
          <Botao pequeno tipo="secundario" icone="lapis" onClick={edita}>
            Editar
          </Botao>
        </div>
        <p className="discreto pequeno">
          <code>{pagina.slug}</code> · criada por {criador?.nome ?? '?'} · editada por {editor?.nome ?? '?'}{' '}
          {quando(pagina.atualizadoEm)}
        </p>
      </header>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents lint/a11y/noStaticElementInteractions: só delega o clique dos links [[...]] */}
      <div className="wiki-corpo" onClick={clique}>
        {pagina.corpo.trim() ? (
          // o título já está no topo; um "# Título" igual na primeira linha não se repete
          <Texto
            texto={pagina.corpo.replace(/^\s*#\s+(.+)\n+/, (l, t: string) =>
              t.trim() === pagina.titulo ? '' : l,
            )}
          />
        ) : (
          <p className="discreto">Página em branco. Clique em Editar para escrever.</p>
        )}
      </div>
      {mencionam.length > 0 && (
        <footer className="wiki-mencoes">
          <p className="secao-titulo">CITADA EM</p>
          <div className="filtros">
            {mencionam.map((p) => (
              <button key={p.id} type="button" className="pilula" onClick={() => abre(p)}>
                {p.titulo}
              </button>
            ))}
          </div>
        </footer>
      )}
      <div className="linha wiki-rodape">
        {apagar ? (
          <>
            <span className="papel-texto-erro">Apagar "{pagina.titulo}" para todo o time?</span>
            <Botao
              pequeno
              tipo="perigo"
              onClick={async () => {
                await api.apagaPagina(ws, pagina.id)
                abre(null)
              }}
            >
              Apagar
            </Botao>
            <Botao pequeno tipo="fantasma" onClick={() => setApagar(false)}>
              Cancelar
            </Botao>
          </>
        ) : (
          <button type="button" className="link-botao pequeno discreto" onClick={() => setApagar(true)}>
            <Icone nome="lixo" tamanho={13} /> Apagar página
          </button>
        )}
      </div>
    </>
  )
}

function Editor({ pagina, fecha }: { pagina: PaginaWiki | null; fecha: (p?: PaginaWiki) => void }) {
  const ws = useEstado((e) => e.ws) as string
  const [titulo, setTitulo] = useState(pagina?.titulo ?? '')
  const [corpo, setCorpo] = useState(pagina?.corpo ?? '')
  const [previa, setPrevia] = useState(false)
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const salva = async () => {
    setErro('')
    setSalvando(true)
    try {
      const p = pagina
        ? await api.mudaPagina(ws, pagina.id, { titulo, corpo })
        : await api.criaPagina(ws, { titulo, corpo })
      fecha(p)
    } catch (x) {
      setErro((x as Error).message)
    } finally {
      setSalvando(false)
    }
  }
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
        placeholder="Título da página"
        aria-label="Título"
        required
        maxLength={120}
      />
      <div className="abas abas-p">
        <button type="button" className={previa ? '' : 'sel'} onClick={() => setPrevia(false)}>
          Escrever
        </button>
        <button type="button" className={previa ? 'sel' : ''} onClick={() => setPrevia(true)}>
          Ver como fica
        </button>
      </div>
      {previa ? (
        <div className="wiki-corpo wiki-previa">
          <Texto texto={corpo || '_Nada escrito ainda._'} />
        </div>
      ) : (
        <textarea
          value={corpo}
          onChange={(e) => setCorpo(e.target.value)}
          rows={18}
          aria-label="Texto da página"
          placeholder={'# Título\n\nTexto com **negrito**, listas com -, `código` e [[outra-pagina]].'}
          onKeyDown={(e) => {
            if (e.key === 's' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault()
              salva()
            }
          }}
        />
      )}
      {erro && (
        <p className="erro-texto" role="alert">
          {erro}
        </p>
      )}
      <div className="linha">
        <span className="discreto pequeno">Markdown. ⌘S salva.</span>
        <span className="espaco" />
        <Botao tipo="fantasma" pequeno onClick={() => fecha()}>
          Cancelar
        </Botao>
        <Botao tipo="principal" pequeno type="submit" disabled={salvando || !titulo.trim()}>
          {pagina ? 'Salvar' : 'Criar página'}
        </Botao>
      </div>
    </form>
  )
}

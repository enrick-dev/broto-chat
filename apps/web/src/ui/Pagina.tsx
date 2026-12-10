import type { ReactNode } from 'react'
import { Icone } from './Icone'

/**
 * O "para que serve" de uma página: um ? ao lado do título, com a frase na dica. A frase só aparece
 * aberta quando a página está vazia (no Vazio de cada tela).
 */
export function DicaTitulo({ texto }: { texto?: string }) {
  if (!texto) return null
  return (
    <button type="button" className="dica dica-titulo" data-dica={texto} aria-label={texto}>
      <Icone nome="ajuda" tamanho={14} />
    </button>
  )
}

export interface ItemNav {
  chave: string
  rotulo: string
  icone?: string
  /** algo no lugar do ícone (o ícone de um app, um Broto) */
  marca?: ReactNode
  contador?: number
}

/**
 * Página com navegação própria à esquerda (Configurações): o título em cima, os itens em grupos e
 * o conteúdo numa coluna central. No celular vira duas telas: a lista (raiz) e a seção, com voltar.
 */
export function PaginaComNav({
  titulo,
  grupos,
  atual,
  ir,
  children,
  largura = 'media',
  raiz = false,
  voltar,
}: {
  titulo: string
  grupos: { titulo?: string; itens: ItemNav[] }[]
  atual: string
  ir: (chave: string) => void
  children: ReactNode
  largura?: 'media' | 'larga'
  /** no celular, mostra só a lista */
  raiz?: boolean
  voltar?: () => void
}) {
  const rotulo = grupos.flatMap((g) => g.itens).find((i) => i.chave === atual)?.rotulo
  return (
    <div className={`pagina-nav ${raiz ? 'na-raiz' : 'na-secao'}`}>
      <nav className="pagina-nav-lado" aria-label={titulo}>
        <p className="pagina-nav-titulo">{titulo}</p>
        {grupos.map((g, i) => (
          <div key={g.titulo ?? i} className="pagina-nav-grupo">
            {g.titulo && <p className="pagina-nav-grupo-titulo">{g.titulo}</p>}
            {g.itens.map((it) => (
              <button
                key={it.chave}
                type="button"
                className={`pagina-nav-item ${atual === it.chave ? 'sel' : ''}`}
                aria-current={atual === it.chave ? 'page' : undefined}
                onClick={() => ir(it.chave)}
              >
                {it.marca ?? (it.icone ? <Icone nome={it.icone} tamanho={16} /> : null)}
                <span>{it.rotulo}</span>
                {it.contador ? <span className="pagina-nav-contador">{it.contador}</span> : null}
                <Icone nome="direita" tamanho={14} className="so-celular pagina-nav-seta" />
              </button>
            ))}
          </div>
        ))}
      </nav>
      <div className="pagina-nav-conteudo">
        <div className={`pagina-nav-coluna ${largura}`}>
          {voltar && (
            <button type="button" className="pagina-nav-voltar so-celular" onClick={voltar}>
              <Icone nome="esquerda" tamanho={16} /> {titulo}
              <span className="discreto"> · {rotulo}</span>
            </button>
          )}
          {children}
        </div>
      </div>
    </div>
  )
}

/** Título de seção da página, com subtítulo e ações à direita. */
export function TopoSecao({
  titulo,
  texto,
  children,
}: {
  titulo: string
  texto?: string
  children?: ReactNode
}) {
  return (
    <header className="topo-secao">
      <div>
        <h1>
          {titulo}
          <DicaTitulo texto={texto} />
        </h1>
      </div>
      {children && <div className="topo-secao-acoes">{children}</div>}
    </header>
  )
}

/**
 * Página com abas no topo (Trabalho, Biblioteca, Loja): o título da página, a frase da aba atual
 * e as abas logo abaixo. A lista de conversas continua ao lado, como em toda página.
 */
export function PaginaComAbas({
  titulo,
  texto,
  abas,
  atual,
  ir,
  acoes,
  children,
  largura = 'media',
}: {
  titulo: string
  texto?: string
  abas: ItemNav[]
  atual: string
  ir: (chave: string) => void
  acoes?: ReactNode
  children: ReactNode
  largura?: 'media' | 'larga'
}) {
  return (
    <div className="pagina">
      <div className={`pagina-coluna ${largura}`}>
        <header className="pagina-topo">
          <div>
            <h1>
              {titulo}
              <DicaTitulo texto={texto} />
            </h1>
          </div>
          {acoes && <div className="topo-secao-acoes">{acoes}</div>}
        </header>
        <nav className="abas-pagina" aria-label={titulo}>
          {abas.map((it) => (
            <button
              key={it.chave}
              type="button"
              className={atual === it.chave ? 'sel' : ''}
              aria-current={atual === it.chave ? 'page' : undefined}
              onClick={() => ir(it.chave)}
            >
              {it.marca ?? (it.icone ? <Icone nome={it.icone} tamanho={15} /> : null)}
              {it.rotulo}
              {it.contador ? <span className="abas-pagina-contador">{it.contador}</span> : null}
            </button>
          ))}
        </nav>
        {children}
      </div>
    </div>
  )
}

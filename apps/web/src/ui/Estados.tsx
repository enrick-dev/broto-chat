import { useEffect, useRef } from 'react'
import { Botao } from './base'

/** Carregando: três linhas com pulso suave. Sem movimento quando a pessoa pede (CSS). */
export function Esqueleto({ rotulo = 'Carregando', linhas = 3 }: { rotulo?: string; linhas?: number }) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: o spec pede role=status com aria-busy numa caixa de linhas
    <div className="esqueleto" role="status" aria-busy="true" aria-label={rotulo}>
      {Array.from({ length: linhas }, (_, i) => (
        <span key={i} className="esqueleto-linha" />
      ))}
    </div>
  )
}

/** Erro de carga: título, texto curto e "Tentar de novo" com o foco. */
export function Falha({
  titulo = 'Não deu para carregar',
  texto = 'Confira a conexão e tente de novo.',
  aoTentar,
}: {
  titulo?: string
  texto?: string
  aoTentar: () => void
}) {
  const caixa = useRef<HTMLDivElement>(null)
  useEffect(() => {
    caixa.current?.querySelector('button')?.focus()
  }, [])
  return (
    <div className="falha" role="alert" ref={caixa}>
      <h2>{titulo}</h2>
      <p>{texto}</p>
      <Botao onClick={aoTentar}>Tentar de novo</Botao>
    </div>
  )
}

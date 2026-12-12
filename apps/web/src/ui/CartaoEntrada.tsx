import type { ReactNode } from 'react'
import { Broto } from './Broto'
import { Jardim } from './Jardim'

/**
 * A casa das telas de entrada (entrar, cadastro, convite): o mesmo fundo e o mesmo cartão das
 * boas-vindas do app de computador (apps/desktop/recursos/inicio). As medidas-chave estão em
 * MEDIDAS_ENTRADA e um teste confere com o inicio.css, para as duas casas não divergirem.
 */
export const MEDIDAS_ENTRADA = {
  largura: 460,
  raio: 20,
  padding: '26px 26px 22px',
} as const

/** O trio do topo: o do meio (azul) olha o campo, desvia na senha e fica triste no erro. */
export function TrioEntrada({
  expressao,
  olhar,
  ocupado,
  seguir,
}: {
  expressao?: string
  olhar?: string | undefined
  ocupado?: boolean
  seguir?: boolean
}) {
  return (
    <div className="trio" aria-hidden="true">
      <Broto cor="ouro" tamanho={34} expressao="heureux" />
      <Broto
        cor="bleu"
        tamanho={40}
        estado={ocupado ? 'pensando' : 'parado'}
        seguir={seguir ?? false}
        interativo
        agenteId="entrar"
        expressao={expressao}
        olhar={olhar}
      />
      <Broto cor="vert" tamanho={34} expressao="curieux" />
    </div>
  )
}

export function CartaoEntrada({
  cabecalho,
  passo,
  fora,
  children,
}: {
  cabecalho: ReactNode
  /** muda a cada troca de passo (entrar, criar): o cartão repete a entrada */
  passo: string
  /** uma linha pequena abaixo do cartão */
  fora?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="entrada">
      <div className="entrada-ceu" aria-hidden="true" />
      <div className="entrada-grama" aria-hidden="true" />
      <Jardim />
      <main className="entrada-cena">
        <div className="entrada-coluna">
          <section className="entrada-cartao" key={passo}>
            {cabecalho}
            {children}
          </section>
          {fora && <p className="entrada-nota">{fora}</p>}
        </div>
      </main>
    </div>
  )
}

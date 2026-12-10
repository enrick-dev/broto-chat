import type { DetailedHTMLProps, HTMLAttributes } from 'react'

/** Atributos do <broto-pet>, o mascote (ver broto-chat-mascot). */
interface BrotoPetAttrs extends DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> {
  state?: string
  expression?: string
  color?: string
  size?: number | string
  follow?: boolean
  /** olhar parado: cima | baixo | esquerda | direita | "x,y" */
  look?: string
  /** reage ao ponteiro: atento, feliz no clique, contente com carinho */
  interactive?: boolean
  frozen?: number | string
}

/** O elemento, com a reação curta que ele expõe. */
export interface BrotoPetElement extends HTMLElement {
  reage?: (r: string, segundos?: number) => void
}

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'broto-pet': BrotoPetAttrs
    }
  }
}

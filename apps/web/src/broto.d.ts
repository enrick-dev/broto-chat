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
  /** chapéu 3D: nenhum | natal | bruxa (precisa de chapeu3d.js e chapeus/ ao lado do script) */
  acessorio?: string
  /** agenda própria de piscadas e olhadelas; o id do agente serve */
  semente?: string
}

/** O elemento, com a reação curta que ele expõe. */
export interface BrotoPetElement extends HTMLElement {
  /** uma reação do catálogo (olha-horizonte, vira-esquerda…), uma ação ou uma expressão */
  reage?: (r: string, segundos?: number) => void
}

/** Uma reação do catálogo do mascote (`customElements.get('broto-pet').reacoes`). */
export interface ReacaoBroto {
  id: string
  nome: string
  grupo: 'olhar' | 'corpo' | 'ponteiro' | 'plataforma' | 'emocao'
  quando: string
  duracao: number
  segue: boolean
}

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'broto-pet': BrotoPetAttrs
    }
  }
}

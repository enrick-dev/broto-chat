import type { DetailedHTMLProps, HTMLAttributes } from 'react'

/** Atributos do <broto-pet>, o mascote (ver broto-chat-mascot). */
interface BrotoPetAttrs extends DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> {
  state?: string
  expression?: string
  color?: string
  size?: number | string
  follow?: boolean
  frozen?: number | string
}

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'broto-pet': BrotoPetAttrs
    }
  }
}

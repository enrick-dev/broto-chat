import { redige } from './logSeguro'

/**
 * O escopo efetivo de um agente numa conversa (#562, #561, chips da #291): o que ele pode mexer
 * e o que não pode. O motor calcula; o servidor só repassa. Rótulos nunca levam segredo nem
 * e-mail completo.
 */

export type TipoItemEscopo = 'pasta' | 'conta' | 'maquina' | 'ferramenta'

export interface ItemEscopo {
  /** estável: `pasta`, `maquina:<id>`, `app:<conexaoId>`, `grupo:<id>` */
  chave: string
  tipo: TipoItemEscopo
  rotulo: string
}

export interface ItemForaDoEscopo {
  /** `grupo:<id>`, `app:<conexaoId>`, `regra:<alvo>` ou a chave de um item reduzido */
  chave: string
  rotulo: string
  /** tirado nesta conversa (a pessoa reduziu); sem isso, o agente não tem por configuração */
  reduzido?: true
}

export interface EscopoEfetivo {
  pode: ItemEscopo[]
  naoPode: ItemForaDoEscopo[]
}

/** O que a conversa tirou do agente. Só cresce: ampliar vai pelo cartão de aprovação (#166). */
export type ReducoesEscopo = string[]

/** ana.souza@empresa.com → a***@e***.com */
export function mascaraEmail(texto: string): string {
  return texto.replace(
    /([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9])[A-Za-z0-9-]*((?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})/g,
    (_, u: string, d: string, fim: string) => `${u}***@${d}***${fim.slice(fim.lastIndexOf('.'))}`,
  )
}

/** Rótulo pronto para a tela: sem segredo, e-mail mascarado, uma linha curta. */
export function rotuloSeguro(texto: string): string {
  const limpo = mascaraEmail(redige(texto)).replace(/\s+/g, ' ').trim()
  return limpo.length > 60 ? `${limpo.slice(0, 59)}…` : limpo
}

/**
 * O histórico de uma execução num formato neutro. Cada provedor traduz de e para o seu. É o
 * que fica salvo em `execucoes.historico`, para retomar depois de uma aprovação.
 */
export interface Chamada {
  id: string
  nome: string
  argumentos: Record<string, unknown>
}

export interface Resultado {
  chamadaId: string
  nome: string
  conteudo: string
  erro?: boolean
}

export type Turno =
  | { papel: 'usuario'; texto: string }
  | { papel: 'assistente'; texto: string; chamadas: Chamada[] }
  | { papel: 'ferramenta'; resultados: Resultado[] }

export interface DefinicaoFerramenta {
  nome: string
  descricao: string
  parametros: Record<string, unknown>
}

export interface Resposta {
  texto: string
  chamadas: Chamada[]
  uso: { entrada: number; saida: number }
}

export interface Pedido {
  sistema: string
  turnos: Turno[]
  ferramentas: DefinicaoFerramenta[]
  modelo: string
  esforco: 'baixo' | 'medio' | 'alto'
  /** pasta do agente, para provedores que rodam um programa local */
  pasta: string
  sinal?: AbortSignal
}

export interface Provedor {
  responde(p: Pedido): Promise<Resposta>
}

import type { Id, Maquina } from './index'

/**
 * O protocolo entre o servidor e uma máquina (`apps/maquina`). A máquina liga para o servidor
 * por WebSocket (nunca o contrário: funciona atrás de roteador e firewall) e obedece às ordens.
 */
export const VERSAO_PROTOCOLO = 1

/** Uma ordem do servidor para a máquina, sempre em nome de um agente (cada um tem a sua pasta e a sua tela). */
export type Ordem =
  | {
      tipo: 'exec'
      agente: Id
      comando: string
      env?: Record<string, string>
      segundos?: number
      maxSaidaKb?: number
    }
  | { tipo: 'tela'; agente: Id; conversa?: Id }
  | {
      tipo: 'mouse'
      agente: Id
      conversa?: Id
      acao: 'clicar' | 'duplo' | 'direito' | 'mover' | 'rolar' | 'arrastar'
      x?: number
      y?: number
      ate?: { x: number; y: number }
      direcao?: 'cima' | 'baixo' | 'esquerda' | 'direita'
      quantidade?: number
    }
  | { tipo: 'teclado'; agente: Id; conversa?: Id; texto?: string; teclas?: string }
  | { tipo: 'navegador'; agente: Id; conversa?: Id; url: string }
  | ({ tipo: 'pagina'; agente: Id; conversa?: Id } & (
      | { acao: 'ler' }
      | { acao: 'clicar'; alvo: string }
      | { acao: 'preencher'; alvo: string; texto: string; enviar?: boolean }
    ))
  | { tipo: 'desliga-tela'; agente: Id }
  /** quem usou a tela do agente (último uso e usos dos últimos 120 s), só para aviso */
  | { tipo: 'uso-tela'; agente: Id }
  /** como a máquina está agora: carga, memória e disco */
  | { tipo: 'saude' }
  /** fecha todas as telas e navegadores e reconecta (os agentes voltam limpos) */
  | { tipo: 'reinicia' }

export interface RespostaSaude {
  /** carga média do último minuto dividida pelos núcleos (1 = todos ocupados) */
  carga: number
  memoriaUsadaMb: number
  memoriaMb: number
  disco: { usadoGb: number; totalGb: number } | null
  /** há quantos segundos o computador está ligado */
  ligadaHa: number
  /** telas abertas agora (agentes com área de trabalho ligada) */
  telas: number
}

/** Uma ordem que a máquina recebeu, para o registro (sem os textos digitados nem segredos). */
export interface OrdemRegistrada {
  em: number
  agenteId: Id | null
  tipo: Ordem['tipo']
  resumo: string
  ok: boolean
  erro: string | null
  ms: number
}

/** O que a ordem `pagina` devolve: o que fez e como a página ficou. */
export interface RespostaPagina {
  feito: string
  pagina: {
    url: string
    titulo: string
    texto: string
    links: { texto: string; href: string }[]
    campos: { tipo: string; nome: string; rotulo: string }[]
  }
}

/** O que cada ordem devolve. */
export interface RespostaExec {
  saida: string
  codigo: number
  /** o comando foi encerrado por passar do tempo ou da saída permitida */
  estouro?: 'tempo' | 'saida'
}
export interface RespostaTela {
  /** PNG em base64 */
  png: string
  largura: number
  altura: number
}

export type DoServidor =
  | { t: 'pede'; id: string; ordem: Ordem }
  | { t: 'abre-tela'; sessao: string; agente: Id; somenteVer: boolean }
  | { t: 'fecha-tela'; sessao: string }
  | { t: 'tchau'; motivo: string }

export type DaMaquina =
  | { t: 'ola'; versao: number; sistema: NonNullable<Maquina['sistema']> }
  | { t: 'resposta'; id: string; ok: boolean; dados?: unknown; erro?: string }
  | { t: 'tela-fechou'; sessao: string }

/**
 * Gravar uma tarefa para a Seiva repetir (ADR 0031). Passos estruturados, sem imagem. O filtro de
 * segredos roda no servidor antes de gravar: valor suspeito vira [oculto] e o passo vira sensível.
 * Função pura, sem Bun nem Node.
 */
import { redige } from './logSeguro'

export const TIPOS_DE_PASSO = ['abrir', 'clicar', 'digitar', 'escolher', 'esperar'] as const
export type TipoDePasso = (typeof TIPOS_DE_PASSO)[number]

export interface PassoGravado {
  ordem: number
  tipo: TipoDePasso
  /** rótulo, papel ou endereço, em texto */
  alvo: string
  /** só quando não for sensível */
  valor?: string
  sensivel: boolean
}

/** Passo como chega da tela, antes do filtro. */
export interface PassoBruto {
  tipo: TipoDePasso
  alvo: string
  valor?: string
  /** tipo do campo na tela (password, text, email...) e dica de autocompletar */
  campo?: string
  autocompletar?: string
}

/** Gravação bruta (já filtrada) à espera de aprovar ou descartar; some em 24 horas. */
export interface Gravacao {
  id: string
  workspaceId: string
  pessoaId: string
  titulo: string
  passos: PassoGravado[]
  criadoEm: number
  expiraEm: number
}

export const OCULTO = '[oculto]'
export const EXPIRA_GRAVACAO_MS = 24 * 60 * 60 * 1000

const ALVO_SENSIVEL =
  /senha|password|passwd|cvv|cvc|cart[aã]o|card.?number|token|segredo|secret|api.?key|otp|2fa|c[oó]digo de verifica/i
const AUTOCOMPLETAR_SENSIVEL = /password|cc-|one-time-code|current-password|new-password/i
// cartão: 13 a 19 dígitos, com espaços ou hífens
const CARTAO = /\b(?:\d[ -]?){13,19}\b/
// chaves e tokens sem nome conhecido: sequência longa e misturada
const CHAVE_LONGA = /\b[A-Za-z0-9_-]{32,}\b/
const JWT = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*/
const PASSOS_QUE_ENVIAM =
  /pagar|pagamento|enviar|apagar|excluir|comprar|login|entrar|sign.?in|delete|send|pay/i

const valorSuspeito = (v: string) => redige(v) !== v || CARTAO.test(v) || CHAVE_LONGA.test(v) || JWT.test(v)

/** Passa cada passo pelo filtro. Nunca devolve valor suspeito. */
export function filtraPassos(brutos: PassoBruto[]): PassoGravado[] {
  return brutos.map((p, i) => {
    const alvoOriginal = p.alvo
    let sensivel =
      p.campo?.toLowerCase() === 'password' ||
      AUTOCOMPLETAR_SENSIVEL.test(p.autocompletar ?? '') ||
      ALVO_SENSIVEL.test(alvoOriginal)
    let valor = p.valor
    if (valor !== undefined && (sensivel || valorSuspeito(valor))) {
      sensivel = true
      valor = OCULTO
    }
    // endereço com usuário e senha, ou token no alvo
    let alvo = redige(alvoOriginal)
    if (alvo !== alvoOriginal) sensivel = true
    if (CARTAO.test(alvo) || JWT.test(alvo) || CHAVE_LONGA.test(alvo)) {
      alvo = OCULTO
      sensivel = true
    }
    if (p.tipo !== 'digitar' && p.tipo !== 'escolher') valor = undefined
    if (PASSOS_QUE_ENVIAM.test(alvoOriginal) && p.tipo === 'clicar') sensivel = true
    return { ordem: i + 1, tipo: p.tipo, alvo, ...(valor === undefined ? {} : { valor }), sensivel }
  })
}

/** Texto da habilidade proposta: nunca leva valor sensível, só avisa que ali há um cartão. */
export function instrucaoDosPassos(passos: PassoGravado[]): string {
  return passos
    .map((p) => {
      const base = `${p.ordem}. ${p.tipo} ${p.alvo}`
      const v = p.valor && !p.sensivel ? `: ${p.valor}` : ''
      const aviso = p.sensivel ? ' (passo sensível: pede cartão de aprovação)' : ''
      return `${base}${v}${aviso}`
    })
    .join('\n')
}

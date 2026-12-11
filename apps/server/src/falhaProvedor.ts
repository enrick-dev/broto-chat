/**
 * Classifica a falha de um provedor de IA (#288). Só lê status, cabeçalhos e um trecho curto
 * da mensagem; nunca devolve o texto cru (pode ter chave ou e-mail).
 */
export type TipoFalha = 'limite' | 'sem_credito' | 'auth' | 'transitoria' | 'outra'

export type FalhaClassificada = {
  tipo: TipoFalha
  /** a conta fica pausada até aqui (epoch ms); só em 'limite' e 'sem_credito' */
  resetEm: number | null
  /** vale a pena trocar para o modelo de reserva */
  trocavel: boolean
}

type Entrada = {
  status?: number
  mensagem?: string
  cabecalhos?: Record<string, string | undefined>
}

const PAUSA_PADRAO_MS = 5 * 60_000
const PAUSA_MAX_MS = 24 * 3_600_000

function cab(c: Entrada['cabecalhos'], nome: string): string | undefined {
  if (!c) return undefined
  const k = Object.keys(c).find((x) => x.toLowerCase() === nome)
  return k ? c[k] : undefined
}

function resetDosCabecalhos(c: Entrada['cabecalhos'], agora: number): number | null {
  const ra = cab(c, 'retry-after')
  if (ra) {
    const s = Number(ra)
    if (Number.isFinite(s) && s >= 0) return agora + Math.min(s * 1000, PAUSA_MAX_MS)
    const d = Date.parse(ra)
    if (!Number.isNaN(d)) return Math.min(Math.max(d, agora), agora + PAUSA_MAX_MS)
  }
  const rr = cab(c, 'anthropic-ratelimit-requests-reset') ?? cab(c, 'x-ratelimit-reset')
  if (rr) {
    const d = Date.parse(rr)
    if (!Number.isNaN(d)) return Math.min(Math.max(d, agora), agora + PAUSA_MAX_MS)
  }
  return null
}

export function classificarFalha(e: Entrada, agora = Date.now()): FalhaClassificada {
  const msg = (e.mensagem ?? '').slice(0, 300).toLowerCase()
  const semCredito = e.status === 402 || /credit|saldo|billing|quota exceeded|insufficient/.test(msg)
  if (semCredito) {
    return { tipo: 'sem_credito', resetEm: agora + PAUSA_MAX_MS, trocavel: true }
  }
  if (e.status === 429 || /rate.?limit|usage limit|limite de uso/.test(msg)) {
    const reset = resetDosCabecalhos(e.cabecalhos, agora) ?? agora + PAUSA_PADRAO_MS
    return { tipo: 'limite', resetEm: reset, trocavel: true }
  }
  if (e.status === 401 || e.status === 403) return { tipo: 'auth', resetEm: null, trocavel: true }
  if (e.status === 408 || e.status === 409 || (e.status !== undefined && e.status >= 500)) {
    return { tipo: 'transitoria', resetEm: null, trocavel: false }
  }
  return { tipo: 'outra', resetEm: null, trocavel: false }
}

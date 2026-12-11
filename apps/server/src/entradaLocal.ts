import type { Config } from '@broto/config'
import type { Context } from 'hono'
import { hash } from './auth'

/** Entrada sem senha neste computador (#356). Fecha em tudo que não for o próprio computador. */

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])
const HOSTS_LOCAIS = new Set(['localhost', '127.0.0.1', '[::1]'])
const CABECALHOS_DE_PROXY = [
  'x-forwarded-for',
  'x-forwarded-host',
  'x-real-ip',
  'forwarded',
  'via',
  'cf-connecting-ip',
]
export const VALIDADE_TICKET_MS = 60_000
export const DURACAO_ENTRADA_LOCAL_MS = 8 * 3600_000

/** O recurso está disponível neste servidor: flag ligada, escutando só em loopback, com token do app e sem proxy de confiança. */
export function entradaLocalLigada(cfg: Config): boolean {
  const hostLocal = cfg.HOST === '127.0.0.1' || cfg.HOST === '::1' || cfg.HOST === 'localhost'
  return cfg.ENTRAR_NESTE_COMPUTADOR === 'ligado' && hostLocal && Boolean(cfg.APP_TOKEN) && !cfg.TRUST_PROXY
}

/** O pedido veio do próprio computador, direto (nada de proxy, funnel ou Host de fora). Sem IP de conexão, nega. */
export function pedidoDoProprioComputador(c: Context): boolean {
  const ip = (c.env as { ip?: string } | undefined)?.ip
  if (!ip || !LOOPBACK.has(ip)) return false
  if (CABECALHOS_DE_PROXY.some((h) => c.req.header(h) !== undefined)) return false
  const host = (c.req.header('host') ?? '').toLowerCase().replace(/:\d+$/, '')
  return HOSTS_LOCAIS.has(host)
}

/** Bilhetes de uso único, só em memória; guarda o hash, nunca o valor. */
export class Bilhetes {
  private m = new Map<string, number>()
  emite(): string {
    const t = `bl_${Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url')}`
    this.limpa()
    this.m.set(hash(t), Date.now() + VALIDADE_TICKET_MS)
    return t
  }
  /** Gasta o bilhete: vale uma vez só e dentro da validade. */
  gasta(t: string): boolean {
    const h = hash(t)
    const ate = this.m.get(h)
    this.m.delete(h)
    return ate !== undefined && ate > Date.now()
  }
  private limpa() {
    const agora = Date.now()
    for (const [h, ate] of this.m) if (ate <= agora) this.m.delete(h)
  }
}

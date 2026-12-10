import type { Context, MiddlewareHandler } from 'hono'

/**
 * Limite de tentativas em memória (janela deslizante). Conta só as falhas: quem acerta não
 * gasta o limite. Ao estourar, a chave fica bloqueada até a falha mais antiga sair da janela.
 */
export class Limitador {
  private falhas = new Map<string, number[]>()
  constructor(
    private max: number,
    private janelaMs: number,
    private agora: () => number = Date.now,
  ) {}

  private poda(chave: string): number[] {
    const t = this.agora() - this.janelaMs
    const l = (this.falhas.get(chave) ?? []).filter((x) => x > t)
    if (l.length) this.falhas.set(chave, l)
    else this.falhas.delete(chave)
    return l
  }

  /** segundos até poder tentar de novo; 0 se pode agora */
  espera(chave: string): number {
    const l = this.poda(chave)
    if (l.length < this.max) return 0
    return Math.max(1, Math.ceil(((l[0] ?? 0) + this.janelaMs - this.agora()) / 1000))
  }

  falhou(chave: string) {
    this.poda(chave)
    const l = this.falhas.get(chave) ?? []
    l.push(this.agora())
    this.falhas.set(chave, l)
    if (this.falhas.size > 50_000) this.falhas.delete(this.falhas.keys().next().value as string)
  }

  acertou(chave: string) {
    this.falhas.delete(chave)
  }
}

/**
 * Bloqueio crescente por conta após códigos TOTP errados: a partir de `apos` falhas seguidas,
 * 30 s, depois o dobro a cada nova falha, até 1 hora. Acertar zera.
 */
export class BloqueioTotp {
  private m = new Map<string, { n: number; ate: number }>()
  constructor(
    private apos = 5,
    private agora: () => number = Date.now,
  ) {}
  espera(chave: string): number {
    const e = this.m.get(chave)
    return e && e.ate > this.agora() ? Math.ceil((e.ate - this.agora()) / 1000) : 0
  }
  falhou(chave: string) {
    const n = (this.m.get(chave)?.n ?? 0) + 1
    const ate = n >= this.apos ? this.agora() + Math.min(3_600_000, 30_000 * 2 ** (n - this.apos)) : 0
    this.m.set(chave, { n, ate })
  }
  acertou(chave: string) {
    this.m.delete(chave)
  }
}

export const recusaComEspera = (c: Context, segundos: number) =>
  c.json({ erro: 'Muitas tentativas. Espere um pouco e tente de novo.' }, 429, {
    'Retry-After': String(segundos),
  })

/**
 * O IP de quem pediu. `X-Forwarded-For` só vale quando o servidor está atrás de um proxy de
 * confiança (TRUST_PROXY); senão qualquer um forjaria o cabeçalho para fugir do limite.
 */
export function ipDoPedido(c: Context, confiaNoProxy: boolean): string {
  if (confiaNoProxy) {
    const xff = c.req.header('x-forwarded-for')?.split(',').at(-1)?.trim()
    if (xff) return xff
    const real = c.req.header('x-real-ip')?.trim()
    if (real) return real
  }
  return (c.env as { ip?: string } | undefined)?.ip ?? 'local'
}

/**
 * Barra por IP antes da rota e conta como falha as respostas 401, 403 e 404 (ou todas, em
 * `contaTudo`, para rotas que criam coisas, como o cadastro).
 */
export function limitaPorIp(l: Limitador, ip: (c: Context) => string, contaTudo = false): MiddlewareHandler {
  return async (c, next) => {
    const chave = ip(c)
    const e = l.espera(chave)
    if (e) return recusaComEspera(c, e)
    await next()
    if (contaTudo || [401, 403, 404].includes(c.res.status)) l.falhou(chave)
  }
}

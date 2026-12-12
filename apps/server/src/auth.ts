import type { Banco } from '@broto/db'
import type { Pessoa } from '@broto/tipos'
import type { Context } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'

export const COOKIE = 'broto_sessao'
const DURACAO = 30 * 24 * 3600_000

export const hash = (token: string) => new Bun.CryptoHasher('sha256').update(token).digest('hex')

export async function hashSenha(senha: string) {
  return Bun.password.hash(senha)
}

export async function confereSenha(senha: string, h: string) {
  return Bun.password.verify(senha, h).catch(() => false)
}

/** "Chrome no macOS": o nome da sessão na lista, a partir do navegador. */
function nomeDoNavegador(ua: string) {
  const nav = /Edg\//.test(ua)
    ? 'Edge'
    : /Firefox\//.test(ua)
      ? 'Firefox'
      : /Chrome\//.test(ua)
        ? 'Chrome'
        : /Safari\//.test(ua)
          ? 'Safari'
          : 'Navegador'
  const so = /iPhone|iPad/.test(ua)
    ? 'iOS'
    : /Android/.test(ua)
      ? 'Android'
      : /Mac OS X/.test(ua)
        ? 'macOS'
        : /Windows/.test(ua)
          ? 'Windows'
          : /Linux/.test(ua)
            ? 'Linux'
            : ''
  return so ? `${nav} no ${so}` : nav
}

export function abreSessao(
  c: Context,
  db: Banco,
  pessoa: Pessoa,
  seguro: boolean,
  opcoes: { duracaoMs?: number; nome?: string } = {},
) {
  const token = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url')
  db.criaSessao(
    hash(token),
    pessoa.id,
    opcoes.duracaoMs ?? DURACAO,
    'navegador',
    opcoes.nome ?? nomeDoNavegador(c.req.header('user-agent') ?? ''),
  )
  setCookie(c, COOKIE, token, {
    httpOnly: true,
    sameSite: 'Lax',
    secure: seguro,
    path: '/',
    maxAge: (opcoes.duracaoMs ?? DURACAO) / 1000,
  })
}

export function pessoaDoPedido(c: Context, db: Banco): Pessoa | null {
  const portador = c.req.header('authorization')?.match(/^Bearer (brt_[\w-]+)$/)?.[1]
  if (portador) return db.pessoaDaSessao(hash(portador), 'token')
  const token = getCookie(c, COOKIE)
  return token ? db.pessoaDaSessao(hash(token)) : null
}

export function fechaSessao(c: Context, db: Banco) {
  const token = getCookie(c, COOKIE)
  if (token) db.apagaSessao(hash(token))
  deleteCookie(c, COOKIE, { path: '/' })
}

// ---- tokens pessoais (CLI e scripts): "Authorization: Bearer brt_..."

export function novoTokenPessoal() {
  return `brt_${Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString('base64url')}`
}

export const hashDoToken = hash

/** O hash da sessão deste pedido (para marcar "esta sessão" na lista). */
export function hashDaSessao(c: Context) {
  const token = getCookie(c, COOKIE)
  return token ? hash(token) : null
}

// ---- dois fatores: TOTP (RFC 6238), 6 dígitos, 30 segundos, HMAC-SHA1

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export function novoSegredoTotp() {
  const bytes = crypto.getRandomValues(new Uint8Array(20))
  let bits = ''
  for (const b of bytes) bits += b.toString(2).padStart(8, '0')
  let s = ''
  for (let i = 0; i + 5 <= bits.length; i += 5) s += B32[Number.parseInt(bits.slice(i, i + 5), 2)]
  return s
}

function base32(s: string) {
  let bits = ''
  for (const c of s.replace(/=+$/, '').toUpperCase()) {
    const v = B32.indexOf(c)
    if (v < 0) continue
    bits += v.toString(2).padStart(5, '0')
  }
  const out = new Uint8Array(Math.floor(bits.length / 8))
  for (let i = 0; i < out.length; i++) out[i] = Number.parseInt(bits.slice(i * 8, i * 8 + 8), 2)
  return out
}

export function codigoTotp(segredo: string, t = Date.now()) {
  const passo = Math.floor(t / 30_000)
  const msg = new Uint8Array(8)
  new DataView(msg.buffer).setBigUint64(0, BigInt(passo))
  const h = new Bun.CryptoHasher('sha1', base32(segredo)).update(msg).digest()
  const o = (h[h.length - 1] ?? 0) & 0xf
  const n = (((h[o] ?? 0) & 0x7f) << 24) | ((h[o + 1] ?? 0) << 16) | ((h[o + 2] ?? 0) << 8) | (h[o + 3] ?? 0)
  return String(n % 1_000_000).padStart(6, '0')
}

/**
 * O passo (janela de 30 s) em que o código vale, ou null. Aceita o passo anterior, o atual e o
 * seguinte (relógios um pouco fora). Só aceita passo depois de `ultimo`: código já usado não
 * entra de novo (RFC 6238, seção 5.2).
 */
export function passoTotp(segredo: string, codigo: string, t = Date.now(), ultimo: number | null = null) {
  const c = codigo.replace(/\s/g, '')
  if (!/^\d{6}$/.test(c)) return null
  const agora = Math.floor(t / 30_000)
  for (const passo of [agora - 1, agora, agora + 1]) {
    if (ultimo !== null && passo <= ultimo) continue
    if (codigoTotp(segredo, passo * 30_000) === c) return passo
  }
  return null
}

/** Aceita o código atual e o do passo anterior e seguinte (relógios um pouco fora). */
export function confereTotp(segredo: string, codigo: string, t = Date.now()) {
  return passoTotp(segredo, codigo, t) !== null
}

export function linkTotp(segredo: string, email: string) {
  return `otpauth://totp/broto.chat:${encodeURIComponent(email)}?secret=${segredo}&issuer=broto.chat`
}

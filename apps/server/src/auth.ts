import type { Banco } from '@broto/db'
import type { Pessoa } from '@broto/tipos'
import type { Context } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'

export const COOKIE = 'broto_sessao'
const DURACAO = 30 * 24 * 3600_000

const hash = (token: string) => new Bun.CryptoHasher('sha256').update(token).digest('hex')

export async function hashSenha(senha: string) {
  return Bun.password.hash(senha)
}

export async function confereSenha(senha: string, h: string) {
  return Bun.password.verify(senha, h).catch(() => false)
}

export function abreSessao(c: Context, db: Banco, pessoa: Pessoa, seguro: boolean) {
  const token = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url')
  db.criaSessao(hash(token), pessoa.id, DURACAO)
  setCookie(c, COOKIE, token, {
    httpOnly: true,
    sameSite: 'Lax',
    secure: seguro,
    path: '/',
    maxAge: DURACAO / 1000,
  })
}

export function pessoaDoPedido(c: Context, db: Banco): Pessoa | null {
  const token = getCookie(c, COOKIE)
  return token ? db.pessoaDaSessao(hash(token)) : null
}

export function fechaSessao(c: Context, db: Banco) {
  const token = getCookie(c, COOKIE)
  if (token) db.apagaSessao(hash(token))
  deleteCookie(c, COOKIE, { path: '/' })
}

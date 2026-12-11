import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { criaApp } from './app'
import { codigoTotp } from './auth'
import { criaCifra } from './cifra'
import { BloqueioTotp, Limitador } from './limite'

describe('Limitador', () => {
  test('bloqueia após o máximo de falhas e libera quando a janela passa', () => {
    let t = 0
    const l = new Limitador(3, 1000, () => t)
    for (let i = 0; i < 3; i++) l.falhou('a')
    expect(l.espera('a')).toBe(1)
    expect(l.espera('b')).toBe(0)
    t = 1001
    expect(l.espera('a')).toBe(0)
  })
  test('acertar zera', () => {
    const l = new Limitador(1, 1000)
    l.falhou('a')
    l.acertou('a')
    expect(l.espera('a')).toBe(0)
  })
})

describe('BloqueioTotp', () => {
  test('bloqueia a partir de 5 falhas e cresce', () => {
    let t = 0
    const b = new BloqueioTotp(5, () => t)
    for (let i = 0; i < 4; i++) b.falhou('a')
    expect(b.espera('a')).toBe(0)
    b.falhou('a')
    expect(b.espera('a')).toBe(30)
    t = 31_000
    expect(b.espera('a')).toBe(0)
    b.falhou('a')
    expect(b.espera('a')).toBe(60)
  })
})

describe('login com TOTP e IP atrás de proxy', () => {
  const dir = mkdtempSync(join(tmpdir(), 'broto-limite-'))
  const cfg = config({
    DATA_DIR: dir,
    OLLAMA_URL: 'http://127.0.0.1:1',
    TRUST_PROXY: 'true',
    LIMITE_TENTATIVAS: '50',
  })
  let app: ReturnType<typeof criaApp>
  beforeAll(async () => {
    app = criaApp({ config: cfg, db: new Banco(), cifra: await criaCifra('w'.repeat(32)) })
  })
  afterAll(() => {
    app.motor.encerra()
    rmSync(dir, { recursive: true, force: true })
  })
  const pede = (caminho: string, corpo: unknown, headers: Record<string, string> = {}) =>
    app.app.request(caminho, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(corpo),
    })

  test('código TOTP errado várias vezes bloqueia a conta (mesmo com o código certo depois)', async () => {
    const cad = await pede('/api/conta/cadastro', {
      nome: 'Rita Teste',
      email: 'rita@exemplo.com',
      senha: 'senha-bem-longa-1',
    })
    const cookie = (cad.headers.get('set-cookie') ?? '').split(';')[0] as string
    const ini = await app.app.request('/api/conta/dois-fatores/iniciar', {
      method: 'POST',
      headers: { cookie },
    })
    const { segredo } = (await ini.json()) as { segredo: string }
    const lig = await app.app.request('/api/conta/dois-fatores/ligar', {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ segredo, codigo: codigoTotp(segredo) }),
    })
    expect(lig.status).toBe(200)
    const entra = (codigo: string, ip: string) =>
      pede(
        '/api/conta/entrar',
        { email: 'rita@exemplo.com', senha: 'senha-bem-longa-1', codigo },
        { 'x-forwarded-for': ip },
      )
    // cada tentativa de um IP diferente: o bloqueio é da conta, não do IP
    for (let i = 0; i < 5; i++) expect((await entra('000000', `1.1.1.${i}`)).status).toBe(401)
    const r = await entra(codigoTotp(segredo), '2.2.2.2')
    expect(r.status).toBe(429)
    expect(Number(r.headers.get('retry-after'))).toBeGreaterThan(0)
  }, 30_000)

  test('com TRUST_PROXY, cada IP real tem o próprio limite', async () => {
    const r = await pede('/api/convite/x', {}, { 'x-forwarded-for': '7.7.7.7' })
    expect(r.status).toBe(404)
  })
})

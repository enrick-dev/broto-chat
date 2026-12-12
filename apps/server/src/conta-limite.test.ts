import { afterAll, beforeAll, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { criaApp } from './app'
import { criaCifra } from './cifra'

// app próprio: estourar o limite aqui não trava os outros testes de conta (#577)
const dir = mkdtempSync(join(tmpdir(), 'broto-conta-limite-'))
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', LIMITE_TENTATIVAS: '3' })
let app: ReturnType<typeof criaApp>

beforeAll(async () => {
  app = criaApp({ config: cfg, db: new Banco(), cifra: await criaCifra('y'.repeat(32)) })
})
afterAll(() => {
  app.motor.encerra()
  rmSync(dir, { recursive: true, force: true })
})

const navegador = () => {
  let cookie = ''
  return async (metodo: string, caminho: string, corpo?: unknown) => {
    const r = await app.app.request(caminho, {
      method: metodo,
      headers: { 'content-type': 'application/json', cookie },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
    })
    const sc = r.headers.get('set-cookie')
    if (sc) cookie = sc.split(';')[0] ?? ''
    return { status: r.status, retry: r.headers.get('retry-after') }
  }
}

test('trocar a senha e desligar o 2FA passam pelo limite de tentativas', async () => {
  const eu = navegador()
  const cad = await eu('POST', '/api/conta/cadastro', {
    nome: 'Rita Lopes',
    email: 'rita@ex.com',
    senha: '12345678',
  })
  expect(cad.status).toBe(201)
  for (let k = 0; k < 3; k++)
    expect(
      (await eu('POST', '/api/conta/senha', { atual: `errada${k}00`, nova: 'qualquer123' })).status,
    ).toBe(403)
  // com a conta no limite, nem a senha certa passa: sessão roubada não testa senhas sem espera
  const certa = await eu('POST', '/api/conta/senha', { atual: '12345678', nova: 'novasenha3' })
  expect(certa.status).toBe(429)
  expect(Number(certa.retry)).toBeGreaterThan(0)
  expect((await eu('POST', '/api/conta/dois-fatores/desligar', { senha: '12345678' })).status).toBe(429)
  // e o login da mesma conta também espera
  expect(
    (await navegador()('POST', '/api/conta/entrar', { email: 'rita@ex.com', senha: '12345678' })).status,
  ).toBe(429)
})

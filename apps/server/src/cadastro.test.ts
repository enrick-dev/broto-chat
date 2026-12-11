import { afterAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cadastroAberto, config } from '@broto/config'
import { Banco } from '@broto/db'
import { criaApp } from './app'
import { criaCifra } from './cifra'

const dirs: string[] = []
const apps: ReturnType<typeof criaApp>[] = []
afterAll(() => {
  for (const a of apps) a.motor.encerra()
  for (const d of dirs) rmSync(d, { recursive: true, force: true })
})

const sobe = async (env: Record<string, string>) => {
  const dir = mkdtempSync(join(tmpdir(), 'broto-cadastro-'))
  dirs.push(dir)
  const a = criaApp({
    config: config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', ...env }),
    db: new Banco(),
    cifra: await criaCifra('c'.repeat(32)),
  })
  apps.push(a)
  const pede = (caminho: string, corpo: unknown, cookie = '') =>
    a.app.request(caminho, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify(corpo),
    })
  const cadastra = (email: string, convite?: string) =>
    pede('/api/conta/cadastro', { nome: 'Pessoa Teste', email, senha: 'senha-bem-longa-1', convite })
  return { pede, cadastra }
}

describe('cadastroAberto (config)', () => {
  test('padrão: aberto em endereço local, fechado em público; a variável manda', () => {
    expect(cadastroAberto(config({ PUBLIC_URL: 'http://localhost:3000' }))).toBe(true)
    expect(cadastroAberto(config({ PUBLIC_URL: 'http://192.168.0.5:3000' }))).toBe(true)
    expect(cadastroAberto(config({ PUBLIC_URL: 'https://mac.tailnet.ts.net' }))).toBe(false)
    expect(
      cadastroAberto(config({ PUBLIC_URL: 'https://mac.tailnet.ts.net', CADASTRO_ABERTO: 'true' })),
    ).toBe(true)
    expect(cadastroAberto(config({ PUBLIC_URL: 'http://localhost:3000', CADASTRO_ABERTO: 'false' }))).toBe(
      false,
    )
  })
})

describe('cadastro fechado (endereço público)', () => {
  test('primeiro acesso entra; depois, sem convite, 403; com convite, entra', async () => {
    const s = await sobe({ PUBLIC_URL: 'https://mac.tailnet.ts.net' })
    const dona = await s.cadastra('dona@exemplo.com')
    expect(dona.status).toBe(201)
    const cookie = (dona.headers.get('set-cookie') ?? '').split(';')[0] as string
    const { workspaces } = (await dona.json()) as { workspaces: { id: string }[] }
    expect((await s.cadastra('estranho@exemplo.com')).status).toBe(403)
    const cv = await s.pede(
      `/api/w/${workspaces[0]?.id}/convites`,
      { email: 'amigo@exemplo.com', cargo: 'membro' },
      cookie,
    )
    const token = ((await cv.json()) as { link: string }).link.split('/convite/')[1]
    expect((await s.cadastra('amigo@exemplo.com', token)).status).toBe(201)
  })
})

describe('cadastro aberto (endereço local)', () => {
  test('qualquer pessoa cria conta sem convite', async () => {
    const s = await sobe({ PUBLIC_URL: 'http://localhost:3000' })
    expect((await s.cadastra('a@exemplo.com')).status).toBe(201)
    expect((await s.cadastra('b@exemplo.com')).status).toBe(201)
  })
  test('CADASTRO_ABERTO=false fecha mesmo em endereço local', async () => {
    const s = await sobe({ PUBLIC_URL: 'http://localhost:3000', CADASTRO_ABERTO: 'false' })
    expect((await s.cadastra('a@exemplo.com')).status).toBe(201)
    expect((await s.cadastra('b@exemplo.com')).status).toBe(403)
  })
})

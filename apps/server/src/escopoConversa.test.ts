import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { criaApp } from './app'
import { criaCifra } from './cifra'

const dir = mkdtempSync(join(tmpdir(), 'broto-escopo-'))
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' })
let app: ReturnType<typeof criaApp>
const cookies = { ana: '', bia: '' }
let ws = ''
let wsBia = ''
let dm = ''
let seiva = ''

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste
type Json = any
async function pede(
  quem: keyof typeof cookies,
  metodo: string,
  caminho: string,
  corpo?: unknown,
): Promise<{ status: number; dados: Json }> {
  const r = await app.app.request(caminho, {
    method: metodo,
    headers: { 'content-type': 'application/json', cookie: cookies[quem] },
    ...(corpo ? { body: JSON.stringify(corpo) } : {}),
  })
  const sc = r.headers.get('set-cookie')
  if (sc) cookies[quem] = sc.split(';')[0] ?? ''
  return { status: r.status, dados: await r.json().catch(() => null) }
}

beforeAll(async () => {
  app = criaApp({ config: cfg, db: new Banco(), cifra: await criaCifra('x'.repeat(32)) })
  const a = await pede('ana', 'POST', '/api/conta/cadastro', {
    nome: 'Ana',
    email: 'ana@ex.com',
    senha: '12345678',
  })
  ws = a.dados.workspaces[0].id
  const w = await pede('ana', 'GET', `/api/w/${ws}`)
  const d = w.dados.conversas.find((c: { tipo: string }) => c.tipo === 'direta')
  dm = d.id
  seiva = d.agenteId
  const b = await pede('bia', 'POST', '/api/conta/cadastro', {
    nome: 'Bia',
    email: 'bia@ex.com',
    senha: '12345678',
  })
  wsBia = b.dados.workspaces[0].id
})
afterAll(() => {
  app.motor.encerra()
  rmSync(dir, { recursive: true, force: true })
})

const rota = (w = ws, conv = dm) => `/api/w/${w}/conversas/${conv}/escopo`

describe('escopo visível da Conversa (#561)', () => {
  test('mostra o que o agente pode e o que não pode', async () => {
    const r = await pede('ana', 'GET', rota())
    expect(r.status).toBe(200)
    expect(r.dados).toHaveLength(1)
    expect(r.dados[0].agenteId).toBe(seiva)
    expect(r.dados[0].pode.length).toBeGreaterThan(0)
    expect(Array.isArray(r.dados[0].naoPode)).toBe(true)
    // nada de e-mail completo nos rótulos
    expect(JSON.stringify(r.dados)).not.toContain('ana@ex.com')
  })

  test('reduz só o que pode, deixa rastro e nunca amplia', async () => {
    const antes = (await pede('ana', 'GET', rota())).dados[0]
    const chave = antes.pode[0].chave
    const r = await pede('ana', 'POST', `${rota()}/reduz`, { chave })
    expect(r.status).toBe(200)
    expect(r.dados.pode.some((i: { chave: string }) => i.chave === chave)).toBe(false)
    expect(r.dados.naoPode.find((i: { chave: string }) => i.chave === chave)?.reduzido).toBe(true)
    const depois = (await pede('ana', 'GET', rota())).dados[0]
    expect(depois.pode).toHaveLength(antes.pode.length - 1)
    const rastro = JSON.stringify((await pede('ana', 'GET', `/api/w/${ws}/auditoria`)).dados)
    expect(rastro).toContain('conversa.escopo.reduzido')
    // repetir não muda nada nem deixa outro rastro
    expect((await pede('ana', 'POST', `${rota()}/reduz`, { chave })).status).toBe(200)
    const rastro2 = JSON.stringify((await pede('ana', 'GET', `/api/w/${ws}/auditoria`)).dados)
    expect(rastro2.split('conversa.escopo.reduzido').length).toBe(
      rastro.split('conversa.escopo.reduzido').length,
    )
    // chave que o agente não tem é recusada: esta rota nunca dá mais
    const fora = depois.naoPode.find((i: { reduzido?: boolean }) => !i.reduzido)
    if (fora) expect((await pede('ana', 'POST', `${rota()}/reduz`, { chave: fora.chave })).status).toBe(400)
    expect((await pede('ana', 'POST', `${rota()}/reduz`, { chave: 'grupo:inventado' })).status).toBe(400)
  })

  test('outra pessoa e outro workspace não leem nem reduzem', async () => {
    // Bia não é deste workspace
    expect((await pede('bia', 'GET', rota())).status).toBeGreaterThanOrEqual(403)
    expect((await pede('bia', 'POST', `${rota()}/reduz`, { chave: 'pasta' })).status).toBeGreaterThanOrEqual(
      403,
    )
    // nem pelo workspace dela com a conversa da Ana
    expect((await pede('bia', 'GET', rota(wsBia, dm))).status).toBe(404)
    expect((await pede('bia', 'POST', `${rota(wsBia, dm)}/reduz`, { chave: 'pasta' })).status).toBe(404)
  })

  test('agente que não está na conversa é recusado', async () => {
    expect((await pede('ana', 'GET', `${rota()}?agente=x-fora`)).status).toBe(404)
    const r = await pede('ana', 'POST', `${rota()}/reduz`, { agenteId: 'x-fora', chave: 'pasta' })
    expect(r.status).toBe(404)
  })
})

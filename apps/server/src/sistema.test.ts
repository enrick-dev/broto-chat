import { afterAll, expect, test } from 'bun:test'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { criaApp } from './app'
import { criaCifra } from './cifra'

const dir = mkdtempSync(join(tmpdir(), 'broto-sistema-'))
const TOKEN = 'a'.repeat(40)
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', APP_TOKEN: TOKEN })
const { app, motor } = criaApp({ config: cfg, db: new Banco(), cifra: await criaCifra('z'.repeat(32)) })
afterAll(() => {
  motor.encerra()
  rmSync(dir, { recursive: true, force: true })
})

const pede = (caminho: string, token?: string, corpo?: unknown) =>
  app.request(`/api/sistema/${caminho}`, {
    method: corpo ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json', ...(token ? { 'x-broto-app': token } : {}) },
    ...(corpo ? { body: JSON.stringify(corpo) } : {}),
  })

test('as rotas do app de computador só abrem com o token dele', async () => {
  expect((await pede('estado')).status).toBe(404)
  expect((await pede('estado', 'b'.repeat(40))).status).toBe(404)
  const r = await pede('estado', TOKEN)
  expect(r.status).toBe(200)
  expect(await r.json()).toEqual({ trabalhando: 0 })
})

test('a cópia do banco vai para um arquivo .db num caminho absoluto', async () => {
  const destino = join(dir, 'copia.db')
  expect((await pede('copia', TOKEN, { destino: 'relativo.db' })).status).toBe(400)
  expect((await pede('copia', TOKEN, { destino: join(dir, 'x.txt') })).status).toBe(400)
  expect((await pede('copia', TOKEN, { destino })).status).toBe(200)
  expect(existsSync(destino)).toBe(true)
  const copia = new Banco(destino)
  expect(copia.todosWorkspaces()).toEqual([])
  copia.fecha()
})

test('a saúde diz que é o broto.chat', async () => {
  expect(await (await app.request('/api/health')).json()).toMatchObject({ ok: true, app: 'broto.chat' })
})

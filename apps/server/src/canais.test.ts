import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { criaApp } from './app'
import { criaCifra } from './cifra'

const dir = mkdtempSync(join(tmpdir(), 'broto-canais-'))
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' })
let app: ReturnType<typeof criaApp>
let cookie = ''
let ws = ''

beforeAll(async () => {
  app = criaApp({ config: cfg, db: new Banco(), cifra: await criaCifra('x'.repeat(32)) })
})
afterAll(() => {
  app.motor.encerra()
  rmSync(dir, { recursive: true, force: true })
})

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste
type Json = any
const pede = async (
  metodo: string,
  caminho: string,
  corpo?: unknown,
): Promise<{ status: number; dados: Json }> => {
  const r = await app.app.request(caminho, {
    method: metodo,
    headers: { 'content-type': 'application/json', cookie },
    ...(corpo ? { body: JSON.stringify(corpo) } : {}),
  })
  const sc = r.headers.get('set-cookie')
  if (sc) cookie = sc.split(';')[0] ?? ''
  return { status: r.status, dados: await r.json().catch(() => null) }
}

describe('canais: arquivar e modo de resposta (#196)', () => {
  test('arquivar bloqueia mensagens e desarquivar volta', async () => {
    const r = await pede('POST', '/api/conta/cadastro', {
      nome: 'Ana',
      email: 'ana@ex.com',
      senha: '12345678',
    })
    ws = r.dados.workspaces[0].id
    const w = await pede('GET', `/api/w/${ws}`)
    const geral = w.dados.conversas.find((c: { nome: string }) => c.nome === 'geral')
    expect(geral.arquivada).toBe(false)
    const a = await pede('PATCH', `/api/w/${ws}/conversas/${geral.id}`, { arquivada: true })
    expect(a.status).toBe(200)
    expect(a.dados.arquivada).toBe(true)
    const m = await pede('POST', `/api/w/${ws}/conversas/${geral.id}/mensagens`, { texto: 'oi' })
    expect(m.status).toBe(409)
    await pede('PATCH', `/api/w/${ws}/conversas/${geral.id}`, { arquivada: false })
    const ok = await pede('POST', `/api/w/${ws}/conversas/${geral.id}/mensagens`, { texto: 'oi' })
    expect(ok.status).toBe(201)
    const rastro = (await pede('GET', `/api/w/${ws}/auditoria`)).dados
    const tipos = JSON.stringify(rastro)
    expect(tipos).toContain('conversa.arquivada')
    expect(tipos).toContain('conversa.desarquivada')
  })

  test('direta não arquiva; agente de fora é recusado', async () => {
    const w = await pede('GET', `/api/w/${ws}`)
    const dm = w.dados.conversas.find((c: { tipo: string }) => c.tipo === 'direta')
    expect((await pede('PATCH', `/api/w/${ws}/conversas/${dm.id}`, { arquivada: true })).status).toBe(400)
    const geral = w.dados.conversas.find((c: { nome: string }) => c.nome === 'geral')
    const r = await pede('PATCH', `/api/w/${ws}/conversas/${geral.id}`, { respostas: { 'x-fora': 'sempre' } })
    expect(r.status).toBe(400)
  })

  test("modo 'sempre' responde sem @ e 'nunca' ignora o @", async () => {
    const w = await pede('GET', `/api/w/${ws}`)
    const seiva = w.dados.agentes[0]
    const geral = w.dados.conversas.find((c: { nome: string }) => c.nome === 'geral')
    const execucoes = async () =>
      (await app.motor.ocioso(), await pede('GET', `/api/w/${ws}/execucoes`)).dados.length
    const antes = await execucoes()
    await pede('POST', `/api/w/${ws}/conversas/${geral.id}/mensagens`, { texto: 'sem chamar ninguém' })
    expect(await execucoes()).toBe(antes)
    const s = await pede('PATCH', `/api/w/${ws}/conversas/${geral.id}`, {
      respostas: { [seiva.id]: 'sempre' },
    })
    expect(s.dados.respostas[seiva.id]).toBe('sempre')
    await pede('POST', `/api/w/${ws}/conversas/${geral.id}/mensagens`, { texto: 'agora sem @' })
    expect(await execucoes()).toBe(antes + 1)
    await app.motor.ocioso()
    await pede('PATCH', `/api/w/${ws}/conversas/${geral.id}`, { respostas: { [seiva.id]: 'nunca' } })
    const meio = await execucoes()
    await pede('POST', `/api/w/${ws}/conversas/${geral.id}/mensagens`, { texto: '@Seiva oi' })
    expect(await execucoes()).toBe(meio)
  })
})

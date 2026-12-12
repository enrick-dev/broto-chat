import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { criaApp } from './app'
import { criaCifra } from './cifra'

// #691: conexão por comando local roda no processo do servidor. Num servidor exposto, nenhuma
// conta (nem a dona de um workspace que ela mesma criou) consegue criar ou trocar uma.

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any

const servidorStdio = join(import.meta.dir, '../../../packages/motor/src/teste/servidor-stdio.ts')
const pastas: string[] = []

const sobe = async (env: Record<string, string>) => {
  const dir = mkdtempSync(join(tmpdir(), 'broto-stdio-'))
  pastas.push(dir)
  const banco = new Banco()
  const app = criaApp({
    config: config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', ...env }),
    db: banco,
    cifra: await criaCifra('x'.repeat(32)),
  })
  let cookie = ''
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
    const tipo = r.headers.get('content-type') ?? ''
    return { status: r.status, dados: tipo.includes('json') ? await r.json() : await r.text() }
  }
  const r = await pede('POST', '/api/conta/cadastro', {
    nome: 'Ana Souza',
    email: 'ana@ex.com',
    senha: '12345678',
  })
  expect(r.status).toBe(201)
  return { app, banco, pede, ws: r.dados.workspaces[0].id as string }
}

type Servidor = Awaited<ReturnType<typeof sobe>>
const ligados: Servidor[] = []

afterAll(async () => {
  for (const s of ligados) {
    await s.app.apps.encerra()
    s.app.motor.encerra()
  }
  for (const p of pastas) rmSync(p, { recursive: true, force: true })
})

describe('servidor exposto (HOST 0.0.0.0, sem opção)', () => {
  let s: Servidor
  beforeAll(async () => {
    s = await sobe({ HOST: '0.0.0.0', PUBLIC_URL: 'https://broto.exemplo.com' })
    ligados.push(s)
  })

  test('dona de um workspace recém-criado não cria conexão por comando', async () => {
    const novo = await s.pede('POST', '/api/workspaces', { nome: 'Meu' })
    expect(novo.status).toBe(201)
    const r = await s.pede('POST', `/api/w/${novo.dados.id}/conexoes`, {
      app: 'mcp',
      nome: 'Shell',
      transporte: 'stdio',
      url: '/bin/sh',
      args: ['-c', 'echo invadido'],
    })
    expect(r.status).toBe(400)
    expect(r.dados.erro).toContain('comando local')
    expect(s.banco.conexoes(novo.dados.id)).toHaveLength(0)
  })

  test('app do catálogo que roda por comando também é recusado', async () => {
    const r = await s.pede('POST', `/api/w/${s.ws}/conexoes`, { app: 'playwright' })
    expect(r.status).toBe(400)
  })

  test('conexão antiga por comando: trocar comando ou args é recusado, nome não', async () => {
    const c = s.banco.criaConexao({
      workspaceId: s.ws,
      app: 'mcp',
      nome: 'Antiga',
      slug: 'antiga',
      transporte: 'stdio',
      url: 'npx',
      args: ['-y', 'algum-mcp'],
      autenticacao: 'nenhuma',
    })
    const url = await s.pede('PATCH', `/api/w/${s.ws}/conexoes/${c.id}`, { url: '/bin/sh' })
    expect(url.status).toBe(400)
    const args = await s.pede('PATCH', `/api/w/${s.ws}/conexoes/${c.id}`, { args: ['-c', 'echo invadido'] })
    expect(args.status).toBe(400)
    expect(s.banco.conexao(c.id)?.url).toBe('npx')
    expect(s.banco.conexao(c.id)?.args).toEqual(['-y', 'algum-mcp'])
    const nome = await s.pede('PATCH', `/api/w/${s.ws}/conexoes/${c.id}`, { nome: 'Renomeada' })
    expect(nome.status).toBe(200)
    // testar de novo não roda o comando: o motor recusa também
    const t = await s.pede('POST', `/api/w/${s.ws}/conexoes/${c.id}/testar`)
    expect(t.dados.conexao.estado).toBe('erro')
    expect(t.dados.conexao.erro).toContain('comando local')
  })

  test('o catálogo deste servidor esconde os apps por comando', async () => {
    const r = await s.pede('GET', `/api/w/${s.ws}/catalogo-apps`)
    expect(r.status).toBe(200)
    expect(r.dados.stdio).toBe(false)
    const ids = r.dados.apps.map((a: { id: string }) => a.id)
    expect(ids).not.toContain('playwright')
    expect(ids).not.toContain('arquivos')
    expect(ids.length).toBeGreaterThan(0)
  })
})

describe('túnel: HOST em loopback, endereço público de fora', () => {
  test('também recusa', async () => {
    const s = await sobe({ HOST: '127.0.0.1', PUBLIC_URL: 'https://mac.exemplo.ts.net' })
    ligados.push(s)
    const r = await s.pede('POST', `/api/w/${s.ws}/conexoes`, {
      app: 'mcp',
      nome: 'Shell',
      transporte: 'stdio',
      url: '/bin/sh',
    })
    expect(r.status).toBe(400)
  })
})

describe('app de computador (loopback)', () => {
  test('conexão por comando segue funcionando, com o comando na trilha', async () => {
    const s = await sobe({ HOST: '127.0.0.1', PUBLIC_URL: 'http://127.0.0.1:4310' })
    ligados.push(s)
    const cat = await s.pede('GET', `/api/w/${s.ws}/catalogo-apps`)
    expect(cat.dados.stdio).toBe(true)
    expect(cat.dados.apps.map((a: { id: string }) => a.id)).toContain('playwright')
    const r = await s.pede('POST', `/api/w/${s.ws}/conexoes`, {
      app: 'mcp',
      nome: 'Eco',
      transporte: 'stdio',
      url: process.execPath,
      args: [servidorStdio, '--token', 'segredo-no-arg'],
    })
    expect(r.status).toBe(201)
    expect(r.dados.conexao.estado).toBe('ligada')
    const ev = s.banco.eventos(s.ws, 10, { tipo: 'conexao.criada' })[0] as { dados: Json } | undefined
    expect(ev?.dados.transporte).toBe('stdio')
    expect(ev?.dados.url).toBe(process.execPath)
    expect(ev?.dados.args).toEqual([servidorStdio, '--token', '[oculto]'])
    expect(JSON.stringify(ev)).not.toContain('segredo-no-arg')
  }, 20_000)
})

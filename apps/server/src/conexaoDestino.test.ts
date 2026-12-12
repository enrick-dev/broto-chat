import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { criaApp } from './app'
import { criaCifra } from './cifra'

// #678: o token colado para um endereço não segue para outro endereço da mesma conexão.

const dir = mkdtempSync(join(tmpdir(), 'broto-conexao-'))
const cfg = config({
  DATA_DIR: dir,
  OLLAMA_URL: 'http://127.0.0.1:1',
  CONEXOES_STDIO: 'ligado',
  CONEXOES_REDE_INTERNA: '127.0.0.1',
})
const banco = new Banco()
let app: ReturnType<typeof criaApp>
let cookie = ''
let ws = ''

/** Servidor falso local: guarda o Authorization de cada pedido e responde erro. */
const falso = () => {
  const vistos: string[] = []
  const s = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch: (r) => {
      vistos.push(r.headers.get('authorization') ?? '')
      return new Response('não', { status: 500 })
    },
  })
  return { url: `http://127.0.0.1:${s.port}/mcp`, vistos, para: () => s.stop(true) }
}
const a = falso()
const b = falso()

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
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
  const tipo = r.headers.get('content-type') ?? ''
  return { status: r.status, dados: tipo.includes('json') ? await r.json() : await r.text() }
}

beforeAll(async () => {
  app = criaApp({ config: cfg, db: banco, cifra: await criaCifra('x'.repeat(32)) })
  const r = await pede('POST', '/api/conta/cadastro', {
    nome: 'Ana Souza',
    email: 'ana@ex.com',
    senha: '12345678',
  })
  ws = r.dados.workspaces[0].id
})
afterAll(async () => {
  await app.apps.encerra()
  app.motor.encerra()
  a.para()
  b.para()
  rmSync(dir, { recursive: true, force: true })
})

const criaComToken = async () => {
  const r = await pede('POST', `/api/w/${ws}/conexoes`, {
    app: 'mcp',
    nome: 'Falso',
    url: a.url,
    autenticacao: 'token',
    token: 'segredo-do-dono',
  })
  expect(r.status).toBe(201)
  return r.dados.conexao.id as string
}

describe('trocar o endereço de uma conexão (#678)', () => {
  test('outra origem sem token novo: o token antigo some e não chega ao destino novo', async () => {
    const id = await criaComToken()
    expect(a.vistos.some((h) => h.includes('segredo-do-dono'))).toBe(true)
    expect(banco.segredo(ws, `conexao:${id}:token`)).not.toBeNull()

    const r = await pede('PATCH', `/api/w/${ws}/conexoes/${id}`, { url: b.url })
    expect(r.status).toBe(200)
    expect(r.dados.estado).toBe('precisa-entrar')
    expect(b.vistos.some((h) => h.includes('segredo-do-dono'))).toBe(false)
    expect(banco.segredo(ws, `conexao:${id}:token`)).toBeNull()

    // testar depois também não manda nada antigo
    await pede('POST', `/api/w/${ws}/conexoes/${id}/testar`)
    expect(b.vistos.some((h) => h.includes('segredo-do-dono'))).toBe(false)

    const m = banco.mudancas(ws, { alvoId: id, alvoTipo: 'conexao' })[0]
    expect(m?.antes).toEqual({ url: a.url })
    expect(m?.depois).toEqual({ url: b.url, credenciais: 'apagadas' })
  }, 20_000)

  test('outra origem com token novo: vai o token novo', async () => {
    const id = await criaComToken()
    b.vistos.length = 0
    const r = await pede('PATCH', `/api/w/${ws}/conexoes/${id}`, { url: b.url, token: 'token-novo' })
    expect(r.status).toBe(200)
    expect(b.vistos.some((h) => h.includes('token-novo'))).toBe(true)
    expect(b.vistos.some((h) => h.includes('segredo-do-dono'))).toBe(false)
  }, 20_000)

  test('mesma origem, outro caminho: o token fica', async () => {
    const id = await criaComToken()
    await pede('PATCH', `/api/w/${ws}/conexoes/${id}`, { url: `${a.url}/v2` })
    expect(banco.segredo(ws, `conexao:${id}:token`)).not.toBeNull()
  }, 20_000)

  test('http:// fora de localhost é recusado, como no cadastro', async () => {
    const id = await criaComToken()
    const r = await pede('PATCH', `/api/w/${ws}/conexoes/${id}`, { url: 'http://exemplo.com/mcp' })
    expect(r.status).toBe(400)
    expect(banco.segredo(ws, `conexao:${id}:token`)).not.toBeNull()
    expect(banco.conexao(id)?.url).toBe(a.url)
  }, 20_000)

  test('a auditoria não guarda segredo do endereço', async () => {
    const id = await criaComToken()
    const url = 'https://ana:senha-da-url@127.0.0.1:1/mcp?api_key=chave-da-url&modo=x'
    const r = await pede('PATCH', `/api/w/${ws}/conexoes/${id}`, { url })
    expect(r.status).toBe(200)
    expect(banco.conexao(id)?.url).toBe(url)
    const m = banco.mudancas(ws, { alvoId: id, alvoTipo: 'conexao' })[0]
    const texto = JSON.stringify(m)
    expect(texto).not.toContain('senha-da-url')
    expect(texto).not.toContain('chave-da-url')
    expect(m?.depois.url).toBe('https://127.0.0.1:1/mcp?api_key=[oculto]&modo=[oculto]')
  }, 20_000)
})

describe('conexão de comando local (stdio)', () => {
  const criaStdio = async () => {
    const r = await pede('POST', `/api/w/${ws}/conexoes`, {
      app: 'mcp',
      nome: 'Local',
      transporte: 'stdio',
      url: '/caminho/que/nao/existe/broto-mcp',
      args: ['--porta', '1'],
      autenticacao: 'token',
      token: 'segredo-local',
    })
    expect(r.status).toBe(201)
    return r.dados.conexao.id as string
  }

  test('outros args: o token some e a conexão pede para entrar', async () => {
    const id = await criaStdio()
    const args = [
      '--token',
      'tok-no-arg',
      '--api-key=chave-no-arg',
      'GITHUB_TOKEN=ghtok-no-arg',
      '--porta',
      '2',
    ]
    const r = await pede('PATCH', `/api/w/${ws}/conexoes/${id}`, { args })
    expect(r.status).toBe(200)
    expect(r.dados.estado).toBe('precisa-entrar')
    expect(banco.segredo(ws, `conexao:${id}:token`)).toBeNull()
    expect(banco.conexao(id)?.args).toEqual(args)

    const m = banco.mudancas(ws, { alvoId: id, alvoTipo: 'conexao' })[0]
    const texto = JSON.stringify(m)
    for (const s of ['tok-no-arg', 'chave-no-arg', 'ghtok-no-arg']) expect(texto).not.toContain(s)
    expect(m?.depois.args).toEqual([
      '--token',
      '[oculto]',
      '--api-key=[oculto]',
      'GITHUB_TOKEN=[oculto]',
      '--porta',
      '2',
    ])
    expect(m?.depois.credenciais).toBe('apagadas')
  }, 20_000)

  test('mesmo comando e mesmos args: o token fica', async () => {
    const id = await criaStdio()
    await pede('PATCH', `/api/w/${ws}/conexoes/${id}`, { args: ['--porta', '1'], nome: 'Local 2' })
    expect(banco.segredo(ws, `conexao:${id}:token`)).not.toBeNull()
  }, 20_000)
})

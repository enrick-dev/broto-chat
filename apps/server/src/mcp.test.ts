import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { demo, Motor, type Provedor } from '@broto/motor'
import { criaApp } from './app'
import { criaCifra } from './cifra'

const dir = mkdtempSync(join(tmpdir(), 'broto-mcp-'))
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' })
const banco = new Banco()
let app: ReturnType<typeof criaApp>
// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any
const vistoPelaPonte: string[] = []
/** O que a ponte respondeu ao tentar chamar arquivos e comandos, e o token que ela usou. */
const recusas: Record<string, string> = {}
let tokenDaPonte = ''

/** Um "Claude Code" de mentira: usa as ferramentas do broto pela ponte MCP, como o de verdade. */
const claudeFalso: Provedor = {
  async responde(p) {
    const chama = async (method: string, params: Record<string, unknown>) => {
      const r = await app.app.request(new URL(p.ponte?.url ?? '').pathname, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${p.ponte?.token}` },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      })
      return ((await r.json()) as Json).result
    }
    const lista = await chama('tools/list', {})
    vistoPelaPonte.push(...lista.tools.map((t: { name: string }) => t.name))
    const r = await chama('tools/call', { name: 'ver_time', arguments: {} })
    vistoPelaPonte.push(r.content[0].text)
    tokenDaPonte = p.ponte?.token ?? ''
    for (const nome of ['rodar_comando', 'ler_arquivo', 'escrever_arquivo', 'listar_arquivos']) {
      const x = await chama('tools/call', { name: nome, arguments: {} })
      recusas[nome] = JSON.stringify(x ?? 'erro')
    }
    return { texto: 'vi o time', chamadas: [], uso: { entrada: 1, saida: 1 } }
  },
}

beforeAll(async () => {
  const motor = new Motor({
    db: banco,
    dataDir: dir,
    avisa: () => {},
    chave: () => undefined,
    ollamaUrl: cfg.OLLAMA_URL,
    claudeBin: 'claude',
    provedorDe: (a) => (a.provedor === 'claude-code' ? claudeFalso : demo()),
    juntaMs: 0,
    enderecoPonte: () => 'http://localhost:3000',
  })
  app = criaApp({ config: cfg, db: banco, cifra: await criaCifra('z'.repeat(32)), motor })
})
afterAll(() => {
  app.motor.encerra()
  rmSync(dir, { recursive: true, force: true })
})

let cookie = ''
const pede = async (metodo: string, caminho: string, corpo?: unknown) => {
  const r = await app.app.request(caminho, {
    method: metodo,
    headers: { 'content-type': 'application/json', cookie },
    ...(corpo ? { body: JSON.stringify(corpo) } : {}),
  })
  const sc = r.headers.get('set-cookie')
  if (sc) cookie = sc.split(';')[0] ?? ''
  return { status: r.status, dados: (await r.json().catch(() => null)) as Json }
}
const mcp = async (caminho: string, method: string, params: Record<string, unknown> = {}) => {
  const r = await app.app.request(caminho, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 7, method, params }),
  })
  return { status: r.status, dados: (await r.json()) as Json }
}

describe('MCP', () => {
  let token = ''
  let ws = ''
  test('o conector da pessoa: entra com o token, vê o time e conversa com um agente', async () => {
    ws = (await pede('POST', '/api/conta/cadastro', { nome: 'Rita', email: 'rita@m.com', senha: '12345678' }))
      .dados.workspaces[0].id
    token = (await pede('POST', '/api/conta/tokens', { nome: 'Claude' })).dados.token
    expect((await mcp('/api/mcp/pessoa/brt_falso', 'initialize')).status).toBe(401)
    const ini = await mcp(`/api/mcp/pessoa/${token}`, 'initialize', { protocolVersion: '2025-06-18' })
    expect(ini.dados.result.serverInfo.name).toBe('broto.chat')
    const nomes = (await mcp(`/api/mcp/pessoa/${token}`, 'tools/list')).dados.result.tools.map(
      (t: { name: string }) => t.name,
    )
    expect(nomes).toContain('conversar')
    const time = await mcp(`/api/mcp/pessoa/${token}`, 'tools/call', { name: 'ver_time', arguments: {} })
    expect(time.dados.result.content[0].text).toContain('Seiva')
    const conversa = await mcp(`/api/mcp/pessoa/${token}`, 'tools/call', {
      name: 'conversar',
      arguments: { agente: 'Seiva', mensagem: 'oi', esperar_segundos: 20 },
    })
    expect(conversa.dados.result.isError).toBe(false)
    expect(conversa.dados.result.content[0].text).toContain('Seiva:')
  }, 30_000)

  test('a ponte: o Claude Code de um agente usa as ferramentas do broto, sem as de arquivo', async () => {
    const seiva = (await pede('GET', `/api/w/${ws}`)).dados.agentes[0]
    await pede('PATCH', `/api/w/${ws}/agentes/${seiva.id}`, { provedor: 'claude-code', modelo: 'padrão' })
    await mcp(`/api/mcp/pessoa/${token}`, 'tools/call', {
      name: 'conversar',
      arguments: { agente: 'Seiva', mensagem: 'como está o time?', esperar_segundos: 20 },
    })
    expect(vistoPelaPonte).toContain('ver_time')
    expect(vistoPelaPonte).toContain('criar_agente')
    for (const nome of ['ler_arquivo', 'escrever_arquivo', 'listar_arquivos', 'rodar_comando'])
      expect(vistoPelaPonte).not.toContain(nome)
    // chamar direto também é negado: a ponte não responde como se a ferramenta existisse
    for (const nome of ['rodar_comando', 'ler_arquivo', 'escrever_arquivo', 'listar_arquivos'])
      expect(recusas[nome]).toBe('"erro"')
    // token inventado ou de outro formato nunca abre a ponte
    for (const t of ['x', 'brt_falso', tokenDaPonte.slice(0, -1)]) {
      const r = await app.app.request('/api/mcp/ponte', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${t}` },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
      })
      expect(r.status).toBe(401)
    }
    expect(vistoPelaPonte.some((t) => t.includes('Agentes'))).toBe(true)
    // acabou a execução: o token da ponte não vale mais
    const depois = await mcp('/api/mcp/ponte', 'tools/list')
    expect(depois.status).toBe(401)
    // e o token que a execução usou também não vale mais
    expect(tokenDaPonte.length).toBeGreaterThan(20)
    const velho = await app.app.request('/api/mcp/ponte', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenDaPonte}` },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'ver_time', arguments: {} },
      }),
    })
    expect(velho.status).toBe(401)
  }, 30_000)
})

test('quem procura OAuth recebe 404 em JSON (o conector é sem OAuth)', async () => {
  const r = await app.app.request('/.well-known/oauth-protected-resource')
  expect(r.status).toBe(404)
})

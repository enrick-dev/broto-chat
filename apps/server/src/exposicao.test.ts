/**
 * O que a internet enxerga quando o servidor é aberto pelo tailscale funnel (issue #29).
 * Sem rede e sem banco externo. Os `test.todo` são as lacunas achadas na revisão: viram teste de
 * verdade quando a correção entrar (ver as issues ligadas à #29).
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { criaApp } from './app'
import { criaCifra } from './cifra'

const dir = mkdtempSync(join(tmpdir(), 'broto-exposicao-'))
const APP_TOKEN = 'a'.repeat(40)
const cfg = config({
  DATA_DIR: dir,
  OLLAMA_URL: 'http://127.0.0.1:1',
  APP_TOKEN,
  PUBLIC_URL: 'https://mac.tailnet.ts.net',
})
let app: ReturnType<typeof criaApp>

beforeAll(async () => {
  app = criaApp({ config: cfg, db: new Banco(), cifra: await criaCifra('z'.repeat(32)) })
})
afterAll(() => {
  app.motor.encerra()
  rmSync(dir, { recursive: true, force: true })
})

const pede = (metodo: string, caminho: string, headers: Record<string, string> = {}, corpo?: unknown) =>
  app.app.request(caminho, {
    method: metodo,
    headers: { 'content-type': 'application/json', ...headers },
    ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
  })

describe('sem credencial, nada de dentro do workspace', () => {
  for (const [metodo, caminho] of [
    ['GET', '/api/w/qualquer/agentes'],
    ['GET', '/api/w/qualquer/eventos'],
    ['POST', '/api/w/qualquer/conversas'],
    ['GET', '/api/conta/sessoes'],
    ['POST', '/api/conta/tokens'],
  ] as const)
    test(`${metodo} ${caminho} → 401`, async () => {
      expect((await pede(metodo, caminho)).status).toBe(401)
    })

  test('token pessoal inventado não abre nada', async () => {
    const r = await pede('GET', '/api/w/qualquer/agentes', { authorization: 'Bearer brt_naoexiste' })
    expect(r.status).toBe(401)
  })

  test('cookie inventado não abre nada', async () => {
    const r = await pede('GET', '/api/w/qualquer/agentes', { cookie: 'broto_sessao=inventado' })
    expect(r.status).toBe(401)
  })
})

describe('rotas do app de computador (APP_TOKEN)', () => {
  test('sem o cabeçalho: 404, como se não existissem', async () => {
    expect((await pede('GET', '/api/sistema/estado')).status).toBe(404)
    expect((await pede('POST', '/api/sistema/copia', {}, { destino: '/tmp/x.db' })).status).toBe(404)
  })

  test('com token errado (mesmo tamanho ou não): 404', async () => {
    for (const t of ['b'.repeat(40), 'curto', '']) {
      const r = await pede('GET', '/api/sistema/estado', { 'x-broto-app': t })
      expect(r.status).toBe(404)
    }
  })

  test('com o token certo: abre', async () => {
    expect((await pede('GET', '/api/sistema/estado', { 'x-broto-app': APP_TOKEN })).status).toBe(200)
  })

  test('a cópia recusa destino relativo ou que não seja .db', async () => {
    const h = { 'x-broto-app': APP_TOKEN }
    expect((await pede('POST', '/api/sistema/copia', h, { destino: 'x.db' })).status).toBe(400)
    expect((await pede('POST', '/api/sistema/copia', h, { destino: '/etc/passwd' })).status).toBe(400)
  })
})

describe('segredos no endereço e nos cabeçalhos', () => {
  test('gatilho com token desconhecido: 404', async () => {
    expect((await pede('POST', '/api/gatilho/inventado', {}, { a: 1 })).status).toBe(404)
  })

  test('conector da pessoa com token inventado não lista ferramentas', async () => {
    const corpo = { jsonrpc: '2.0', id: 1, method: 'tools/list' }
    const a = await pede('POST', '/api/mcp/pessoa/brt_inventado', {}, corpo)
    const b = await pede('POST', '/api/mcp/pessoa', { authorization: 'Bearer brt_inventado' }, corpo)
    for (const r of [a, b]) expect(await r.text()).not.toContain('"tools"')
  })

  test('a ponte recusa token que não é de uma execução', async () => {
    const r = await pede(
      'POST',
      '/api/mcp/ponte',
      { authorization: 'Bearer qualquer' },
      { jsonrpc: '2.0', id: 1, method: 'tools/list' },
    )
    expect(await r.text()).not.toContain('"tools"')
  })

  test('SCIM sem token ou com token errado: 401', async () => {
    expect((await pede('GET', '/scim/v2/inventado/Users')).status).toBe(401)
    const r = await pede('GET', '/scim/v2/inventado/Users', { authorization: 'Bearer x' })
    expect(r.status).toBe(401)
  })

  test('/.well-known/* é 404 em JSON (sem OAuth)', async () => {
    const r = await pede('GET', '/.well-known/oauth-authorization-server')
    expect(r.status).toBe(404)
    expect(r.headers.get('content-type')).toContain('json')
  })

  test('o cookie de sessão sai Secure, HttpOnly e SameSite quando o endereço é https', async () => {
    const r = await pede(
      'POST',
      '/api/conta/cadastro',
      {},
      {
        nome: 'Ana Teste',
        email: 'ana@exemplo.com',
        senha: 'senha-bem-longa-1',
      },
    )
    expect(r.status).toBe(201)
    const sc = r.headers.get('set-cookie') ?? ''
    expect(sc).toContain('HttpOnly')
    expect(sc).toContain('Secure')
    expect(sc).toContain('SameSite=Lax')
  })

  test('login errado não diz se o e-mail existe', async () => {
    const a = await pede('POST', '/api/conta/entrar', {}, { email: 'ana@exemplo.com', senha: 'errada' })
    const b = await pede('POST', '/api/conta/entrar', {}, { email: 'ninguem@exemplo.com', senha: 'errada' })
    expect(a.status).toBe(401)
    expect(await a.json()).toEqual(await b.json())
  })
})

describe('limite de tentativas (#36)', () => {
  test('muitas senhas erradas seguidas → 429 com Retry-After', async () => {
    let r = await pede('POST', '/api/conta/entrar', {}, { email: 'alvo@exemplo.com', senha: 'errada' })
    for (let i = 0; i < 12 && r.status === 401; i++)
      r = await pede('POST', '/api/conta/entrar', {}, { email: 'alvo@exemplo.com', senha: 'errada' })
    expect(r.status).toBe(429)
    expect(Number(r.headers.get('retry-after'))).toBeGreaterThan(0)
  })

  test('X-Forwarded-For forjado não escapa do limite sem TRUST_PROXY', async () => {
    const r = await pede(
      'POST',
      '/api/conta/entrar',
      { 'x-forwarded-for': '9.9.9.9' },
      { email: 'outro@exemplo.com', senha: 'errada' },
    )
    expect(r.status).toBe(429)
  })

  test('tokens inventados em SCIM, gatilho e convite esgotam o limite por IP', async () => {
    const caminhos = ['/scim/v2/x/Users', '/api/gatilho/x', '/api/convite/x']
    let ultimo = 0
    for (let i = 0; i < 40; i++)
      ultimo = (await pede(i % 2 ? 'GET' : 'POST', caminhos[i % 3] as string, {}, undefined)).status
    expect(ultimo).toBe(429)
  })
})

describe('cabeçalhos, corpo e Origin (#38)', () => {
  test('respostas levam nosniff, frame-ancestors, X-Frame-Options e HSTS (https)', async () => {
    const r = await pede('GET', '/api/health')
    expect(r.headers.get('x-content-type-options')).toBe('nosniff')
    expect(r.headers.get('x-frame-options')).toBe('DENY')
    expect(r.headers.get('content-security-policy')).toContain("frame-ancestors 'none'")
    expect(r.headers.get('strict-transport-security')).toContain('max-age=')
  })

  test('corpo maior que 10 MB é recusado com 413', async () => {
    const r = await app.app.request('/api/conta/entrar', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'content-length': String(11 * 1024 * 1024) },
      body: 'x'.repeat(11 * 1024 * 1024),
    })
    expect(r.status).toBe(413)
  })
})

describe('faixa "servidor sem HTTPS" (#460)', () => {
  const abre = async (publicUrl: string) => {
    const d = mkdtempSync(join(tmpdir(), 'broto-semhttps-'))
    const a = criaApp({
      config: config({ DATA_DIR: d, OLLAMA_URL: 'http://127.0.0.1:1', APP_TOKEN, PUBLIC_URL: publicUrl }),
      db: new Banco(),
      cifra: await criaCifra('z'.repeat(32)),
    })
    const r = await a.app.request('/api/conta/cadastro', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ nome: 'Ana Teste', email: 'ana@exemplo.com', senha: 'senha-bem-longa-1' }),
    })
    const cookie = (r.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
    const conta = async () =>
      (await (await a.app.request('/api/conta', { headers: { cookie } })).json()) as { semHttps?: boolean }
    return {
      conta,
      fecha: () => {
        a.motor.encerra()
        rmSync(d, { recursive: true, force: true })
      },
    }
  }

  test('http com endereço não local: o dono recebe semHttps', async () => {
    const x = await abre('http://broto.exemplo.com')
    expect((await x.conta()).semHttps).toBe(true)
    x.fecha()
  }, 30_000)

  test('localhost e https: nada de faixa', async () => {
    for (const u of ['http://localhost:7777', 'http://127.0.0.1:7777', 'https://broto.exemplo.com']) {
      const x = await abre(u)
      expect((await x.conta()).semHttps).toBeUndefined()
      x.fecha()
    }
  }, 60_000)

  test('quem não é dono não recebe', async () => {
    const d = mkdtempSync(join(tmpdir(), 'broto-semhttps-membro-'))
    const a = criaApp({
      config: config({
        DATA_DIR: d,
        OLLAMA_URL: 'http://127.0.0.1:1',
        APP_TOKEN,
        PUBLIC_URL: 'http://broto.exemplo.com',
      }),
      db: new Banco(),
      cifra: await criaCifra('z'.repeat(32)),
    })
    const post = (url: string, corpo: unknown, cookie = '') =>
      a.app.request(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify(corpo),
      })
    const biscoito = (r: Response) => (r.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
    const conta = async (cookie: string) =>
      (await (await a.app.request('/api/conta', { headers: { cookie } })).json()) as {
        semHttps?: boolean
        workspaces: { id: string; cargo: string }[]
      }
    try {
      const dona = await post('/api/conta/cadastro', {
        nome: 'Ana Teste',
        email: 'ana@exemplo.com',
        senha: 'senha-bem-longa-1',
      })
      const cDona = biscoito(dona)
      const ws = (await conta(cDona)).workspaces[0]?.id
      const cv = await post(`/api/w/${ws}/convites`, { email: 'beto@exemplo.com', cargo: 'membro' }, cDona)
      const token = ((await cv.json()) as { link: string }).link.split('/convite/')[1]
      const beto = await post('/api/conta/cadastro', {
        nome: 'Beto Teste',
        email: 'beto@exemplo.com',
        senha: 'senha-bem-longa-2',
        convite: token,
      })
      expect(beto.status).toBe(201)
      const doBeto = await conta(biscoito(beto))
      expect(doBeto.workspaces.some((w) => w.cargo === 'dono')).toBe(false)
      expect(doBeto.semHttps).toBeUndefined()
      expect((await conta(cDona)).semHttps).toBe(true)
    } finally {
      a.motor.encerra()
      rmSync(d, { recursive: true, force: true })
    }
  }, 30_000)
})

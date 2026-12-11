import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { criaApp } from './app'
import { criaCifra } from './cifra'

const dir = mkdtempSync(join(tmpdir(), 'broto-sso-'))
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' })
let app: ReturnType<typeof criaApp>
const banco = new Banco()

beforeAll(async () => {
  app = criaApp({ config: cfg, db: banco, cifra: await criaCifra('z'.repeat(32)) })
})
afterAll(() => {
  app.motor.encerra()
  rmSync(dir, { recursive: true, force: true })
})

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any

const navegador = () => {
  let cookie = ''
  return async (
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
}

const eu = navegador()
let ws = ''

// ---- um provedor OIDC de mentira, com chave RSA de verdade
const par = (await crypto.subtle.generateKey(
  {
    name: 'RSASSA-PKCS1-v1_5',
    modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]),
    hash: 'SHA-256',
  },
  true,
  ['sign', 'verify'],
)) as CryptoKeyPair
const jwk = { ...(await crypto.subtle.exportKey('jwk', par.publicKey)), kid: 'k1', use: 'sig', alg: 'RS256' }
const b64 = (x: unknown) => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url')
const assina = async (claims: Record<string, unknown>) => {
  const corpo = `${b64({ alg: 'RS256', kid: 'k1', typ: 'JWT' })}.${b64(claims)}`
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', par.privateKey, new TextEncoder().encode(corpo))
  return `${corpo}.${Buffer.from(sig).toString('base64url')}`
}
let proximo: Record<string, unknown> = {}
let desafio = ''
let porta = 0
const idp: ReturnType<typeof Bun.serve> = Bun.serve({
  port: 0,
  async fetch(r): Promise<Response> {
    const u = new URL(r.url)
    const base = `http://127.0.0.1:${porta}`
    if (u.pathname === '/.well-known/openid-configuration')
      return Response.json({
        issuer: base,
        authorization_endpoint: `${base}/auth`,
        token_endpoint: `${base}/token`,
        jwks_uri: `${base}/jwks`,
      })
    if (u.pathname === '/jwks') return Response.json({ keys: [jwk] })
    if (u.pathname === '/token') {
      const f = new URLSearchParams(await r.text())
      const conta = Buffer.from(
        await crypto.subtle.digest('SHA-256', new TextEncoder().encode(f.get('code_verifier') ?? '')),
      ).toString('base64url')
      if (conta !== desafio || f.get('client_secret') !== 'segredo-do-cliente')
        return Response.json({ error: 'invalid_grant' }, { status: 400 })
      const agora = Math.floor(Date.now() / 1000)
      return Response.json({
        id_token: await assina({ iss: base, aud: 'broto', iat: agora, exp: agora + 300, ...proximo }),
      })
    }
    return new Response('?', { status: 404 })
  },
})
porta = idp.port ?? 0
afterAll(() => idp.stop(true))

describe('SSO (OIDC)', () => {
  let setor = ''
  test('entra pelo provedor, vira membro, grupos viram setor e senha deixa de valer', async () => {
    const r = await eu('POST', '/api/conta/cadastro', {
      nome: 'Rita',
      email: 'rita@acme.com',
      senha: '12345678',
    })
    ws = r.dados.workspaces[0].id
    setor = (await eu('POST', `/api/w/${ws}/setores`, { nome: 'Vendas' })).dados.id
    const emissor = `http://127.0.0.1:${idp.port}`
    expect((await eu('POST', `/api/w/${ws}/sso/testar`, { emissor })).dados.ok).toBe(true)
    expect(
      (await eu('PUT', `/api/w/${ws}/sso/segredo`, { valor: 'segredo-do-cliente' })).dados.segredoGuardado,
    ).toBe(true)
    const aj = await eu('PATCH', `/api/w/${ws}`, {
      ajustes: {
        sso: {
          ativo: true,
          emissor,
          clienteId: 'broto',
          dominios: ['acme.com'],
          exigir: true,
          provisionar: true,
          cargoPadrao: 'membro',
          grupos: [{ grupo: 'vendas', cargoTimeId: null, setorId: setor }],
        },
        visibilidade: 'setores',
      },
    })
    expect(aj.status).toBe(200)
    const desc = await eu('GET', '/api/sso/descobrir?email=ze@acme.com')
    expect(desc.dados[0].id).toBe(ws)

    const ze = navegador()
    const ini = await app.app.request(`/api/sso/${ws}/inicio`)
    expect(ini.status).toBe(302)
    const ida = new URL(ini.headers.get('location') ?? '')
    expect(ida.pathname).toBe('/auth')
    desafio = ida.searchParams.get('code_challenge') ?? ''
    proximo = {
      sub: 'u-ze',
      email: 'ze@acme.com',
      email_verified: true,
      name: 'Zé Souza',
      nonce: ida.searchParams.get('nonce'),
      groups: ['vendas'],
    }
    const v = await app.app.request(`/api/sso/${ws}/volta?code=abc&state=${ida.searchParams.get('state')}`)
    expect(v.headers.get('location')).toContain(`/w/${ws}`)
    const cookie = (v.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
    const painel = await app.app.request(`/api/w/${ws}`, { headers: { cookie } })
    expect(painel.status).toBe(200)
    const pd = (await painel.json()) as Json
    expect(pd.cargo).toBe('membro')
    expect(pd.escopo).toBe('setores')
    expect(pd.setores.map((s: Json) => s.id)).toEqual([setor])
    expect(pd.workspace.ajustes.sso.clienteId).toBe('')
    // o mesmo state não serve duas vezes
    const de_novo = await app.app.request(
      `/api/sso/${ws}/volta?code=abc&state=${ida.searchParams.get('state')}`,
    )
    expect(de_novo.headers.get('location')).toContain('/entrar?erro=')
    const senha = await ze('POST', '/api/conta/entrar', { email: 'ze@acme.com', senha: 'qualquer' })
    expect(senha.status).toBe(403)
  })

  test('email_verified ausente, falso ou estranho não entra', async () => {
    for (const ev of [undefined, false, 'false', 'sim', 1]) {
      const ini = await app.app.request(`/api/sso/${ws}/inicio`)
      const ida = new URL(ini.headers.get('location') ?? '')
      desafio = ida.searchParams.get('code_challenge') ?? ''
      proximo = {
        sub: 'u-nv',
        email: 'nv@acme.com',
        email_verified: ev,
        nonce: ida.searchParams.get('nonce'),
      }
      const v = await app.app.request(`/api/sso/${ws}/volta?code=abc&state=${ida.searchParams.get('state')}`)
      expect(v.headers.get('location')).toContain('/entrar?erro=')
      expect(decodeURIComponent(v.headers.get('location') ?? '')).toContain('e-mail não verificado')
    }
  })

  test("email_verified 'true' (texto) é aceito, como o Cognito manda", async () => {
    const ini = await app.app.request(`/api/sso/${ws}/inicio`)
    const ida = new URL(ini.headers.get('location') ?? '')
    desafio = ida.searchParams.get('code_challenge') ?? ''
    proximo = {
      sub: 'u-txt',
      email: 'txt@acme.com',
      email_verified: 'true',
      nonce: ida.searchParams.get('nonce'),
    }
    const v = await app.app.request(`/api/sso/${ws}/volta?code=abc&state=${ida.searchParams.get('state')}`)
    expect(v.headers.get('location')).toContain(`/w/${ws}`)
  })

  test('nonce trocado ou domínio de fora não entram', async () => {
    const ini = await app.app.request(`/api/sso/${ws}/inicio`)
    const ida = new URL(ini.headers.get('location') ?? '')
    desafio = ida.searchParams.get('code_challenge') ?? ''
    proximo = { sub: 'u-x', email: 'x@acme.com', nonce: 'outro' }
    const v = await app.app.request(`/api/sso/${ws}/volta?code=abc&state=${ida.searchParams.get('state')}`)
    expect(decodeURIComponent(v.headers.get('location') ?? '')).toContain('nonce')

    const ini2 = await app.app.request(`/api/sso/${ws}/inicio`)
    const ida2 = new URL(ini2.headers.get('location') ?? '')
    desafio = ida2.searchParams.get('code_challenge') ?? ''
    proximo = { sub: 'u-y', email: 'y@fora.com', email_verified: true, nonce: ida2.searchParams.get('nonce') }
    const v2 = await app.app.request(`/api/sso/${ws}/volta?code=abc&state=${ida2.searchParams.get('state')}`)
    expect(decodeURIComponent(v2.headers.get('location') ?? '')).toContain('não é de um domínio')
  })
})

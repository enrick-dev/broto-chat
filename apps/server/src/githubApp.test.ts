/**
 * GitHub App do servidor (#435, ADR 0037): manifest, callback, instalação, token de instalação,
 * webhook assinado, co-author e segredo fora de log e resposta. GitHub mockado, sem rede.
 */
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { createHmac, createPublicKey, createVerify, generateKeyPairSync } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { criaApp } from './app'
import { criaCifra } from './cifra'
import {
  assinaturaValida,
  COAUTOR_GITHUB,
  jwtDoApp,
  mensagemDeCommit,
  SEGREDO_GITHUB_APP,
  urlPublicaValida,
} from './githubApp'

setDefaultTimeout(30_000)

const dir = mkdtempSync(join(tmpdir(), 'broto-github-app-'))
const PUBLICA = 'https://broto.exemplo.com.br'
const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
})
const SEGREDO_WEBHOOK = 'whsec-de-teste-1234567890'
const CLIENT_SECRET = 'client-secret-de-teste'

const chamadas: { url: string; metodo: string; auth: string | null }[] = []
let instalacaoDoApp = 555
let tokensEmitidos = 0
const falsoGithub = (async (url: string | URL | Request, init?: RequestInit) => {
  const u = String(url)
  const metodo = init?.method ?? 'GET'
  const auth = new Headers(init?.headers).get('authorization')
  chamadas.push({ url: u, metodo, auth })
  const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status })
  if (u.includes('/app-manifests/codigo-bom/conversions'))
    return json(
      {
        id: 42,
        slug: 'broto-teste',
        client_id: 'Iv1.x',
        client_secret: CLIENT_SECRET,
        pem: privateKey,
        webhook_secret: SEGREDO_WEBHOOK,
      },
      201,
    )
  if (u.includes('/app-manifests/')) return json({ message: 'Not Found' }, 404)
  if (u.endsWith('/app/installations/777') && metodo === 'GET')
    return json({ app_id: 999, account: { login: 'intruso' } })
  if (u.endsWith('/app/installations/555') && metodo === 'GET')
    return json({ app_id: instalacaoDoApp, account: { login: 'minha-org' } })
  if (u.endsWith('/app/installations/555') && metodo === 'DELETE') return new Response(null, { status: 204 })
  if (u.endsWith('/app/installations/555/access_tokens')) {
    tokensEmitidos++
    return json(
      { token: `ghs_token_${tokensEmitidos}`, expires_at: new Date(Date.now() + 3_600_000).toISOString() },
      201,
    )
  }
  if (u.includes('/installation/repositories'))
    return json({ repositories: [{ full_name: 'minha-org/repo' }] })
  return json({}, 404)
}) as typeof fetch

let app: ReturnType<typeof criaApp>
const banco = new Banco()
const logs: string[] = []

beforeAll(async () => {
  const cfg = config({
    DATA_DIR: dir,
    OLLAMA_URL: 'http://127.0.0.1:1',
    PUBLIC_URL: PUBLICA,
    CADASTRO_ABERTO: 'true',
    LIMITE_TENTATIVAS: '1000',
  })
  app = criaApp({
    config: cfg,
    db: banco,
    cifra: await criaCifra('s'.repeat(32)),
    buscaGithub: falsoGithub,
    log: {
      debug: () => {},
      info: (m, d) => void logs.push(m + JSON.stringify(d ?? {})),
      warn: (m, d) => void logs.push(m + JSON.stringify(d ?? {})),
      error: (m, d) => void logs.push(m + JSON.stringify(d ?? {})),
    },
  })
})
afterAll(() => {
  app.motor.encerra()
  rmSync(dir, { recursive: true, force: true })
})

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any
const pessoa = (host = PUBLICA) => {
  let cookie = ''
  return async (metodo: string, caminho: string, corpo?: unknown, extra: Record<string, string> = {}) => {
    const r = await app.app.request(`${host}${caminho}`, {
      method: metodo,
      headers: { 'content-type': 'application/json', cookie, ...extra },
      redirect: 'manual',
      ...(corpo !== undefined ? { body: typeof corpo === 'string' ? corpo : JSON.stringify(corpo) } : {}),
    })
    const sc = r.headers.get('set-cookie')
    if (sc) cookie = sc.split(';')[0] ?? ''
    const texto = await r.text()
    let dados: Json = null
    try {
      dados = JSON.parse(texto)
    } catch {}
    return { status: r.status, dados, texto, local: r.headers.get('location') }
  }
}

const novo = async (email: string) => {
  const u = pessoa()
  const ws = (await u('POST', '/api/conta/cadastro', { nome: 'Dono', email, senha: 'senha-bem-longa-1' }))
    .dados.workspaces[0].id as string
  return { u, ws }
}

describe('funções puras', () => {
  test('co-author: só o do Claude, nunca o de agente', () => {
    const m = mensagemDeCommit(
      'feat: x\n\nCo-authored-by: Davi <davi@agentes.chat>\nco-authored-by: Outro <o@agents.127.0.0.1>',
    )
    expect(m).toBe(`feat: x\n\n${COAUTOR_GITHUB}\n`)
    expect(m.match(/co-authored-by/gi)).toHaveLength(1)
  })
  test('JWT RS256 com iss do app e no máximo 10 min', () => {
    const jwt = jwtDoApp(42, privateKey, 1_800_000_000_000)
    const [h, p, s] = jwt.split('.') as [string, string, string]
    const corpo = JSON.parse(Buffer.from(p, 'base64url').toString())
    expect(corpo.iss).toBe('42')
    expect(corpo.exp - corpo.iat).toBeLessThanOrEqual(600)
    const v = createVerify('RSA-SHA256')
    v.update(`${h}.${p}`)
    expect(v.verify(createPublicKey(publicKey), Buffer.from(s, 'base64url'))).toBe(true)
  })
  test('assinatura do webhook', () => {
    const ok = `sha256=${createHmac('sha256', 'x').update('corpo').digest('hex')}`
    expect(assinaturaValida('x', 'corpo', ok)).toBe(true)
    expect(assinaturaValida('x', 'outro', ok)).toBe(false)
    expect(assinaturaValida('x', 'corpo', undefined)).toBe(false)
    expect(assinaturaValida('x', 'corpo', 'sha256=curto')).toBe(false)
  })
  test('só https público serve', () => {
    expect(urlPublicaValida('https://broto.exemplo.com.br')).toBe(true)
    for (const u of [
      'http://broto.exemplo.com.br',
      'https://localhost:3000',
      'https://192.168.0.5',
      'http://127.0.0.1:3000',
    ])
      expect(urlPublicaValida(u)).toBe(false)
  })
})

describe('fluxo completo', () => {
  test('estado, manifest, callback, instalação, token, testar, desconectar', async () => {
    const { u, ws } = await novo('dono@github-app.test')
    const base = `/api/w/${ws}/github-app`
    expect((await u('GET', base)).dados).toMatchObject({ estado: 'nao_criado', podeConectar: true })

    // manifest: permissões mínimas, redirecionamentos do próprio servidor
    const m = (await u('POST', `${base}/manifest`, {})).dados
    expect(m.acao).toStartWith('https://github.com/settings/apps/new?state=')
    expect(m.manifest.default_permissions).toEqual({
      metadata: 'read',
      contents: 'write',
      pull_requests: 'write',
      issues: 'write',
    })
    expect(m.manifest.redirect_url).toBe(`${PUBLICA}/api/w/${ws}/github-app/callback`)
    expect(m.manifest.public).toBe(false)
    const state = new URL(m.acao).searchParams.get('state') as string

    // state errado e código ruim não criam nada
    expect((await u('GET', `${base}/callback?code=codigo-bom&state=falso`)).local).toContain('github=erro')
    expect((await u('GET', `${base}/callback?code=codigo-bom&state=${state}`)).local).toContain('github=ok')
    expect((await u('GET', base)).dados).toMatchObject({
      estado: 'criado',
      app: { id: 42, slug: 'broto-teste' },
    })
    // state de uso único
    expect((await u('GET', `${base}/callback?code=codigo-bom&state=${state}`)).local).toContain('github=erro')

    // o cofre guarda cifrado; a chave nunca aparece
    const cifrado = banco.segredo(ws, SEGREDO_GITHUB_APP) as string
    expect(cifrado).not.toContain('PRIVATE KEY')
    expect(cifrado).not.toContain(SEGREDO_WEBHOOK)

    // instalação: state próprio, e a instalação precisa ser deste app
    const inst = (await u('POST', `${base}/instalar`, {})).dados
    expect(inst.acao).toStartWith('https://github.com/apps/broto-teste/installations/new?state=')
    const s2 = new URL(inst.acao).searchParams.get('state') as string
    expect((await u('GET', `${base}/instalada?installation_id=777&state=${s2}`)).local).toContain(
      'github=erro',
    )
    const s3 = new URL((await u('POST', `${base}/instalar`, {})).dados.acao).searchParams.get(
      'state',
    ) as string
    instalacaoDoApp = 42
    expect((await u('GET', `${base}/instalada?installation_id=555&state=${s3}`)).local).toContain('github=ok')
    expect((await u('GET', base)).dados).toMatchObject({
      estado: 'instalado',
      instalacao: { id: 555, conta: 'minha-org' },
    })

    // token sob demanda e em cache; testar não devolve o token
    const t = await u('POST', `${base}/testar`, {})
    expect(t.dados).toEqual({ repositorios: ['minha-org/repo'] })
    expect(t.texto).not.toContain('ghs_')
    await u('POST', `${base}/testar`, {})
    expect(tokensEmitidos).toBe(1)
    expect(await app.githubApp.token(ws)).toBe('ghs_token_1')
    const usoDoToken = chamadas.filter((c) => c.url.includes('/installation/repositories'))
    expect(usoDoToken[0]?.auth).toBe('Bearer ghs_token_1')
    const emissao = chamadas.find((c) => c.url.endsWith('/access_tokens'))
    expect(emissao?.auth).toMatch(/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/)

    // rastro de cada passo, sem valor de segredo
    const tipos = banco.eventos(ws, 100, { tipo: 'github.' }).map((e) => e.tipo)
    for (const t of [
      'github.manifest_criado',
      'github.app_criado',
      'github.state_recusado',
      'github.instalado',
      'github.token_emitido',
    ])
      expect(tipos).toContain(t)
    const tudo = JSON.stringify(banco.eventos(ws, 200)) + logs.join('\n')
    for (const segredo of ['PRIVATE KEY', SEGREDO_WEBHOOK, CLIENT_SECRET, 'ghs_token'])
      expect(tudo).not.toContain(segredo)

    // webhook: sem assinatura, 401 e rastro; com assinatura, desinstalar limpa a instalação
    const corpo = JSON.stringify({ action: 'deleted', installation: { id: 555 } })
    const wh = `/api/github-app/${ws}/webhook`
    expect((await u('POST', wh, corpo, { 'x-github-event': 'installation' })).status).toBe(401)
    expect(banco.eventos(ws, 50, { tipo: 'github.webhook_recusado' })).toHaveLength(1)
    const assin = `sha256=${createHmac('sha256', SEGREDO_WEBHOOK).update(corpo).digest('hex')}`
    expect(
      (await u('POST', wh, corpo, { 'x-github-event': 'installation', 'x-hub-signature-256': assin })).status,
    ).toBe(200)
    expect((await u('GET', base)).dados.estado).toBe('criado')

    // webhook: corpo grande, entrega repetida e id de outra instalação
    const grande = 'x'.repeat(1_000_001)
    expect((await u('POST', wh, grande, { 'x-github-event': 'installation' })).status).toBe(413)
    const assina = (b: string) => `sha256=${createHmac('sha256', SEGREDO_WEBHOOK).update(b).digest('hex')}`
    const outra = JSON.stringify({ action: 'deleted', installation: { id: 999 } })
    const h = (b: string, id: string) => ({
      'x-github-event': 'installation',
      'x-hub-signature-256': assina(b),
      'x-github-delivery': id,
    })
    expect((await u('POST', wh, outra, h(outra, 'd1'))).status).toBe(200)
    expect((await u('GET', base)).dados.estado).toBe('criado')
    expect((await u('POST', wh, outra, h(outra, 'd1'))).status).toBe(409)
    // só uma recusa no rastro por minuto
    expect(banco.eventos(ws, 50, { tipo: 'github.webhook_recusado' })).toHaveLength(1)

    // desconectar apaga o cofre
    expect((await u('DELETE', base)).status).toBe(200)
    expect(banco.segredo(ws, SEGREDO_GITHUB_APP)).toBeNull()
    expect((await u('GET', base)).dados.estado).toBe('nao_criado')
    expect(banco.eventos(ws, 50, { tipo: 'github.desconectado' })).toHaveLength(1)
  })

  test('sem sessão não conecta', async () => {
    const { ws } = await novo('dono2@github-app.test')
    expect((await pessoa()('POST', `/api/w/${ws}/github-app/manifest`, {})).status).toBe(401)
  })

  test('sem URL pública o erro é claro e nada é criado', async () => {
    const cfg = config({
      DATA_DIR: dir,
      OLLAMA_URL: 'http://127.0.0.1:1',
      PUBLIC_URL: 'http://localhost:3000',
      CADASTRO_ABERTO: 'true',
      LIMITE_TENTATIVAS: '1000',
    })
    const local = criaApp({
      config: cfg,
      db: new Banco(),
      cifra: await criaCifra('s'.repeat(32)),
      buscaGithub: falsoGithub,
    })
    const r = await local.app.request('http://localhost:3000/api/conta/cadastro', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ nome: 'L', email: 'l@github-app.test', senha: 'senha-bem-longa-1' }),
    })
    const cookie = (r.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
    const ws = ((await r.json()) as Json).workspaces[0].id
    const est = await local.app.request(`http://localhost:3000/api/w/${ws}/github-app`, {
      headers: { cookie },
    })
    expect(((await est.json()) as Json).podeConectar).toBe(false)
    const man = await local.app.request(`http://localhost:3000/api/w/${ws}/github-app/manifest`, {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: '{}',
    })
    expect(man.status).toBe(400)
    expect(((await man.json()) as Json).erro).toContain('PUBLIC_URL')
    local.motor.encerra()
  })
})

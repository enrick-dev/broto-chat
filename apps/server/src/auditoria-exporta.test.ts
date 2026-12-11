import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { criaApp } from './app'
import { ocultaSegredos, periodoDaAuditoria } from './auditoria-exporta'
import { criaCifra } from './cifra'

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste
type Json = any
const dir = mkdtempSync(join(tmpdir(), 'broto-audexp-'))
const chamadas: { url: string; corpo: string }[] = []
let falha = false
const falso = (async (url: string, init: RequestInit) => {
  chamadas.push({ url, corpo: String(init.body) })
  if (falha) throw new Error('sem rede')
  return new Response('ok')
}) as unknown as typeof fetch
const banco = new Banco()
let app: ReturnType<typeof criaApp>
let cookie = ''
let ws = ''

const chama = async (metodo: string, caminho: string, corpo?: unknown) => {
  const r = await app.app.request(caminho, {
    method: metodo,
    headers: { 'content-type': 'application/json', cookie },
    ...(corpo ? { body: JSON.stringify(corpo) } : {}),
  })
  const sc = r.headers.get('set-cookie')
  if (sc) cookie = sc.split(';')[0] ?? ''
  return { r, texto: await r.text() }
}

beforeAll(async () => {
  const cfg = config({
    DATA_DIR: dir,
    OLLAMA_URL: 'http://127.0.0.1:1',
    PUBLIC_URL: 'http://broto.test',
    AUDITORIA_WEBHOOK_URL: 'http://webhook.test/audit',
  })
  app = criaApp({ config: cfg, db: banco, cifra: await criaCifra('z'.repeat(32)), fetch: falso })
  const c = await chama('POST', '/api/conta/cadastro', {
    nome: 'Rita',
    email: 'rita@acme.com',
    senha: '12345678',
  })
  ws = JSON.parse(c.texto).workspaces[0].id
  banco.registra({
    workspaceId: ws,
    tipo: 'teste.coisa',
    atorTipo: 'sistema',
    atorId: null,
    resumo: 'algo',
    dados: { nome: 'x', token: 'brt_abc', aninhado: { senha: 'hunter2', ok: 1 } },
  })
})
afterAll(() => {
  app.motor.encerra()
  rmSync(dir, { recursive: true, force: true })
})

describe('exportar auditoria', () => {
  test('devolve JSON Lines sem segredos', async () => {
    const { r, texto } = await chama('GET', `/api/w/${ws}/auditoria/exportar`)
    expect(r.status).toBe(200)
    expect(r.headers.get('content-type')).toContain('application/x-ndjson')
    expect(r.headers.get('x-content-type-options')).toBe('nosniff')
    expect(r.headers.get('cache-control')).toBe('no-store')
    const linhas = texto
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l))
    const e = linhas.find((l) => l.tipo === 'teste.coisa')
    expect(e.dados.nome).toBe('x')
    expect(e.dados.token).toBe('[oculto]')
    expect(e.dados.aninhado).toEqual({ senha: '[oculto]', ok: 1 })
    expect(texto).not.toContain('hunter2')
    expect(texto).not.toContain('brt_abc')
  })

  test('período inválido dá 400; período vazio dá corpo vazio', async () => {
    expect((await chama('GET', `/api/w/${ws}/auditoria/exportar?desde=lixo`)).r.status).toBe(400)
    expect(
      (await chama('GET', `/api/w/${ws}/auditoria/exportar?desde=2026-12-31&ate=2026-12-01`)).r.status,
    ).toBe(400)
    const vazio = await chama('GET', `/api/w/${ws}/auditoria/exportar?desde=2000-01-01&ate=2000-01-02`)
    expect(vazio.r.status).toBe(200)
    expect(vazio.texto).toBe('')
  })

  test('sem sessão não exporta', async () => {
    const r = await app.app.request(`/api/w/${ws}/auditoria/exportar`)
    expect(r.status).toBeGreaterThanOrEqual(401)
  })

  test('webhook envia os eventos e trata falha', async () => {
    const ok = await chama('POST', `/api/w/${ws}/auditoria/exportar/webhook`)
    expect(ok.r.status).toBe(200)
    expect(chamadas.at(-1)?.url).toBe('http://webhook.test/audit')
    expect(chamadas.at(-1)?.corpo).not.toContain('hunter2')
    const lista = await chama('GET', `/api/w/${ws}/auditoria?limite=50`)
    expect(JSON.parse(lista.texto).some((e: { tipo: string }) => e.tipo === 'auditoria.exportada')).toBe(true)
    falha = true
    const ruim = await chama('POST', `/api/w/${ws}/auditoria/exportar/webhook`)
    expect(ruim.r.status).toBe(502)
  })
})

describe('helpers', () => {
  test('ocultaSegredos e periodo', () => {
    expect(ocultaSegredos({ a: [{ apiKey: 'x', b: 1 }] })).toEqual({ a: [{ apiKey: '[oculto]', b: 1 }] })
    expect(periodoDaAuditoria('1000', '2000')).toEqual({ desde: 1000, ate: 2000 })
    expect(typeof periodoDaAuditoria('x')).toBe('string')
  })
})

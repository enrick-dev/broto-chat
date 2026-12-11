import { expect, test } from 'bun:test'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { criaApp } from './app'
import { criaCifra } from './cifra'

const TOKEN = 'a'.repeat(40)
const LOCAL = { ip: '127.0.0.1' }

async function monta(extra: Record<string, string> = {}) {
  const cfg = config({
    DATA_DIR: '/tmp/broto-entrada-local',
    OLLAMA_URL: 'http://127.0.0.1:1',
    APP_TOKEN: TOKEN,
    HOST: '127.0.0.1',
    ENTRAR_NESTE_COMPUTADOR: 'ligado',
    ...extra,
  })
  const db = new Banco()
  const r = criaApp({ config: cfg, db, cifra: await criaCifra('e'.repeat(32)) })
  await r.app.request('/api/conta/cadastro', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'dona@x.com', nome: 'Dona', senha: 'senha-bem-longa-1' }),
  })
  const pede = (
    caminho: string,
    o: { env?: object; headers?: Record<string, string>; corpo?: unknown; metodo?: string } = {},
  ) =>
    r.app.request(
      caminho,
      {
        method: o.metodo ?? (o.corpo ? 'POST' : 'GET'),
        headers: { 'content-type': 'application/json', host: 'localhost:3000', ...o.headers },
        ...(o.corpo ? { body: JSON.stringify(o.corpo) } : {}),
      },
      o.env ?? LOCAL,
    )
  const bilhete = async (o = {}) =>
    (
      (await (
        await pede('/api/sistema/entrada-local', { metodo: 'POST', headers: { 'x-broto-app': TOKEN }, ...o })
      ).json()) as { bilhete: string }
    ).bilhete
  return { ...r, db, pede, bilhete }
}

test('entra no computador com bilhete, abre sessão curta e deixa rastro', async () => {
  const { pede, bilhete, db, motor } = await monta()
  const b = await bilhete()
  const r = await pede('/api/conta/entrar-neste-computador', { corpo: { bilhete: b } })
  expect(r.status).toBe(200)
  const cookie = r.headers.get('set-cookie') ?? ''
  expect(cookie).toContain('broto_sessao=')
  expect(cookie).toMatch(/Max-Age=28800/)
  const dono = db.pessoaMaisAntiga()
  expect(dono?.email).toBe('dona@x.com')
  const ws = db.workspacesDe(dono?.id ?? '')[0]
  const eventos = db.eventos(ws?.id ?? '')
  const e = eventos.find((x) => x.tipo === 'conta.entrada_local')
  expect(e?.atorId).toBe(dono?.id)
  expect(JSON.stringify(e)).not.toContain(b)
  // bilhete de uso único
  expect((await pede('/api/conta/entrar-neste-computador', { corpo: { bilhete: b } })).status).toBe(401)
  motor.encerra()
})

test('desligado por padrão: tudo dá 404', async () => {
  const { pede, motor } = await monta({ ENTRAR_NESTE_COMPUTADOR: 'desligado' })
  expect(
    (await pede('/api/sistema/entrada-local', { metodo: 'POST', headers: { 'x-broto-app': TOKEN } })).status,
  ).toBe(404)
  expect((await pede('/api/conta/entrar-neste-computador', { corpo: { bilhete: 'x' } })).status).toBe(404)
  expect(await (await pede('/api/conta/entrar-neste-computador')).json()).toEqual({ disponivel: false })
  motor.encerra()
})

test('servidor aberto à rede ou atrás de proxy: nega mesmo com a flag ligada', async () => {
  for (const extra of [{ HOST: '0.0.0.0' }, { TRUST_PROXY: 'true' }] as Record<string, string>[]) {
    const { pede, motor } = await monta(extra)
    expect(
      (await pede('/api/sistema/entrada-local', { metodo: 'POST', headers: { 'x-broto-app': TOKEN } }))
        .status,
    ).toBe(404)
    motor.encerra()
  }
})

test('origem fora do loopback, proxy ou Host de fora: negado', async () => {
  const { pede, bilhete, motor } = await monta()
  const b = await bilhete()
  const tenta = (o: object) => pede('/api/conta/entrar-neste-computador', { corpo: { bilhete: b }, ...o })
  expect((await tenta({ env: { ip: '192.168.0.9' } })).status).toBe(404)
  expect((await tenta({ env: {} })).status).toBe(404)
  expect((await tenta({ headers: { 'x-forwarded-for': '8.8.8.8' } })).status).toBe(404)
  expect((await tenta({ headers: { host: 'meu.ts.net' } })).status).toBe(404)
  // sem o app token não se emite bilhete
  expect((await pede('/api/sistema/entrada-local', { metodo: 'POST' })).status).toBe(404)
  // o bilhete continua valendo para quem veio certo
  expect((await tenta({})).status).toBe(200)
  motor.encerra()
})

test('bilhete vencido ou inventado: negado', async () => {
  const { pede, bilhete, motor } = await monta()
  const b = await bilhete()
  const real = Date.now
  Date.now = () => real() + 61_000
  try {
    expect((await pede('/api/conta/entrar-neste-computador', { corpo: { bilhete: b } })).status).toBe(401)
  } finally {
    Date.now = real
  }
  expect(
    (await pede('/api/conta/entrar-neste-computador', { corpo: { bilhete: 'bl_inventado' } })).status,
  ).toBe(401)
  motor.encerra()
})

test('2FA é pulado neste caminho e o rastro marca totpPulado', async () => {
  const { pede, bilhete, db, motor } = await monta()
  const dono = db.pessoaMaisAntiga()
  db.atualizaPessoa(dono?.id ?? '', { totp: 'SEGREDO' })
  const r = await pede('/api/conta/entrar-neste-computador', { corpo: { bilhete: await bilhete() } })
  expect(r.status).toBe(200)
  const ws = db.workspacesDe(dono?.id ?? '')[0]
  const e = db.eventos(ws?.id ?? '').find((x) => x.tipo === 'conta.entrada_local')
  expect(JSON.stringify(e?.dados)).toContain('"totpPulado":true')
  motor.encerra()
})

test('a sessão não vale depois de sair', async () => {
  const { pede, bilhete, motor } = await monta()
  const r = await pede('/api/conta/entrar-neste-computador', { corpo: { bilhete: await bilhete() } })
  const cookie = (r.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
  const com = { cookie }
  const quem = async () =>
    ((await (await pede('/api/conta', { headers: com })).json()) as { pessoa: unknown }).pessoa
  expect(await quem()).not.toBeNull()
  expect((await pede('/api/conta/sair', { metodo: 'POST', headers: com })).status).toBe(200)
  expect(await quem()).toBeNull()
  motor.encerra()
})

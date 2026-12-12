import { expect, test } from 'bun:test'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { criaApp } from './app'
import { criaCifra } from './cifra'
import { criaLog, RegistroErros, semDadosPessoais } from './observabilidade'

const TOKEN = `brt_${'Zz9Yy8Xx'.repeat(5)}`

test('limpeza: e-mail, token, pasta pessoal e conteúdo entre aspas saem', () => {
  const t = semDadosPessoais(
    `Falhou para ana.souza@exemplo.com com ${TOKEN} em /Users/anasouza/broto/app.ts e C:\\Users\\Ana\\x.js e /home/ana/y: mensagem "oi Ana, tudo bem?" ao ler 'nome'`,
  )
  expect(t).not.toContain('ana.souza@exemplo.com')
  expect(t).not.toContain('Zz9Yy8Xx')
  expect(t).not.toContain('anasouza')
  expect(t).not.toContain('Users\\Ana')
  expect(t).not.toContain('/home/ana/')
  expect(t).not.toContain('oi Ana')
  expect(t).toContain('/Users/[pessoa]/broto/app.ts')
  expect(t).toContain("'nome'")
  expect(t).toContain('[e-mail]')
})

test('registro soma repetidos e guarda só os mais recentes', () => {
  const r = new RegistroErros(2)
  r.registra('servidor', new TypeError('a'), 'GET /api/x')
  r.registra('servidor', new TypeError('a'), 'GET /api/x')
  r.registra('web', { mensagem: 'b' })
  r.registra('web', { mensagem: 'c' })
  const l = r.lista()
  expect(l.map((e) => e.mensagem)).toEqual(['c', 'b'])
  const s = new RegistroErros()
  s.registra('servidor', new TypeError('a'))
  expect(s.registra('servidor', new TypeError('a')).vezes).toBe(2)
})

async function sobe() {
  const cfg = config({ OLLAMA_URL: 'http://127.0.0.1:1' })
  const erros = new RegistroErros()
  const r = criaApp({
    config: cfg,
    db: new Banco(),
    cifra: await criaCifra('z'.repeat(32)),
    log: criaLog('error', 'json', () => {}),
    erros,
  })
  return { ...r, erros }
}

async function entra(app: Awaited<ReturnType<typeof sobe>>['app'], nome = 'Ana') {
  const r = await app.request('/api/conta/cadastro', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      nome,
      email: `${nome.toLowerCase()}@exemplo.com`,
      senha: 'senha-bem-longa-123',
    }),
  })
  const cookie = r.headers.get('set-cookie')?.split(';')[0] ?? ''
  const dados = (await r.json()) as { workspaces?: { id: string }[] }
  return { cookie, ws: dados.workspaces?.[0]?.id ?? '' }
}

const contaErro = (app: Awaited<ReturnType<typeof sobe>>['app'], ws: string, cookie: string, corpo: object) =>
  app.request(`/api/w/${ws}/erros`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify(corpo),
  })

test('registro separa por workspace: um não empurra os erros do outro', () => {
  const r = new RegistroErros(2)
  r.registra('web', { mensagem: 'de A' }, undefined, 'A')
  for (const m of ['b1', 'b2', 'b3']) r.registra('web', { mensagem: m }, undefined, 'B')
  r.registra('servidor', new Error('sem dono'))
  expect(r.lista('A').map((e) => e.mensagem)).toEqual(['de A'])
  expect(r.lista('B').map((e) => e.mensagem)).toEqual(['b3', 'b2'])
  expect(r.relatorio('0', 'A').erros.map((e) => e.mensagem)).toEqual(['de A'])
})

test('app conta erro só com sessão; relatório só para o dono, sem dados pessoais e como anexo', async () => {
  const { app, motor, erros } = await sobe()
  const { cookie, ws } = await entra(app)
  expect(cookie).toBeTruthy()
  const semSessao = await contaErro(app, ws, '', { mensagem: 'x' })
  expect(semSessao.status).toBe(401)
  expect(erros.lista(ws)).toHaveLength(0)

  const ok = await contaErro(app, ws, cookie, {
    tipo: 'TypeError',
    mensagem: 'falhou para ana@exemplo.com: "texto da conversa"',
    onde: 'conversa',
  })
  expect(ok.status).toBe(200)

  const rel = await app.request(`/api/w/${ws}/erros/relatorio`, { headers: { cookie } })
  motor.encerra()
  expect(rel.status).toBe(200)
  expect(rel.headers.get('content-disposition')).toContain('attachment')
  const corpo = await rel.text()
  expect(corpo).not.toContain('ana@exemplo.com')
  expect(corpo).not.toContain('texto da conversa')
  const j = JSON.parse(corpo)
  expect(j.erros[0]).toMatchObject({ origem: 'web', tipo: 'TypeError', onde: 'conversa', vezes: 1 })
})

test('dono de outro workspace não vê nem manda erros no workspace de A', async () => {
  const { app, motor, erros } = await sobe()
  const a = await entra(app, 'Ana')
  const b = await entra(app, 'Beto')
  expect(a.ws).not.toBe(b.ws)
  expect((await contaErro(app, a.ws, a.cookie, { mensagem: 'erro só de A', onde: 'conversa' })).status).toBe(
    200,
  )
  erros.registra('servidor', new Error('promessa sem dono'), 'promessa')

  // B, dono do próprio workspace, não lê o relatório de A nem escreve nele
  expect(
    (await app.request(`/api/w/${a.ws}/erros/relatorio`, { headers: { cookie: b.cookie } })).status,
  ).toBe(404)
  expect((await contaErro(app, a.ws, b.cookie, { mensagem: 'intruso' })).status).toBe(404)

  const relB = await app.request(`/api/w/${b.ws}/erros/relatorio`, { headers: { cookie: b.cookie } })
  const textoB = await relB.text()
  expect(relB.status).toBe(200)
  expect(textoB).not.toContain('erro só de A')
  expect(textoB).not.toContain('promessa sem dono')
  expect(JSON.parse(textoB).erros).toHaveLength(0)

  const relA = await app.request(`/api/w/${a.ws}/erros/relatorio`, { headers: { cookie: a.cookie } })
  const ja = JSON.parse(await relA.text())
  motor.encerra()
  expect(ja.erros.map((e: { mensagem: string }) => e.mensagem)).toEqual(['erro só de A'])
})

test('cada conta manda no máximo 30 erros por minuto', async () => {
  const { app, motor, erros } = await sobe()
  const { cookie, ws } = await entra(app)
  for (let i = 0; i < 30; i++)
    expect((await contaErro(app, ws, cookie, { mensagem: `e${i}` })).status).toBe(200)
  const passou = await contaErro(app, ws, cookie, { mensagem: 'demais' })
  motor.encerra()
  expect(passou.status).toBe(429)
  expect(passou.headers.get('retry-after')).toBeTruthy()
  expect(erros.lista(ws).map((e) => e.mensagem)).not.toContain('demais')
})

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

async function entra(app: Awaited<ReturnType<typeof sobe>>['app']) {
  const r = await app.request('/api/conta/cadastro', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ nome: 'Ana', email: 'ana@exemplo.com', senha: 'senha-bem-longa-123' }),
  })
  const cookie = r.headers.get('set-cookie')?.split(';')[0] ?? ''
  const dados = (await r.json()) as { workspaces?: { id: string }[] }
  return { cookie, ws: dados.workspaces?.[0]?.id ?? '' }
}

test('app conta erro só com sessão; relatório só para o dono, sem dados pessoais e como anexo', async () => {
  const { app, motor, erros } = await sobe()
  const semSessao = await app.request('/api/erros', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ mensagem: 'x' }),
  })
  expect(semSessao.status).toBe(401)
  expect(erros.lista()).toHaveLength(0)

  const { cookie, ws } = await entra(app)
  expect(cookie).toBeTruthy()
  const ok = await app.request('/api/erros', {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({
      tipo: 'TypeError',
      mensagem: 'falhou para ana@exemplo.com: "texto da conversa"',
      onde: 'conversa',
    }),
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

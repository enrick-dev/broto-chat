import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { criaApp } from './app'
import { hashSenha } from './auth'
import { criaCifra } from './cifra'
import type { Email } from './email'
import { criaLog } from './observabilidade'
import { PedidosDeSenha } from './recuperaSenha'

describe('links de senha nova (#710)', () => {
  test('vale uma vez, só o último, e vence', () => {
    let agora = 1_000
    const p = new PedidosDeSenha(60_000, () => agora)
    const velho = p.cria('ana')
    const novo = p.cria('ana')
    expect(p.gasta(velho)).toBeNull()
    expect(p.gasta(novo)).toBe('ana')
    expect(p.gasta(novo)).toBeNull()
    const t = p.cria('bia')
    agora += 60_001
    expect(p.gasta(t)).toBeNull()
  })

  test('esquecer apaga o link da pessoa e o token não vira chave guardada', () => {
    const p = new PedidosDeSenha()
    const t = p.cria('ana')
    expect(t.length).toBeGreaterThanOrEqual(43)
    expect(JSON.stringify([...(p as unknown as { porHash: Map<string, unknown> }).porHash])).not.toContain(t)
    p.esquece('ana')
    expect(p.gasta(t)).toBeNull()
  })

  test('vencidos e excesso saem sozinhos', () => {
    let agora = 0
    const p = new PedidosDeSenha(10, () => agora, 3)
    for (const id of ['a', 'b', 'c', 'd']) p.cria(id)
    expect(p.tamanho).toBe(3)
    agora = 100
    p.cria('e')
    expect(p.tamanho).toBe(1)
  })
})

const dir = mkdtempSync(join(tmpdir(), 'broto-senha-'))
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', PUBLIC_URL: 'http://broto.test' })
let app: ReturnType<typeof criaApp>
const banco = new Banco()
const enviados: Email[] = []
const linhas: string[] = []

beforeAll(async () => {
  app = criaApp({
    config: cfg,
    db: banco,
    cifra: await criaCifra('s'.repeat(32)),
    enviador: async (e) => {
      enviados.push(e)
    },
    log: criaLog('debug', 'json', (l) => linhas.push(l)),
  })
})
afterAll(() => {
  app.motor.encerra()
  rmSync(dir, { recursive: true, force: true })
})

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any

const pede = async (caminho: string, corpo: unknown, cookie = '', ip = '10.0.0.1') => {
  const r = await app.app.request(
    caminho,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify(corpo),
    },
    { ip },
  )
  return { status: r.status, dados: (await r.json()) as Json, cookie: r.headers.get('set-cookie') ?? '' }
}

const tokenDo = (e: Email | undefined) => e?.texto.match(/redefinir-senha#t=([\w-]+)/)?.[1] ?? ''

describe('esqueci a senha, para quem só entrava por SSO (#710)', () => {
  test('conta do SSO (senha aleatória) cria senha pelo link e entra', async () => {
    // como o SSO criava a conta antes do #688: senha que ninguém sabe
    banco.criaPessoa('sso@empresa.test', 'Sol', await hashSenha(crypto.randomUUID()))
    const r = await pede('/api/conta/esqueci', { email: ' SSO@empresa.test ' })
    expect(r.status).toBe(202)
    expect(r.dados.email).toBe(true)
    expect(enviados).toHaveLength(1)
    expect(enviados[0]?.para).toBe('sso@empresa.test')
    // o token vai depois do #: não chega ao servidor nem ao Referer
    expect(enviados[0]?.texto).toContain('http://broto.test/redefinir-senha#t=')
    const token = tokenDo(enviados[0])
    expect(token.length).toBeGreaterThanOrEqual(43)

    expect((await pede('/api/conta/redefinir', { token, senha: 'curta' })).status).toBe(400)
    const ok = await pede('/api/conta/redefinir', { token, senha: 'senha-nova-boa' })
    expect(ok.status).toBe(200)
    // não abre sessão: a pessoa entra pelo caminho normal (com 2FA, se tiver)
    expect(ok.cookie).toBe('')
    const entrou = await pede('/api/conta/entrar', { email: 'sso@empresa.test', senha: 'senha-nova-boa' })
    expect(entrou.status).toBe(200)

    // uso único
    const deNovo = await pede('/api/conta/redefinir', { token, senha: 'outra-senha-boa' })
    expect(deNovo.status).toBe(400)
    expect(deNovo.dados.erro).toContain('venceu ou já foi usado')
  }, 30_000)

  test('e-mail sem conta recebe a mesma resposta e nenhum e-mail', async () => {
    const antes = enviados.length
    const com = await pede('/api/conta/esqueci', { email: 'sso@empresa.test' }, '', '10.0.0.2')
    const sem = await pede('/api/conta/esqueci', { email: 'ninguem@empresa.test' }, '', '10.0.0.2')
    expect(sem.status).toBe(com.status)
    expect(sem.dados).toEqual(com.dados)
    expect(enviados.length).toBe(antes + 1)
  })

  test('senha nova fecha as sessões abertas e o link velho morre na troca normal', async () => {
    banco.criaPessoa('caio@empresa.test', 'Caio', await hashSenha('senha-antiga-1'))
    const dentro = await pede('/api/conta/entrar', { email: 'caio@empresa.test', senha: 'senha-antiga-1' })
    const cookie = dentro.cookie.split(';')[0] ?? ''
    await pede('/api/conta/esqueci', { email: 'caio@empresa.test' }, '', '10.0.0.3')
    const token = tokenDo(enviados.at(-1))
    expect((await pede('/api/conta/redefinir', { token, senha: 'senha-nova-2' })).status).toBe(200)
    const sessao = await app.app.request('/api/conta/sessoes', { headers: { cookie } })
    expect(sessao.status).toBe(401)

    // pediu o link e depois trocou a senha estando dentro: o link deixa de valer
    const deNovo = await pede('/api/conta/entrar', { email: 'caio@empresa.test', senha: 'senha-nova-2' })
    const cookie2 = deNovo.cookie.split(';')[0] ?? ''
    await pede('/api/conta/esqueci', { email: 'caio@empresa.test' }, '', '10.0.0.3')
    const outro = tokenDo(enviados.at(-1))
    const troca = await pede('/api/conta/senha', { atual: 'senha-nova-2', nova: 'senha-nova-3' }, cookie2)
    expect(troca.status).toBe(200)
    expect((await pede('/api/conta/redefinir', { token: outro, senha: 'senha-nova-4' })).status).toBe(400)
  }, 30_000)

  test('limite: pedidos por e-mail e tokens errados por IP', async () => {
    banco.criaPessoa('dani@empresa.test', 'Dani', await hashSenha('qualquer-senha'))
    const ips = ['10.1.0.1', '10.1.0.2', '10.1.0.3', '10.1.0.4']
    const r = []
    for (const ip of ips)
      r.push((await pede('/api/conta/esqueci', { email: 'dani@empresa.test' }, '', ip)).status)
    expect(r).toEqual([202, 202, 202, 429])

    let ultimo = 0
    for (let i = 0; i <= cfg.LIMITE_TENTATIVAS; i++)
      ultimo = (
        await pede('/api/conta/redefinir', { token: `chute-${i}`, senha: 'senha-boa-9' }, '', '10.2.0.1')
      ).status
    expect(ultimo).toBe(429)
  })

  test('o token nunca aparece no log', () => {
    const tokens = enviados.map(tokenDo).filter(Boolean)
    expect(tokens.length).toBeGreaterThan(3)
    const tudo = linhas.join('\n')
    for (const t of tokens) expect(tudo).not.toContain(t)
  })
})

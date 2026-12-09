import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { criaApp } from './app'
import { criaCifra } from './cifra'

const dir = mkdtempSync(join(tmpdir(), 'broto-srv-'))
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' })
let app: ReturnType<typeof criaApp>
let cookie = ''
let ws = ''

beforeAll(async () => {
  app = criaApp({ config: cfg, db: new Banco(), cifra: await criaCifra('x'.repeat(32)) })
})
afterAll(() => {
  app.motor.encerra()
  rmSync(dir, { recursive: true, force: true })
})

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

describe('api', () => {
  test('health', async () => {
    expect((await pede('GET', '/api/health')).status).toBe(200)
  })

  test('cadastro cria workspace, #geral e a Lia', async () => {
    const r = await pede('POST', '/api/conta/cadastro', {
      nome: 'Ana Souza',
      email: 'ana@ex.com',
      senha: '12345678',
    })
    expect(r.status).toBe(201)
    ws = r.dados.workspaces[0].id
    const w = await pede('GET', `/api/w/${ws}`)
    expect(w.dados.agentes[0].nome).toBe('Lia')
    expect(w.dados.conversas.map((c: { nome: string }) => c.nome).sort()).toEqual(['Lia', 'geral'])
  })

  test('sem sessão, 401', async () => {
    const guardado = cookie
    cookie = ''
    expect((await pede('GET', `/api/w/${ws}`)).status).toBe(401)
    cookie = guardado
  })

  test('senha errada não entra', async () => {
    const guardado = cookie
    expect((await pede('POST', '/api/conta/entrar', { email: 'ana@ex.com', senha: 'errada' })).status).toBe(
      401,
    )
    cookie = guardado
  })

  test('mensagem na conversa direta faz o agente responder', async () => {
    const w = await pede('GET', `/api/w/${ws}`)
    const dm = w.dados.conversas.find((c: { tipo: string }) => c.tipo === 'direta')
    await pede('POST', `/api/w/${ws}/conversas/${dm.id}/mensagens`, { texto: 'escreva um relatório' })
    await app.motor.ocioso()
    const ms = (await pede('GET', `/api/w/${ws}/conversas/${dm.id}/mensagens`)).dados
    expect(ms.at(-1).partes.some((p: { tipo: string }) => p.tipo === 'entrega')).toBe(true)
    const entregas = (await pede('GET', `/api/w/${ws}/entregas`)).dados
    const arq = await pede('GET', `/api/w/${ws}/entregas/${entregas[0].id}/arquivo`)
    expect(arq.dados).toContain('Relatorio')
  })

  test('@menção no canal chama o agente e aprovação continua', async () => {
    const w = await pede('GET', `/api/w/${ws}`)
    const lia = w.dados.agentes[0]
    await pede('PATCH', `/api/w/${ws}/agentes/${lia.id}`, {
      acessos: { ...lia.acessos, comandos: 'escrever' },
    })
    const geral = w.dados.conversas.find((c: { nome: string }) => c.nome === 'geral')
    await pede('POST', `/api/w/${ws}/conversas/${geral.id}/mensagens`, { texto: '@Lia rode `echo oi-canal`' })
    await app.motor.ocioso()
    const [ap] = (await pede('GET', `/api/w/${ws}/aprovacoes?estado=pendente`)).dados
    expect(ap.ferramenta).toBe('rodar_comando')
    const r = await pede('POST', `/api/w/${ws}/aprovacoes/${ap.id}`, { decisao: 'aprovada', sempre: true })
    expect(r.status).toBe(200)
    await app.motor.ocioso()
    const ms = (await pede('GET', `/api/w/${ws}/conversas/${geral.id}/mensagens`)).dados
    expect(ms.at(-1).texto).toContain('oi-canal')
    const agente = (await pede('GET', `/api/w/${ws}/agentes/${lia.id}`)).dados.agente
    expect(agente.sempreAprovado).toContain('rodar_comando')
  })

  test('tarefa começa e vai para revisão', async () => {
    const w = await pede('GET', `/api/w/${ws}`)
    const t = (
      await pede('POST', `/api/w/${ws}/tarefas`, {
        titulo: 'Resumo da semana',
        agenteId: w.dados.agentes[0].id,
      })
    ).dados
    await pede('POST', `/api/w/${ws}/tarefas/${t.id}/comecar`)
    await app.motor.ocioso()
    const lista = (await pede('GET', `/api/w/${ws}/tarefas`)).dados
    expect(lista.find((x: { id: string }) => x.id === t.id).estado).toBe('revisao')
  })

  test('rotina valida o cron', async () => {
    const w = await pede('GET', `/api/w/${ws}`)
    const ruim = await pede('POST', `/api/w/${ws}/rotinas`, {
      agenteId: w.dados.agentes[0].id,
      nome: 'x',
      quando: 'toda hora',
      instrucao: 'y',
    })
    expect(ruim.status).toBe(400)
    const boa = await pede('POST', `/api/w/${ws}/rotinas`, {
      agenteId: w.dados.agentes[0].id,
      nome: 'Resumo',
      quando: '0 9 * * 1-5',
      instrucao: 'Resuma',
    })
    expect(boa.dados.descricao).toBe('de segunda a sexta às 09:00')
  })

  test('segredo fica cifrado no banco', async () => {
    expect((await pede('PUT', `/api/w/${ws}/segredos/ANTHROPIC_API_KEY`, { valor: 'sk-teste' })).status).toBe(
      200,
    )
    const p = (await pede('GET', `/api/w/${ws}/provedores`)).dados
    expect(p.segredos.find((s: { nome: string }) => s.nome === 'ANTHROPIC_API_KEY').guardado).toBe(true)
  })
})

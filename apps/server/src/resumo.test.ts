import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { criaApp } from './app'
import { criaCifra } from './cifra'

const dir = mkdtempSync(join(tmpdir(), 'broto-resumo-'))
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' })
const banco = new Banco()
let app: ReturnType<typeof criaApp>
let ws = ''
let pessoaId = ''

beforeAll(async () => {
  app = criaApp({
    disco: () => ({ livre: 50 * 1024 ** 3, total: 100 * 1024 ** 3 }),
    config: cfg,
    db: banco,
    cifra: await criaCifra('r'.repeat(32)),
  })
})
afterAll(() => {
  app.motor.encerra()
  rmSync(dir, { recursive: true, force: true })
})

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any

const navegador = () => {
  let cookie = ''
  return async (metodo: string, caminho: string, corpo?: unknown) => {
    const r = await app.app.request(caminho, {
      method: metodo,
      headers: { 'content-type': 'application/json', cookie },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
    })
    const sc = r.headers.get('set-cookie')
    if (sc) cookie = sc.split(';')[0] ?? ''
    const tipo = r.headers.get('content-type') ?? ''
    return { status: r.status, dados: (tipo.includes('json') ? await r.json() : await r.text()) as Json }
  }
}

const ana = navegador()
const bia = navegador()
const D1 = 'dispositivo-um'
const MIN = 60_000

describe('resumo de volta (#293)', () => {
  test('prepara', async () => {
    const r = await ana('POST', '/api/conta/cadastro', {
      nome: 'Ana Souza',
      email: 'ana@ex.com',
      senha: '12345678',
    })
    expect(r.status).toBe(201)
    ws = r.dados.workspaces[0].id
    pessoaId = r.dados.pessoa.id
    await bia('POST', '/api/conta/cadastro', { nome: 'Bia', email: 'bia@ex.com', senha: '12345678' })
  })

  test('sem sessão ou sem dispositivo válido, nada', async () => {
    expect((await bia('GET', `/api/w/${ws}/resumo?dispositivo=${D1}`)).status).toBeGreaterThanOrEqual(400)
    expect((await ana('GET', `/api/w/${ws}/resumo?dispositivo=x`)).status).toBe(400)
    expect((await ana('POST', `/api/w/${ws}/resumo/visita`, { dispositivo: '../x' })).status).toBe(400)
  })

  test('primeira vez no dispositivo: sem resumo', async () => {
    const r = await ana('GET', `/api/w/${ws}/resumo?dispositivo=${D1}`)
    expect(r.dados.mostrar).toBe(false)
  })

  test('menos de 30 min fora: sem resumo, mesmo com item novo', async () => {
    banco.marcaVisita(ws, pessoaId, D1, { ultimaVisita: Date.now() - 10 * MIN })
    const t = await ana('POST', `/api/w/${ws}/tarefas`, { titulo: 'Revisar contrato de joao@empresa.com' })
    await ana('PATCH', `/api/w/${ws}/tarefas/${t.dados.id}`, { estado: 'revisao' })
    expect((await ana('GET', `/api/w/${ws}/resumo?dispositivo=${D1}`)).dados.mostrar).toBe(false)
  })

  test('30 min ou mais fora e item novo: agrupa, com e-mail mascarado', async () => {
    banco.marcaVisita(ws, pessoaId, D1, { ultimaVisita: Date.now() - 40 * MIN })
    const r = await ana('GET', `/api/w/${ws}/resumo?dispositivo=${D1}`)
    expect(r.dados.mostrar).toBe(true)
    expect(r.dados.grupos.esperando.length).toBe(1)
    expect(r.dados.total).toBe(1)
    const texto = JSON.stringify(r.dados)
    expect(texto).not.toContain('joao@empresa.com')
    expect(texto).toContain('j***@empresa.com')
  })

  test('outro dispositivo tem a própria visita', async () => {
    const r = await ana('GET', `/api/w/${ws}/resumo?dispositivo=outro-dispositivo`)
    expect(r.dados.mostrar).toBe(false)
  })

  test('dispensar esconde o resumo, deixa a Caixa intacta e deixa rastro', async () => {
    const antes = (await ana('GET', `/api/w/${ws}/caixa`)).dados.itens.length
    expect((await ana('POST', `/api/w/${ws}/resumo/dispensa`, { dispositivo: D1 })).status).toBe(200)
    expect((await ana('GET', `/api/w/${ws}/resumo?dispositivo=${D1}`)).dados.mostrar).toBe(false)
    expect((await ana('GET', `/api/w/${ws}/caixa`)).dados.itens.length).toBe(antes)
    expect(banco.eventos(ws, 20).some((e) => e.tipo === 'resumo.dispensado')).toBe(true)
  })

  test('dispensar de novo em menos de 1 min não repete o rastro (#377)', async () => {
    const conta = () => banco.eventos(ws, 200).filter((e) => e.tipo === 'resumo.dispensado').length
    await ana('POST', `/api/w/${ws}/resumo/dispensa`, { dispositivo: D1 })
    const antes = conta()
    for (let i = 0; i < 5; i++) await ana('POST', `/api/w/${ws}/resumo/dispensa`, { dispositivo: D1 })
    expect(conta()).toBe(antes)
  })

  test('registrar visita atualiza a última visita', async () => {
    await ana('POST', `/api/w/${ws}/resumo/visita`, { dispositivo: D1 })
    expect(Date.now() - (banco.visita(ws, pessoaId, D1)?.ultimaVisita ?? 0)).toBeLessThan(5000)
  })
  test('sessão válida de outro workspace não lê nem grava o dispositivo alheio (#376)', async () => {
    const eu = await bia('GET', '/api/conta')
    const wsBia = eu.dados.workspaces?.[0]?.id as string | undefined
    expect(wsBia).toBeTruthy()
    expect(wsBia).not.toBe(ws)
    await ana('POST', `/api/w/${ws}/resumo/visita`, { dispositivo: D1 })
    const antes = banco.visita(ws, pessoaId, D1)
    const eventosAntes = banco.eventos(ws, 100).length

    for (const caminho of [`/api/w/${ws}/resumo/visita`, `/api/w/${ws}/resumo/dispensa`]) {
      const r = await bia('POST', caminho, { dispositivo: D1 })
      expect([401, 403, 404]).toContain(r.status)
    }
    const lido = await bia('GET', `/api/w/${ws}/resumo?dispositivo=${D1}`)
    expect([401, 403, 404]).toContain(lido.status)

    expect(banco.visita(ws, pessoaId, D1)).toEqual(antes)
    expect(banco.eventos(ws, 100).length).toBe(eventosAntes)
  })
})

import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { criaApp } from './app'
import { criaCifra } from './cifra'

const dir = mkdtempSync(join(tmpdir(), 'broto-autonomia-'))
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

describe('autonomia', () => {
  test('workspace, setor e agente; só quem tem a permissão muda', async () => {
    const r = await eu('POST', '/api/conta/cadastro', {
      nome: 'Rita',
      email: 'rita@au.com',
      senha: '12345678',
    })
    ws = r.dados.workspaces[0].id
    const aj = await eu('PATCH', `/api/w/${ws}`, {
      ajustes: {
        autonomia: {
          modo: 'autonomo',
          teto: 'arriscado',
          regras: [{ alvo: 'cat:dinheiro', decisao: 'negar' }],
          temporario: null,
          expiraEm: 60,
        },
      },
    })
    expect(aj.status).toBe(200)
    const ag = await eu('POST', `/api/w/${ws}/agentes`, {
      nome: 'Rui',
      funcao: 'Financeiro',
      provedor: 'demo',
      modelo: 'demo',
    })
    expect(ag.status).toBe(201)
    const mudou = await eu('PATCH', `/api/w/${ws}/agentes/${ag.dados.agente.id}`, {
      autonomia: {
        modo: 'tudo',
        regras: [{ alvo: 'ferramenta:rodar_comando', decisao: 'permitir' }],
        temporario: null,
      },
    })
    expect(mudou.status, JSON.stringify(mudou.dados)).toBe(200)
    expect(mudou.dados.autonomia.modo).toBe('tudo')
    const ruim = await eu('PATCH', `/api/w/${ws}/agentes/${ag.dados.agente.id}`, {
      autonomia: {
        modo: 'tudo',
        regras: [{ alvo: 'qualquer coisa', decisao: 'permitir' }],
        temporario: null,
      },
    })
    expect(ruim.status).toBe(400)
    const st = await eu('POST', `/api/w/${ws}/setores`, { nome: 'Financeiro' })
    const s2 = await eu('PATCH', `/api/w/${ws}/setores/${st.dados.id}`, {
      autonomia: { modo: 'escrita', regras: [], temporario: null },
    })
    expect(s2.dados.autonomia.modo).toBe('escrita')

    // um membro sem a permissão não muda a autonomia de um agente nem de um setor
    const cv = await eu('POST', `/api/w/${ws}/convites`, { email: 'beto@au.com' })
    const token = String(cv.dados.link ?? cv.dados.url ?? '').split('/convite/')[1] ?? cv.dados.token
    const beto = navegador()
    await beto('POST', '/api/conta/cadastro', { nome: 'Beto', email: 'beto@au.com', senha: '12345678' })
    await beto('POST', `/api/convite/${token}/aceitar`)
    const meu = await beto('POST', `/api/w/${ws}/agentes`, {
      nome: 'Bia',
      funcao: 'QA',
      provedor: 'demo',
      modelo: 'demo',
    })
    expect(meu.status).toBe(201)
    const negado = await beto('PATCH', `/api/w/${ws}/agentes/${meu.dados.agente.id}`, {
      autonomia: { modo: 'autonomo', regras: [], temporario: null },
    })
    expect(negado.status).toBe(403)
    const pode = await beto('PATCH', `/api/w/${ws}/agentes/${meu.dados.agente.id}`, { funcao: 'Testes' })
    expect(pode.status).toBe(200)
  })

  test('pedidos entre agentes aparecem e podem ser cancelados', async () => {
    const l = await eu('GET', `/api/w/${ws}/delegacoes`)
    expect(l.status).toBe(200)
    expect(Array.isArray(l.dados)).toBe(true)
    const nao = await eu('POST', `/api/w/${ws}/delegacoes/nao-existe/cancelar`)
    expect(nao.status).toBe(404)
  })
})

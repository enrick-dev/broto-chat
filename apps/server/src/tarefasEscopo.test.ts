import { afterAll, beforeAll, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { criaApp } from './app'
import { criaCifra } from './cifra'

const dir = mkdtempSync(join(tmpdir(), 'broto-tarefas-escopo-'))
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', PUBLIC_URL: 'http://broto.test' })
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
    return {
      status: r.status,
      dados: (r.headers.get('content-type') ?? '').includes('json') ? await r.json() : null,
    }
  }
}

test('arquivar feitas só pega tarefas do escopo de quem pede (#700)', async () => {
  const ana = navegador()
  const bia = navegador()
  const ws: string = (
    await ana('POST', '/api/conta/cadastro', { nome: 'Ana', email: 'ana@acme.com', senha: '12345678' })
  ).dados.workspaces[0].id
  const cv = await ana('POST', `/api/w/${ws}/convites`, { email: 'bia@acme.com' })
  const biaId: string = (
    await bia('POST', '/api/conta/cadastro', {
      nome: 'Bia',
      email: 'bia@acme.com',
      senha: '12345678',
      convite: cv.dados.link.split('/convite/')[1],
    })
  ).dados.pessoa.id

  const setor = banco.criaSetor(ws, { nome: 'Financeiro', cor: 'verde' })
  const otto = banco.criaAgente(ws, {
    nome: 'Otto',
    funcao: 'Financeiro',
    cor: 'verde',
    instrucoes: '',
    provedor: 'ollama',
    modelo: 'x',
    setorId: setor.id,
  })
  banco.mudaVisaoDoMembro(ws, biaId, { escopo: 'proprio' })

  const alheia = banco.criaTarefa({
    workspaceId: ws,
    titulo: 'fechar o caixa',
    agenteId: otto.id,
    estado: 'feita',
  })
  const solta = banco.criaTarefa({ workspaceId: ws, titulo: 'sem agente', estado: 'feita' })

  // Bia não vê o Otto: a tarefa dele nem aparece para ela
  const lista = await bia('GET', `/api/w/${ws}/tarefas`)
  expect(lista.dados.map((t: Json) => t.id)).not.toContain(alheia.id)

  expect((await bia('POST', `/api/w/${ws}/tarefas/arquivar-feitas`)).status).toBe(200)
  expect(banco.tarefa(alheia.id)?.arquivada).toBe(false)
  expect(banco.tarefa(solta.id)?.arquivada).toBe(true)

  // quem vê tudo arquiva o resto
  expect((await ana('POST', `/api/w/${ws}/tarefas/arquivar-feitas`)).status).toBe(200)
  expect(banco.tarefa(alheia.id)?.arquivada).toBe(true)
})

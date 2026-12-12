import { afterAll, beforeAll, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { criaApp } from './app'
import { criaCifra } from './cifra'

const dir = mkdtempSync(join(tmpdir(), 'broto-caixa-escopo-'))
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

test('caixa de B não mostra entrega, revisão nem wiki de agente e setor que B não vê (#677)', async () => {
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
  const agente = banco.criaAgente(ws, {
    nome: 'Otto',
    funcao: 'Financeiro',
    cor: 'verde',
    instrucoes: '',
    provedor: 'ollama',
    modelo: 'x',
    setorId: setor.id,
  })
  banco.mudaVisaoDoMembro(ws, biaId, { escopo: 'proprio' })

  const ex = banco.criaExecucao({ workspaceId: ws, agenteId: agente.id, pedido: 'p', titulo: 't' })
  // falha sem conversa (rotina, tarefa): o erro pode trazer dado do setor
  banco.atualizaExecucao(ex.id, { estado: 'falhou', erro: 'FALHA-SECRETA' })
  banco.criaEntrega({
    workspaceId: ws,
    agenteId: agente.id,
    execucaoId: ex.id,
    titulo: 'ENTREGA-SECRETA',
    formato: 'pdf',
    caminho: 'x.pdf',
    tamanho: 1,
  })
  banco.criaTarefa({ workspaceId: ws, titulo: 'TAREFA-SECRETA', agenteId: agente.id, estado: 'revisao' })
  banco.criaPagina({
    workspaceId: ws,
    slug: 'folha',
    titulo: 'PAGINA-SECRETA',
    corpo: 'x',
    autorTipo: 'agente',
    autorId: agente.id,
    setorId: setor.id,
  })

  // a Bia não vê o agente nem o setor pelas rotas
  expect(
    (await bia('GET', `/api/w/${ws}/tarefas`)).dados.some((t: Json) => t.titulo === 'TAREFA-SECRETA'),
  ).toBe(false)

  const daAna = JSON.stringify((await ana('GET', `/api/w/${ws}/caixa`)).dados)
  const daBia = JSON.stringify((await bia('GET', `/api/w/${ws}/caixa`)).dados)
  // a Ana vê tudo: o teste só vale se os itens existem
  expect(daAna).toContain('ENTREGA-SECRETA')
  expect(daAna).toContain('TAREFA-SECRETA')
  expect(daAna).toContain('PAGINA-SECRETA')
  expect(daAna).toContain('FALHA-SECRETA')
  expect(daBia).not.toContain('FALHA-SECRETA')
  expect(daBia).not.toContain('ENTREGA-SECRETA')
  expect(daBia).not.toContain('TAREFA-SECRETA')
  expect(daBia).not.toContain('PAGINA-SECRETA')

  // o mesmo corte vale ao marcar como vista e ao arquivar
  const vista = JSON.stringify((await bia('POST', `/api/w/${ws}/caixa/vista`)).dados)
  expect(vista).not.toContain('SECRETA')
})

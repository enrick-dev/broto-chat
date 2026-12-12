import { afterAll, beforeAll, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { PREFERENCIAS_PADRAO } from '@broto/tipos'
import { criaApp } from './app'
import { criaCifra } from './cifra'
import type { Email } from './email'

const dir = mkdtempSync(join(tmpdir(), 'broto-email-escopo-'))
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', PUBLIC_URL: 'http://broto.test' })
let app: ReturnType<typeof criaApp>
const banco = new Banco()
const enviados: Email[] = []

beforeAll(async () => {
  app = criaApp({
    config: cfg,
    db: banco,
    cifra: await criaCifra('z'.repeat(32)),
    enviador: async (e) => {
      enviados.push(e)
    },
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

const querTudo = {
  ...PREFERENCIAS_PADRAO,
  notificacoes: {
    ...PREFERENCIAS_PADRAO.notificacoes,
    email: true,
    tipos: { aprovacoes: true, mencoes: true, falhas: true, entregas: true },
  },
}
const para = () => enviados.map((e) => e.para).sort()

test('e-mail de falha e de entrega só para quem vê o agente e a conversa (#698)', async () => {
  const ana = navegador()
  const bia = navegador()
  const cad = await ana('POST', '/api/conta/cadastro', {
    nome: 'Ana',
    email: 'ana@acme.com',
    senha: '12345678',
  })
  const ws: string = cad.dados.workspaces[0].id
  const anaId: string = cad.dados.pessoa.id
  const cv = await ana('POST', `/api/w/${ws}/convites`, { email: 'bia@acme.com' })
  const biaId: string = (
    await bia('POST', '/api/conta/cadastro', {
      nome: 'Bia',
      email: 'bia@acme.com',
      senha: '12345678',
      convite: cv.dados.link.split('/convite/')[1],
    })
  ).dados.pessoa.id
  banco.definePreferencias(ws, anaId, querTudo)
  banco.definePreferencias(ws, biaId, querTudo)
  const w = banco.workspace(ws)
  if (!w) throw new Error('sem workspace')

  const agente = (nome: string, setorId: string | null) =>
    banco.criaAgente(ws, {
      nome,
      funcao: nome,
      cor: 'verde',
      instrucoes: '',
      provedor: 'ollama',
      modelo: 'x',
      setorId,
      responsavelId: anaId,
    })
  const max = agente('Max', null)
  const otto = agente('Otto', banco.criaSetor(ws, { nome: 'Financeiro', cor: 'verde' }).id)

  // 1. falha numa DM da Ana com o Max: a Bia não participa nem decide os pedidos do Max
  const dm = banco.criaConversa(ws, 'direta', 'Max', [
    { tipo: 'pessoa', id: anaId },
    { tipo: 'agente', id: max.id },
  ])
  const ex = banco.criaExecucao({
    workspaceId: ws,
    agenteId: max.id,
    conversaId: dm.id,
    pedido: 'p',
    titulo: 't',
  })
  const falha = banco.atualizaExecucao(ex.id, { estado: 'falhou', erro: 'ERRO-DA-DM' })
  if (!falha) throw new Error('sem execução')
  enviados.length = 0
  app.avisa(ws, { tipo: 'execucao', execucao: falha })
  expect(para()).toEqual(['ana@acme.com'])

  // a mesma falha sem conversa (rotina) vai para as duas
  const ex2 = banco.criaExecucao({ workspaceId: ws, agenteId: max.id, pedido: 'p', titulo: 't' })
  const falha2 = banco.atualizaExecucao(ex2.id, { estado: 'falhou', erro: 'x' })
  if (!falha2) throw new Error('sem execução')
  enviados.length = 0
  app.avisa(ws, { tipo: 'execucao', execucao: falha2 })
  expect(para()).toEqual(['ana@acme.com', 'bia@acme.com'])

  // 2. a Bia passa a ver só o que é dela: Otto (setor Financeiro) fica de fora
  banco.mudaVisaoDoMembro(ws, biaId, { escopo: 'proprio' })
  const ex3 = banco.criaExecucao({ workspaceId: ws, agenteId: otto.id, pedido: 'p', titulo: 't' })
  const falha3 = banco.atualizaExecucao(ex3.id, { estado: 'falhou', erro: 'ERRO-DO-SETOR' })
  if (!falha3) throw new Error('sem execução')
  enviados.length = 0
  app.avisa(ws, { tipo: 'execucao', execucao: falha3 })
  expect(para()).toEqual(['ana@acme.com'])

  // entrega sem conversa do Otto: só quem vê o agente
  const entrega = banco.criaEntrega({
    workspaceId: ws,
    agenteId: otto.id,
    execucaoId: ex3.id,
    titulo: 'ENTREGA-DO-SETOR',
    formato: 'pdf',
    caminho: 'x.pdf',
    tamanho: 1,
  })
  enviados.length = 0
  app.avisa(ws, { tipo: 'entrega', entrega })
  expect(para()).toEqual(['ana@acme.com'])
  expect(enviados.some((e) => e.para === 'bia@acme.com')).toBe(false)
})

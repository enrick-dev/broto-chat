import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { criaApp } from './app'
import { criaCifra } from './cifra'

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste
type Json = any
const dir = mkdtempSync(join(tmpdir(), 'broto-inic-'))
const banco = new Banco()
let app: ReturnType<typeof criaApp>
let cookie = ''
let ws = ''
let agenteId = ''
let pessoaId = ''

const chama = async (caminho: string) => {
  const r = await app.app.request(caminho, { headers: { cookie } })
  return { r, json: (await r.json()) as Json }
}
const evento = (tipo: string, atorTipo: 'pessoa' | 'agente' | 'sistema', atorId: string | null, dados = {}) =>
  banco.registra({ workspaceId: ws, tipo, atorTipo, atorId, resumo: tipo, dados })

beforeAll(async () => {
  const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', PUBLIC_URL: 'http://broto.test' })
  app = criaApp({ config: cfg, db: banco, cifra: await criaCifra('z'.repeat(32)) })
  const r = await app.app.request('/api/conta/cadastro', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ nome: 'Rita', email: 'rita@acme.com', senha: '12345678' }),
  })
  cookie = (r.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
  const corpo = (await r.json()) as Json
  ws = corpo.workspaces[0].id
  pessoaId = banco.membros(ws)[0]?.id as string
  agenteId = banco.agentes(ws)[0]?.id as string
})
afterAll(() => {
  app.motor.encerra()
  rmSync(dir, { recursive: true, force: true })
})

describe('iniciador no rastro (#317)', () => {
  test('o servidor preenche: pessoa, sistema, rotina, passagem, memória', () => {
    const rotina = banco.criaRotina({
      workspaceId: ws,
      agenteId,
      nome: 'r',
      quando: 'todo dia',
      instrucao: 'x',
    })
    const xr = banco.criaExecucao({ workspaceId: ws, agenteId, pedido: 'x', rotinaId: rotina.id })
    const xp = banco.criaExecucao({ workspaceId: ws, agenteId, pedido: 'x', pessoaId })
    const xs = banco.criaExecucao({ workspaceId: ws, agenteId, pedido: 'x' })

    expect(evento('a.pessoa', 'pessoa', pessoaId)).toMatchObject({
      iniciador: 'pessoa',
      iniciadorId: pessoaId,
    })
    expect(evento('a.sistema', 'sistema', null)).toMatchObject({ iniciador: 'sistema', iniciadorId: null })
    expect(evento('a.rotina', 'agente', agenteId, { execucaoId: xr.id })).toMatchObject({
      iniciador: 'rotina',
      iniciadorId: rotina.id,
    })
    expect(evento('a.conversa', 'agente', agenteId, { execucaoId: xp.id })).toMatchObject({
      iniciador: 'pessoa',
      iniciadorId: pessoaId,
    })
    expect(evento('delegacao.falhou', 'agente', agenteId, { delegacaoId: 'd1' })).toMatchObject({
      iniciador: 'passagem',
      iniciadorId: 'd1',
    })
    expect(evento('memoria.organizada', 'agente', agenteId)).toMatchObject({
      iniciador: 'memoria',
      iniciadorId: agenteId,
    })
    // sem como saber, nunca afirma "pessoa"
    expect(evento('a.solto', 'agente', agenteId, { execucaoId: xs.id }).iniciador).toBe('pessoa')
    expect(evento('a.solto2', 'agente', agenteId).iniciador).toBe('nao_registrado')
  })

  test('o modelo não define o iniciador: o que vem em dados é ignorado', () => {
    const e = evento('a.forjado', 'agente', agenteId, { iniciador: 'pessoa', iniciadorId: 'outro' })
    expect(e.iniciador).toBe('nao_registrado')
    expect(e.iniciadorId).toBeNull()
  })

  test('filtro por iniciador e o atalho "sem ninguém olhando"', async () => {
    const todos = await chama(`/api/w/${ws}/auditoria`)
    expect(todos.json.length).toBeGreaterThan(5)
    const so = await chama(`/api/w/${ws}/auditoria?iniciador=rotina`)
    expect(so.json.length).toBe(1)
    expect(so.json[0].iniciador).toBe('rotina')
    const fora = await chama(`/api/w/${ws}/auditoria?iniciador=sem_ninguem_olhando`)
    expect(fora.json.map((e: Json) => e.iniciador).sort()).toEqual(['memoria', 'passagem', 'rotina'])
    const dois = await chama(`/api/w/${ws}/auditoria?iniciador=pessoa,sistema`)
    expect(dois.json.every((e: Json) => ['pessoa', 'sistema'].includes(e.iniciador))).toBe(true)
    expect((await chama(`/api/w/${ws}/auditoria?iniciador=lixo`)).r.status).toBe(400)
  })

  test('eventos antigos ficam "não registrado", nunca "pessoa"', () => {
    banco.sql.exec(
      `INSERT INTO eventos (id, workspace_id, tipo, ator_tipo, ator_id, resumo, dados, criado_em)
       VALUES ('velho', '${ws}', 'antigo', 'pessoa', 'p', 'antigo', '{}', 1)`,
    )
    const velho = banco.eventos(ws, 1000).find((e) => e.id === 'velho')
    expect(velho?.iniciador).toBe('nao_registrado')
    expect(velho?.iniciadorId).toBeNull()
  })
})

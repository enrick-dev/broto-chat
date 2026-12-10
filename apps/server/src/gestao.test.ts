import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { criaApp } from './app'
import { criaCifra } from './cifra'

const dir = mkdtempSync(join(tmpdir(), 'broto-gestao-srv-'))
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

const dona = navegador()
const caio = navegador()
let ws = ''
let seiva: Json
let teo: Json

describe('histórico de mudanças e propostas', () => {
  test('mudanças pela tela entram no histórico e dá para desfazer', async () => {
    ws = (await dona('POST', '/api/conta/cadastro', { nome: 'Rita', email: 'rita@g.com', senha: '12345678' }))
      .dados.workspaces[0].id
    const cv = await dona('POST', `/api/w/${ws}/convites`, { email: 'caio@g.com' })
    await caio('POST', '/api/conta/cadastro', {
      nome: 'Caio',
      email: 'caio@g.com',
      senha: '12345678',
      convite: cv.dados.link.split('/convite/')[1],
    })
    seiva = (await dona('GET', `/api/w/${ws}`)).dados.agentes[0]
    teo = (await dona('POST', `/api/w/${ws}/agentes`, { nome: 'Teo', funcao: 'Dev' })).dados.agente
    await dona('PATCH', `/api/w/${ws}/agentes/${teo.id}`, { funcao: 'Dev e QA', instrucoes: 'Teste tudo.' })
    await dona('PATCH', `/api/w/${ws}`, { ajustes: { linguagem: 'tecnica' } })
    const h = (await dona('GET', `/api/w/${ws}/mudancas`)).dados
    expect(h.map((m: Json) => `${m.acao}:${m.alvoTipo}`)).toEqual([
      'alterar:workspace',
      'alterar:agente',
      'criar:agente',
      'criar:convite',
    ])
    expect(h[1].antes).toEqual({ funcao: 'Dev', instrucoes: '' })
    // desfazer a função do Teo
    const d = await dona('POST', `/api/w/${ws}/mudancas/${h[1].id}/desfazer`)
    expect(d.status).toBe(200)
    const t = (await dona('GET', `/api/w/${ws}/agentes`)).dados.find((a: Json) => a.id === teo.id)
    expect(t.funcao).toBe('Dev')
    // desfazer de novo não vale; membro sem permissão não desfaz o ajuste do workspace
    expect((await dona('POST', `/api/w/${ws}/mudancas/${h[1].id}/desfazer`)).status).toBe(409)
    expect((await caio('POST', `/api/w/${ws}/mudancas/${h[0].id}/desfazer`)).status).toBe(403)
  })

  test('proposta: quem não pode não aplica; quem pode aplica tudo de uma vez, uma vez só', async () => {
    const p = banco.criaProposta({
      workspaceId: ws,
      agenteId: seiva.id,
      execucaoId: null,
      conversaId: null,
      titulo: 'Vendas',
      porque: 'falta quem cuide',
      itens: [
        { tipo: 'criar_agente', dados: { nome: 'Max', funcao: 'Vendas' } },
        { tipo: 'alterar_agente', agenteId: teo.id, dados: { pausado: true } },
      ],
    })
    expect((await caio('POST', `/api/w/${ws}/propostas/${p.id}/aplicar`)).status).toBe(403)
    expect((await dona('GET', `/api/w/${ws}`)).dados.propostas.map((x: Json) => x.id)).toEqual([p.id])
    const r = await dona('POST', `/api/w/${ws}/propostas/${p.id}/aplicar`)
    expect(r.status).toBe(200)
    expect(r.dados.estado).toBe('aplicada')
    const agentes = (await dona('GET', `/api/w/${ws}/agentes`)).dados
    expect(agentes.some((a: Json) => a.nome === 'Max')).toBe(true)
    expect(agentes.find((a: Json) => a.id === teo.id).pausado).toBe(true)
    const h = (await dona('GET', `/api/w/${ws}/mudancas`)).dados
    expect(h.filter((m: Json) => m.propostaId === p.id)).toHaveLength(2)
    expect((await dona('POST', `/api/w/${ws}/propostas/${p.id}/aplicar`)).status).toBe(409)
  })

  test('proposta com um item que não dá não aplica nenhum', async () => {
    const p = banco.criaProposta({
      workspaceId: ws,
      agenteId: seiva.id,
      execucaoId: null,
      conversaId: null,
      titulo: 'Dois Max',
      porque: '',
      itens: [
        { tipo: 'alterar_agente', agenteId: teo.id, dados: { funcao: 'Só QA' } },
        { tipo: 'criar_agente', dados: { nome: 'Max' } },
      ],
    })
    expect((await dona('POST', `/api/w/${ws}/propostas/${p.id}/aplicar`)).status).toBe(403)
    expect((await dona('GET', `/api/w/${ws}/agentes`)).dados.find((a: Json) => a.id === teo.id).funcao).toBe(
      'Dev',
    )
    expect((await dona('POST', `/api/w/${ws}/propostas/${p.id}/recusar`)).dados.estado).toBe('recusada')
  })

  test('proposta de equipe: cargo, setor e app; desfazer pede o que fazer pedia', async () => {
    const caioId = (await dona('GET', `/api/w/${ws}`)).dados.membros.find((m: Json) => m.nome === 'Caio').id
    const cx = banco.criaConexao({
      workspaceId: ws,
      app: 'mcp',
      nome: 'Velho',
      slug: 'velho',
      transporte: 'http',
      url: 'http://127.0.0.1:1',
      args: [],
      autenticacao: 'nenhuma',
    })
    const p = banco.criaProposta({
      workspaceId: ws,
      agenteId: seiva.id,
      execucaoId: null,
      conversaId: null,
      titulo: 'Organizar o time',
      porque: 'falta um cargo e sobra um app',
      itens: [
        { tipo: 'criar_cargo', dados: { nome: 'Financeiro', permissoes: ['custos.ver'] } },
        { tipo: 'criar_setor', dados: { nome: 'Produto' } },
        { tipo: 'alterar_pessoa', pessoaId: caioId, alvo: 'Caio', dados: { escopo: 'proprio' } },
        { tipo: 'apagar_conexao', conexaoId: cx.id, alvo: 'Velho' },
      ],
    })
    // quem não conecta apps nem organiza o time não aplica
    expect((await caio('POST', `/api/w/${ws}/propostas/${p.id}/aplicar`)).status).toBe(403)
    const r = await dona('POST', `/api/w/${ws}/propostas/${p.id}/aplicar`)
    expect(r.status).toBe(200)
    const painel = (await dona('GET', `/api/w/${ws}`)).dados
    expect(painel.cargosTime.map((c: Json) => c.nome)).toContain('Financeiro')
    expect(painel.setores.map((s: Json) => s.nome)).toContain('Produto')
    expect(painel.membros.find((m: Json) => m.id === caioId).escopo).toBe('proprio')
    expect(banco.conexao(cx.id)).toBeNull()
    const h = (await dona('GET', `/api/w/${ws}/mudancas`)).dados.filter((m: Json) => m.propostaId === p.id)
    expect(h.map((m: Json) => `${m.acao}:${m.alvoTipo}`).sort()).toEqual([
      'alterar:pessoa',
      'apagar:conexao',
      'criar:cargo',
      'criar:setor',
    ])
    const cargo = h.find((m: Json) => m.alvoTipo === 'cargo')
    const app2 = h.find((m: Json) => m.alvoTipo === 'conexao')
    // membro não desfaz o cargo; o app apagado não volta
    expect((await caio('POST', `/api/w/${ws}/mudancas/${cargo.id}/desfazer`)).status).toBe(403)
    expect((await dona('POST', `/api/w/${ws}/mudancas/${app2.id}/desfazer`)).status).toBe(409)
    expect((await dona('POST', `/api/w/${ws}/mudancas/${cargo.id}/desfazer`)).status).toBe(200)
    expect((await dona('GET', `/api/w/${ws}`)).dados.cargosTime.map((c: Json) => c.nome)).not.toContain(
      'Financeiro',
    )
  })
})

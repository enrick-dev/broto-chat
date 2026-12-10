import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { LIMITES_PADRAO, PERMISSOES_TODOS_PADRAO } from '@broto/tipos'
import { criaApp } from './app'
import { criaCifra } from './cifra'

const dir = mkdtempSync(join(tmpdir(), 'broto-equipe-'))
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
let caioId = ''
let seiva: Json
let bia: Json
let teo: Json

describe('equipe e governança', () => {
  test('time com uma dona, um membro e três agentes', async () => {
    const r = await dona('POST', '/api/conta/cadastro', {
      nome: 'Rita',
      email: 'rita@eq.com',
      senha: '12345678',
    })
    ws = r.dados.workspaces[0].id
    const cv = await dona('POST', `/api/w/${ws}/convites`, { email: 'caio@eq.com' })
    const token = cv.dados.link.split('/convite/')[1]
    const c = await caio('POST', '/api/conta/cadastro', {
      nome: 'Caio',
      email: 'caio@eq.com',
      senha: '12345678',
      convite: token,
    })
    caioId = c.dados.pessoa.id
    seiva = (await dona('GET', `/api/w/${ws}`)).dados.agentes[0]
    bia = (await dona('POST', `/api/w/${ws}/agentes`, { nome: 'Bia', funcao: 'QA' })).dados.agente
    teo = (await caio('POST', `/api/w/${ws}/agentes`, { nome: 'Teo', funcao: 'Dev' })).dados.agente
    expect(teo.responsavelId).toBe(caioId)
    expect(teo.criadoPor).toBe(caioId)
    const painel = (await caio('GET', `/api/w/${ws}`)).dados
    expect(painel.permissoes).toContain('agentes.criar')
    expect(painel.permissoes).not.toContain('equipe.organizar')
  })

  test('setores: membro não cria; supervisor faz o setor responder a ele; apagar solta os agentes', async () => {
    expect((await caio('POST', `/api/w/${ws}/setores`, { nome: 'Tecnologia' })).status).toBe(403)
    const s = await dona('POST', `/api/w/${ws}/setores`, { nome: 'Tecnologia', agentes: [bia.id, teo.id] })
    expect(s.status).toBe(201)
    expect(s.dados.responsavelId).not.toBeNull()
    expect((await dona('POST', `/api/w/${ws}/setores`, { nome: 'tecnologia' })).status).toBe(409)
    const sup = await dona('PATCH', `/api/w/${ws}/setores/${s.dados.id}`, {
      supervisorId: bia.id,
      substitutoId: caioId,
    })
    expect(sup.dados.supervisorId).toBe(bia.id)
    const agentes = (await dona('GET', `/api/w/${ws}/agentes`)).dados
    expect(agentes.find((a: Json) => a.id === teo.id).respondeA).toBe(bia.id)
    expect(agentes.find((a: Json) => a.id === bia.id).respondeA).toBeNull()
    // substituto do setor pode mudar o setor dele
    expect((await caio('PATCH', `/api/w/${ws}/setores/${s.dados.id}`, { cor: 'vert' })).status).toBe(200)
    // tirar o supervisor solta quem respondia a ele
    await dona('PATCH', `/api/w/${ws}/setores/${s.dados.id}`, { supervisorId: null })
    const depois = (await dona('GET', `/api/w/${ws}/agentes`)).dados
    expect(depois.find((a: Json) => a.id === teo.id).respondeA).toBeNull()
    expect((await dona('DELETE', `/api/w/${ws}/setores/${s.dados.id}`)).status).toBe(200)
    expect((await dona('GET', `/api/w/${ws}/agentes`)).dados.every((a: Json) => a.setorId === null)).toBe(
      true,
    )
  })

  test('a quem responde não fecha ciclo', async () => {
    expect((await dona('PATCH', `/api/w/${ws}/agentes/${bia.id}`, { respondeA: seiva.id })).status).toBe(200)
    expect((await dona('PATCH', `/api/w/${ws}/agentes/${seiva.id}`, { respondeA: bia.id })).status).toBe(409)
    expect((await dona('PATCH', `/api/w/${ws}/agentes/${seiva.id}`, { respondeA: seiva.id })).status).toBe(
      409,
    )
  })

  test('em lote: muda o que pode e devolve quem ficou como estava', async () => {
    const s = (await dona('POST', `/api/w/${ws}/setores`, { nome: 'Vendas' })).dados
    const r = await caio('POST', `/api/w/${ws}/agentes/lote`, {
      itens: [
        { id: teo.id, setorId: s.id },
        { id: bia.id, setorId: s.id },
      ],
    })
    expect(r.dados.feitos.map((a: Json) => a.nome)).toEqual(['Teo'])
    expect(r.dados.recusados.map((a: Json) => a.nome)).toEqual(['Bia'])
    // membro não edita o agente dos outros
    expect((await caio('PATCH', `/api/w/${ws}/agentes/${bia.id}`, { funcao: 'x' })).status).toBe(403)
  })

  test('cargos do time somam permissões; ninguém dá o que não tem', async () => {
    const ct = await dona('POST', `/api/w/${ws}/cargos`, {
      nome: 'Líder',
      permissoes: ['equipe.organizar', 'agentes.aprovar'],
    })
    expect(ct.status).toBe(201)
    expect((await dona('POST', `/api/w/${ws}/cargos`, { nome: 'admin' })).status).toBe(409)
    expect((await caio('POST', `/api/w/${ws}/cargos`, { nome: 'X' })).status).toBe(403)
    await dona('PATCH', `/api/w/${ws}/membros/${caioId}`, { cargos: [ct.dados.id] })
    const painel = (await caio('GET', `/api/w/${ws}`)).dados
    expect(painel.permissoes).toContain('equipe.organizar')
    expect((await caio('POST', `/api/w/${ws}/setores`, { nome: 'Suporte' })).status).toBe(201)
    // tirar "Todos criam agentes" vale na hora
    await dona('PATCH', `/api/w/${ws}`, {
      ajustes: { permissoesTodos: ['conversas.enviar', 'agentes.conversar'] },
    })
    expect((await caio('POST', `/api/w/${ws}/agentes`, { nome: 'Zeca' })).status).toBe(403)
    await dona('DELETE', `/api/w/${ws}/cargos/${ct.dados.id}`)
    expect((await caio('GET', `/api/w/${ws}`)).dados.permissoes).not.toContain('equipe.organizar')
    await dona('PATCH', `/api/w/${ws}`, { ajustes: { permissoesTodos: PERMISSOES_TODOS_PADRAO } })
  })

  test('exceções no canal: negar mensagens e chamar agentes', async () => {
    const geral = (await dona('POST', `/api/w/${ws}/conversas`, { nome: 'sala' })).dados
    const neg = await dona('PATCH', `/api/w/${ws}/conversas/${geral.id}`, {
      permissoes: [{ alvo: `pessoa:${caioId}`, chamar: 'negar' }],
    })
    expect(neg.status).toBe(200)
    expect((await caio('POST', `/api/w/${ws}/conversas/${geral.id}/mensagens`, { texto: 'oi' })).status).toBe(
      201,
    )
    expect(
      (await caio('POST', `/api/w/${ws}/conversas/${geral.id}/mensagens`, { texto: '@Bia oi' })).status,
    ).toBe(403)
    await dona('PATCH', `/api/w/${ws}/conversas/${geral.id}`, {
      permissoes: [{ alvo: 'todos', enviar: 'negar' }],
    })
    expect((await caio('POST', `/api/w/${ws}/conversas/${geral.id}/mensagens`, { texto: 'oi' })).status).toBe(
      403,
    )
    // membro não mexe nas permissões do canal
    expect((await caio('PATCH', `/api/w/${ws}/conversas/${geral.id}`, { permissoes: [] })).status).toBe(403)
    await dona('PATCH', `/api/w/${ws}/conversas/${geral.id}`, { permissoes: [] })
  })

  test('quem fala com o agente', async () => {
    await dona('PATCH', `/api/w/${ws}/agentes/${bia.id}`, {
      quemFala: { todos: false, cargos: [], pessoas: [] },
    })
    expect((await caio('POST', `/api/w/${ws}/agentes/${bia.id}/conversa`)).status).toBe(403)
    await dona('PATCH', `/api/w/${ws}/agentes/${bia.id}`, {
      quemFala: { todos: false, cargos: [], pessoas: [caioId] },
    })
    expect((await caio('POST', `/api/w/${ws}/agentes/${bia.id}/conversa`)).status).toBe(200)
  })

  test('limite por pessoa para o trabalho novo e avisa', () => {
    const w = banco.workspace(ws)
    if (!w) throw new Error('sem workspace')
    const caro = banco.criaAgente(ws, {
      nome: 'Caro',
      funcao: '',
      cor: 'ouro',
      instrucoes: '',
      provedor: 'anthropic',
      modelo: 'claude-opus-5-5',
      responsavelId: caioId,
    })
    const e = banco.criaExecucao({ workspaceId: ws, agenteId: caro.id, pedido: 'x' })
    expect(e.pessoaId).toBe(caioId)
    banco.atualizaExecucao(e.id, { estado: 'pronta', tokens: { entrada: 1_000_000, saida: 0 } })
    expect(app.motor.gastoDaPessoa(w, caioId)).toBeCloseTo(4)
    banco.atualizaWorkspace(ws, { ajustes: { limites: { ...LIMITES_PADRAO, padrao: 3 } } })
    const w2 = banco.workspace(ws)
    if (!w2) throw new Error('sem workspace')
    expect(app.motor.bloqueio(caro, w2, caioId)).toContain('limite')
    // dono não tem limite; só avisar não para
    expect(
      app.motor.bloqueio(caro, w2, banco.membros(ws).find((m) => m.cargo === 'dono')?.id ?? null),
    ).toBeNull()
    banco.atualizaWorkspace(ws, {
      ajustes: { limites: { ...LIMITES_PADRAO, padrao: 3, noLimite: 'avisar' } },
    })
    expect(app.motor.bloqueio(caro, banco.workspace(ws) as never, caioId)).toBeNull()
    expect(banco.eventos(ws, 50, { tipo: 'limite.pessoa' }).length).toBeGreaterThan(0)
  })

  test('uso por pessoa: membro vê só a própria linha; dona vê todos', async () => {
    const meu = (await caio('GET', `/api/w/${ws}/equipe/uso`)).dados
    expect(meu.todos).toBe(false)
    expect(meu.pessoas.map((p: Json) => p.pessoaId)).toEqual([caioId])
    expect(meu.pessoas[0].gasto).toBeCloseTo(4)
    expect(meu.pessoas[0].limite).toBe(3)
    const tudo = (await dona('GET', `/api/w/${ws}/equipe/uso`)).dados
    expect(tudo.pessoas.length).toBe(2)
    expect((await caio('GET', `/api/w/${ws}/uso`)).status).toBe(403)
    expect((await caio('GET', `/api/w/${ws}/auditoria`)).status).toBe(403)
  })

  test('mapa: mover agente entre canais', async () => {
    const painel = (await dona('GET', `/api/w/${ws}`)).dados
    const geral = painel.conversas.find((c: Json) => c.tipo === 'canal')
    const novo = (await dona('POST', `/api/w/${ws}/conversas`, { nome: 'pr-review' })).dados
    await dona('POST', `/api/w/${ws}/equipe/mapa/mover`, { agenteId: bia.id, de: null, para: geral.id })
    await dona('POST', `/api/w/${ws}/equipe/mapa/mover`, { agenteId: bia.id, de: geral.id, para: novo.id })
    const mapa = (await dona('GET', `/api/w/${ws}/equipe/mapa`)).dados
    expect(mapa.canais.find((c: Json) => c.id === novo.id).agentes).toContain(bia.id)
    expect(mapa.canais.find((c: Json) => c.id === geral.id).agentes).not.toContain(bia.id)
    // membro não mexe no agente dos outros
    const r = await caio('POST', `/api/w/${ws}/equipe/mapa/mover`, {
      agenteId: bia.id,
      de: null,
      para: geral.id,
    })
    expect(r.status).toBe(403)
  })
})

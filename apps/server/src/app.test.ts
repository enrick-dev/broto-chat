import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { config, VERSAO, VERSAO_MINIMA_APP } from '@broto/config'
import { Banco } from '@broto/db'
import { criaApp } from './app'
import { criaCifra } from './cifra'

const dir = mkdtempSync(join(tmpdir(), 'broto-srv-'))
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', CONEXOES_STDIO: 'ligado' })
let app: ReturnType<typeof criaApp>
let cookie = ''
let ws = ''
const banco = new Banco()

beforeAll(async () => {
  app = criaApp({ config: cfg, db: banco, cifra: await criaCifra('x'.repeat(32)) })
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
    const r = await pede('GET', '/api/health')
    expect(r.status).toBe(200)
    expect(r.dados.versao).toBe(VERSAO)
    expect(r.dados.versaoMinimaApp).toBe(VERSAO_MINIMA_APP)
    expect(typeof r.dados.publico).toBe('string')
  })

  test('cadastro cria workspace, #geral e a Seiva', async () => {
    const r = await pede('POST', '/api/conta/cadastro', {
      nome: 'Ana Souza',
      email: 'ana@ex.com',
      senha: '12345678',
    })
    expect(r.status).toBe(201)
    ws = r.dados.workspaces[0].id
    const w = await pede('GET', `/api/w/${ws}`)
    expect(w.dados.agentes[0].nome).toBe('Seiva')
    expect(w.dados.conversas.map((c: { nome: string }) => c.nome).sort()).toEqual(['Seiva', 'geral'])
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
    const seiva = w.dados.agentes[0]
    await pede('PATCH', `/api/w/${ws}/agentes/${seiva.id}`, {
      acessos: { ...seiva.acessos, comandos: 'escrever' },
    })
    const geral = w.dados.conversas.find((c: { nome: string }) => c.nome === 'geral')
    await pede('POST', `/api/w/${ws}/conversas/${geral.id}/mensagens`, {
      texto: '@Seiva rode `echo oi-canal`',
    })
    await app.motor.ocioso()
    const [ap] = (await pede('GET', `/api/w/${ws}/aprovacoes?estado=pendente`)).dados
    expect(ap.ferramenta).toBe('rodar_comando')
    const r = await pede('POST', `/api/w/${ws}/aprovacoes/${ap.id}`, { decisao: 'aprovada', sempre: true })
    expect(r.status).toBe(200)
    await app.motor.ocioso()
    const ms = (await pede('GET', `/api/w/${ws}/conversas/${geral.id}/mensagens`)).dados
    expect(ms.at(-1).texto).toContain('oi-canal')
    const agente = (await pede('GET', `/api/w/${ws}/agentes/${seiva.id}`)).dados.agente
    expect(agente.sempreAprovado).toContain('rodar_comando')
  })

  test('o agente pede uma chave, a pessoa guarda no cartão e ele continua sem ver o valor', async () => {
    const w = await pede('GET', `/api/w/${ws}`)
    const dm = w.dados.conversas.find((c: { tipo: string }) => c.tipo === 'direta')
    await pede('POST', `/api/w/${ws}/conversas/${dm.id}/mensagens`, { texto: 'peça a chave STRIPE_KEY' })
    await app.motor.ocioso()
    const [ap] = (await pede('GET', `/api/w/${ws}/aprovacoes?estado=pendente`)).dados
    expect(ap.ferramenta).toBe('cofre_pedir')
    const sem = await pede('POST', `/api/w/${ws}/aprovacoes/${ap.id}`, { decisao: 'aprovada' })
    expect(sem.status).toBe(400)
    const r = await pede('POST', `/api/w/${ws}/aprovacoes/${ap.id}`, {
      decisao: 'aprovada',
      valor: 'sk_123segredo',
    })
    expect(r.status).toBe(200)
    await app.motor.ocioso()
    const item = (await pede('GET', `/api/w/${ws}/cofre`)).dados.find(
      (i: { nome: string }) => i.nome === 'STRIPE_KEY',
    )
    expect(item.agentes).toEqual([w.dados.agentes[0].id])
    const ms = (await pede('GET', `/api/w/${ws}/conversas/${dm.id}/mensagens`)).dados
    expect(ms.at(-1).texto).toContain('STRIPE_KEY')
    expect(JSON.stringify(ms)).not.toContain('sk_123segredo')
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

  test('habilidades: criar, chamar com barra e apagar', async () => {
    const lista = await pede('GET', `/api/w/${ws}/habilidades`)
    expect(lista.dados.map((h: { nome: string }) => h.nome)).toContain('ata')
    const r = await pede('POST', `/api/w/${ws}/habilidades`, {
      nome: 'Resumo Diário!',
      titulo: 'Resumo diário',
      instrucao: 'Três linhas.',
    })
    expect(r.status).toBe(201)
    expect(r.dados.nome).toBe('resumo-diario')
    expect(
      (await pede('POST', `/api/w/${ws}/habilidades`, { nome: 'resumo diario', titulo: 'x', instrucao: 'y' }))
        .status,
    ).toBe(409)
    const painel = await pede('GET', `/api/w/${ws}`)
    const dm = painel.dados.conversas.find((c: { nome: string }) => c.nome === 'Seiva')
    await pede('POST', `/api/w/${ws}/conversas/${dm.id}/mensagens`, { texto: '/resumo-diario de hoje' })
    await app.motor.ocioso()
    const ex = await pede('GET', `/api/w/${ws}/execucoes`)
    expect(ex.dados[0].pedido).toContain('Três linhas.')
    expect(
      (await pede('GET', `/api/w/${ws}/habilidades`)).dados.find((h: { id: string }) => h.id === r.dados.id)
        .usos,
    ).toBe(1)
    expect((await pede('DELETE', `/api/w/${ws}/habilidades/${r.dados.id}`)).status).toBe(200)
  })

  test('memória: pessoa escreve, edita e apaga', async () => {
    const painel = await pede('GET', `/api/w/${ws}`)
    const seiva = painel.dados.agentes[0]
    expect(painel.dados.workspace.ajustes.principalId).toBe(seiva.id)
    const m = await pede('POST', `/api/w/${ws}/agentes/${seiva.id}/memorias`, {
      texto: 'Prefere respostas curtas',
    })
    expect(m.status).toBe(201)
    await pede('PATCH', `/api/w/${ws}/memorias/${m.dados.id}`, { texto: 'Prefere respostas bem curtas' })
    const l = await pede('GET', `/api/w/${ws}/agentes/${seiva.id}/memorias`)
    expect(l.dados.map((x: { texto: string }) => x.texto)).toContain('Prefere respostas bem curtas')
    expect((await pede('DELETE', `/api/w/${ws}/memorias/${m.dados.id}`)).status).toBe(200)
  })

  test('/api inexistente é 404 em JSON', async () => {
    const r = await app.app.request('/api/nao-existe')
    expect(r.status).toBe(404)
    expect(((await r.json()) as { erro: string }).erro).toBe('Não encontrado.')
  })

  test('rotina por webhook dispara com o segredo do endereço', async () => {
    const painel = await pede('GET', `/api/w/${ws}`)
    const seiva = painel.dados.agentes[0]
    const r = await pede('POST', `/api/w/${ws}/rotinas`, {
      agenteId: seiva.id,
      nome: 'Novo pedido',
      gatilho: 'webhook',
      instrucao: 'Resuma o pedido recebido',
    })
    expect(r.status).toBe(201)
    expect(r.dados.token).toBeTruthy()
    expect(r.dados.descricao).toBe('quando chamarem o endereço')
    expect((await pede('POST', '/api/gatilho/errado')).status).toBe(404)
    const g = await app.app.request(`/api/gatilho/${r.dados.token}`, { method: 'POST', body: 'pedido #42' })
    expect(g.status).toBe(202)
    await app.motor.ocioso()
    const ex = await pede('GET', `/api/w/${ws}/execucoes`)
    expect(ex.dados[0].pedido).toContain('pedido #42')
  })

  test('biblioteca fixa entregas e uso diário', async () => {
    const e = await pede('GET', `/api/w/${ws}/entregas`)
    if (e.dados[0]) {
      const f = await pede('POST', `/api/w/${ws}/entregas/${e.dados[0].id}/fixar`, { fixada: true })
      expect(f.dados.fixada).toBe(true)
    }
    const u = await pede('GET', `/api/w/${ws}/uso/diario?dias=7`)
    expect(Array.isArray(u.dados)).toBe(true)
    expect(u.dados[0]?.dia).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  test('conexões: MCP local liga, dá acesso aos agentes, desliga e sai', async () => {
    const servidor = join(import.meta.dir, '../../../packages/motor/src/teste/servidor-stdio.ts')
    const http = await pede('POST', `/api/w/${ws}/conexoes`, {
      app: 'mcp',
      nome: 'X',
      url: 'http://exemplo.com/mcp',
    })
    expect(http.status).toBe(400)
    const r = await pede('POST', `/api/w/${ws}/conexoes`, {
      app: 'mcp',
      nome: 'Eco local',
      transporte: 'stdio',
      url: process.execPath,
      args: [servidor],
    })
    expect(r.status).toBe(201)
    expect(r.dados.conexao.estado).toBe('ligada')
    expect(r.dados.conexao.slug).toBe('eco_local')
    expect(r.dados.conexao.ferramentas.map((f: { nome: string }) => f.nome)).toEqual(['eco'])
    const id = r.dados.conexao.id
    const painel = await pede('GET', `/api/w/${ws}`)
    expect(painel.dados.agentes[0].acessos[`app:${id}`]).toBe('escrever')
    const off = await pede('PATCH', `/api/w/${ws}/conexoes/${id}`, { ligada: false })
    expect(off.dados.estado).toBe('desligada')
    expect((await pede('GET', '/api/oauth/retorno?state=nada&code=x')).status).toBe(400)
    expect((await pede('DELETE', `/api/w/${ws}/conexoes/${id}`)).status).toBe(200)
    const depois = await pede('GET', `/api/w/${ws}`)
    expect(`app:${id}` in depois.dados.agentes[0].acessos).toBe(false)
    await app.apps.encerra()
  }, 20_000)

  test('wiki: cria, renomeia sem conflito, fixa e apaga', async () => {
    const a = await pede('POST', `/api/w/${ws}/wiki`, { titulo: 'Guia de estilo', corpo: '# Oi' })
    expect(a.status).toBe(201)
    expect(a.dados.slug).toBe('guia-de-estilo')
    const b = await pede('POST', `/api/w/${ws}/wiki`, { titulo: 'Guia de estilo', corpo: '' })
    expect(b.dados.slug).toBe('guia-de-estilo-2')
    const conflito = await pede('PATCH', `/api/w/${ws}/wiki/${b.dados.id}`, { slug: 'guia-de-estilo' })
    expect(conflito.status).toBe(409)
    const fixa = await pede('PATCH', `/api/w/${ws}/wiki/${b.dados.id}`, { fixada: true })
    expect(fixa.dados.fixada).toBe(true)
    const lista = (await pede('GET', `/api/w/${ws}/wiki`)).dados
    expect(lista[0].id).toBe(b.dados.id)
    expect((await pede('DELETE', `/api/w/${ws}/wiki/${a.dados.id}`)).status).toBe(200)
    expect((await pede('GET', `/api/w/${ws}/wiki/${a.dados.id}`)).status).toBe(404)
  })

  test('caixa: menção e aprovação aparecem; vista e arquivada valem', async () => {
    const w = await pede('GET', `/api/w/${ws}`)
    const geral = w.dados.conversas.find((c: { nome: string }) => c.nome === 'geral')
    const seiva = w.dados.agentes[0]
    // uma menção vinda de um agente, como o motor faria
    banco.criaMensagem({
      conversaId: geral.id,
      autorTipo: 'agente',
      autorId: seiva.id,
      texto: '@Ana pode olhar?',
    })
    const cx = (await pede('GET', `/api/w/${ws}/caixa`)).dados
    const mencao = cx.itens.find((i: { tipo: string }) => i.tipo === 'mencao')
    expect(mencao?.autor).toBe(seiva.nome)
    expect(cx.vistaEm).toBe(0)
    const vista = (await pede('POST', `/api/w/${ws}/caixa/vista`)).dados
    expect(vista.vistaEm).toBeGreaterThan(0)
    const arq = (await pede('POST', `/api/w/${ws}/caixa/arquiva`, { chaves: [mencao.chave] })).dados
    expect(arq.itens.some((i: { chave: string }) => i.chave === mencao.chave)).toBe(false)
  })
})

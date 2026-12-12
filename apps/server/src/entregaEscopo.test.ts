import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { pastaDoAgente } from '@broto/motor'
import type { Aviso } from '@broto/tipos'
import { criaApp } from './app'
import { avisoVisivel, entregaVisivel, type VisaoDoAviso } from './avisoVisivel'
import { criaCifra } from './cifra'

const dir = mkdtempSync(join(tmpdir(), 'broto-entrega-escopo-'))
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

/** Uma entrega com arquivo de verdade na pasta do agente. */
const entrega = (ws: string, agenteId: string, execucaoId: string | null, titulo: string) => {
  const pasta = pastaDoAgente(cfg.DATA_DIR, agenteId)
  mkdirSync(pasta, { recursive: true })
  const caminho = `${titulo}.txt`
  writeFileSync(join(pasta, caminho), `conteudo de ${titulo}`)
  return banco.criaEntrega({
    workspaceId: ws,
    agenteId,
    execucaoId,
    titulo,
    formato: 'txt',
    caminho,
    tamanho: 10,
  })
}

describe('entregas e parar execução respeitam escopo e conversa (#675)', () => {
  const ana = navegador()
  const bia = navegador()
  let ws = ''
  let biaId = ''
  let agenteId = ''
  let dmAnaId = ''

  beforeAll(async () => {
    ws = (await ana('POST', '/api/conta/cadastro', { nome: 'Ana', email: 'ana@acme.com', senha: '12345678' }))
      .dados.workspaces[0].id
    const cv = await ana('POST', `/api/w/${ws}/convites`, { email: 'bia@acme.com' })
    biaId = (
      await bia('POST', '/api/conta/cadastro', {
        nome: 'Bia',
        email: 'bia@acme.com',
        senha: '12345678',
        convite: cv.dados.link.split('/convite/')[1],
      })
    ).dados.pessoa.id
    const estado = (await ana('GET', `/api/w/${ws}`)).dados
    const dm = estado.conversas.find((c: Json) => c.tipo !== 'canal')
    dmAnaId = dm.id
    agenteId = dm.agenteId ?? estado.agentes[0].id
    // a Bia vê o agente: sem a regra da conversa, veria tudo
    expect((await bia('GET', `/api/w/${ws}`)).dados.agentes.some((a: Json) => a.id === agenteId)).toBe(true)
  })

  test('arquivo, fixar e listas: entrega da DM da Ana não chega à Bia', async () => {
    const e = banco.criaExecucao({ workspaceId: ws, agenteId, conversaId: dmAnaId, pedido: 'p' })
    const doc = entrega(ws, agenteId, e.id, 'RELATORIO-DA-ANA')
    const solta = entrega(ws, agenteId, null, 'ENTREGA-DE-ROTINA')

    expect((await bia('GET', `/api/w/${ws}/entregas/${doc.id}/arquivo`)).status).toBe(404)
    expect((await bia('POST', `/api/w/${ws}/entregas/${doc.id}/fixar`, { fixada: true })).status).toBe(404)
    expect(banco.entrega(doc.id)?.fixada).toBe(false)
    const listasBia = JSON.stringify([
      (await bia('GET', `/api/w/${ws}/entregas`)).dados,
      (await bia('GET', `/api/w/${ws}/inicio`)).dados.entregas,
      (await bia('GET', `/api/w/${ws}/caixa`)).dados,
    ])
    expect(listasBia).not.toContain('RELATORIO-DA-ANA')
    expect(listasBia).toContain('ENTREGA-DE-ROTINA')
    // sem conversa (rotina, tarefa), quem vê o agente baixa
    expect((await bia('GET', `/api/w/${ws}/entregas/${solta.id}/arquivo`)).status).toBe(200)

    // a Ana participa: baixa, fixa e vê na lista
    const r = await ana('GET', `/api/w/${ws}/entregas/${doc.id}/arquivo`)
    expect(r.status).toBe(200)
    expect((await ana('POST', `/api/w/${ws}/entregas/${doc.id}/fixar`, { fixada: true })).status).toBe(200)
    expect(JSON.stringify((await ana('GET', `/api/w/${ws}/entregas`)).dados)).toContain('RELATORIO-DA-ANA')
  })

  test('quem decide os pedidos do agente baixa a entrega de uma DM alheia', async () => {
    // DM da Bia com o agente; a Ana não participa, mas é dona e decide os pedidos
    const dmBia = banco.criaConversa(ws, 'direta', 'bia', [
      { tipo: 'pessoa', id: biaId },
      { tipo: 'agente', id: agenteId },
    ])
    const e = banco.criaExecucao({ workspaceId: ws, agenteId, conversaId: dmBia.id, pedido: 'p' })
    const doc = entrega(ws, agenteId, e.id, 'DA-BIA')
    expect((await ana('GET', `/api/w/${ws}/entregas/${doc.id}/arquivo`)).status).toBe(200)
    expect((await bia('GET', `/api/w/${ws}/entregas/${doc.id}/arquivo`)).status).toBe(200)
  })

  test('execução apagada: a entrega fica só para quem decide os pedidos', async () => {
    // entrega não tem chave estrangeira para a execução; sem ela, não dá para saber a conversa
    const doc = entrega(ws, agenteId, 'execucao-que-sumiu', 'SEM-EXECUCAO')
    expect((await bia('GET', `/api/w/${ws}/entregas/${doc.id}/arquivo`)).status).toBe(404)
    expect((await bia('POST', `/api/w/${ws}/entregas/${doc.id}/fixar`, { fixada: true })).status).toBe(404)
    const listasBia = JSON.stringify([
      (await bia('GET', `/api/w/${ws}/entregas`)).dados,
      (await bia('GET', `/api/w/${ws}/caixa`)).dados,
    ])
    expect(listasBia).not.toContain('SEM-EXECUCAO')
    // a Ana é dona do agente e decide os pedidos dele
    expect((await ana('GET', `/api/w/${ws}/entregas/${doc.id}/arquivo`)).status).toBe(200)
  })

  test('parar execução da DM alheia dá 404; quem participa para', async () => {
    const e = banco.criaExecucao({ workspaceId: ws, agenteId, conversaId: dmAnaId, pedido: 'p' })
    expect((await bia('POST', `/api/w/${ws}/execucoes/${e.id}/parar`)).status).toBe(404)
    expect(banco.execucao(e.id)?.estado).not.toBe('cancelada')
    expect((await ana('POST', `/api/w/${ws}/execucoes/${e.id}/parar`)).status).toBeLessThan(300)
  })

  test('agente fora do escopo: arquivo, fixar e parar dão 404', async () => {
    const setor = await ana('POST', `/api/w/${ws}/setores`, { nome: 'Financeiro' })
    const novo = await ana('POST', `/api/w/${ws}/agentes`, {
      nome: 'Fausto',
      funcao: 'contas',
      setorId: setor.dados.id,
    })
    const fausto: string = (novo.dados.agente ?? novo.dados).id
    expect(
      (await ana('PATCH', `/api/w/${ws}/membros/${biaId}`, { escopo: 'setores', setores: [] })).status,
    ).toBeLessThan(300)
    const doc = entrega(ws, fausto, null, 'CONTAS-DO-MES')
    const e = banco.criaExecucao({ workspaceId: ws, agenteId: fausto, conversaId: null, pedido: 'p' })
    expect((await bia('GET', `/api/w/${ws}/entregas/${doc.id}/arquivo`)).status).toBe(404)
    expect((await bia('POST', `/api/w/${ws}/entregas/${doc.id}/fixar`, { fixada: true })).status).toBe(404)
    expect((await bia('POST', `/api/w/${ws}/execucoes/${e.id}/parar`)).status).toBe(404)
    expect(JSON.stringify((await bia('GET', `/api/w/${ws}/entregas`)).dados)).not.toContain('CONTAS-DO-MES')
  })
})

describe('entregaVisivel e o aviso de entrega no /eventos (#675)', () => {
  const v: VisaoDoAviso = {
    pessoaId: 'p',
    tudo: false,
    ve: (id) => id === 'ag-meu',
    setores: new Set(),
    auditoria: false,
    decide: () => false,
  }
  const participa = (id: string) => id === 'conv-minha'
  const execucoes: Record<string, string | null> = {
    'ex-minha': 'conv-minha',
    'ex-alheia': 'conv-alheia',
    'ex-rotina': null,
  }
  // undefined: a execução foi apagada
  const conversaDe = (id: string) => (id in execucoes ? execucoes[id] : undefined)
  const ent = (agenteId: string, execucaoId: string | null) => ({ agenteId, execucaoId })

  test('execução apagada: só quem decide', () => {
    expect(entregaVisivel(ent('ag-meu', 'ex-apagada'), v, participa, conversaDe)).toBe(false)
    expect(
      entregaVisivel(ent('ag-meu', 'ex-apagada'), { ...v, decide: () => true }, participa, conversaDe),
    ).toBe(true)
    expect(entregaVisivel(ent('ag-meu', 'ex-rotina'), v, participa, conversaDe)).toBe(true)
  })

  test('regra', () => {
    expect(entregaVisivel(ent('ag-meu', 'ex-minha'), v, participa, conversaDe)).toBe(true)
    expect(entregaVisivel(ent('ag-meu', null), v, participa, conversaDe)).toBe(true)
    expect(entregaVisivel(ent('ag-meu', 'ex-alheia'), v, participa, conversaDe)).toBe(false)
    expect(entregaVisivel(ent('ag-outro', null), v, participa, conversaDe)).toBe(false)
    expect(
      entregaVisivel(ent('ag-meu', 'ex-alheia'), { ...v, decide: () => true }, participa, conversaDe),
    ).toBe(true)
  })

  test('aviso de entrega de conversa alheia não passa', () => {
    const aviso = (execucaoId: string | null): Aviso => ({
      tipo: 'entrega',
      entrega: {
        id: 'e1',
        workspaceId: 'w',
        agenteId: 'ag-meu',
        execucaoId,
        titulo: 'T',
        formato: 'txt',
        caminho: 'a.txt',
        tamanho: 1,
        fixada: false,
        criadoEm: 0,
      },
    })
    expect(avisoVisivel(aviso('ex-alheia'), v, participa, conversaDe)).toBeNull()
    expect(avisoVisivel(aviso('ex-minha'), v, participa, conversaDe)).not.toBeNull()
    expect(avisoVisivel(aviso(null), v, participa, conversaDe)).not.toBeNull()
  })
})

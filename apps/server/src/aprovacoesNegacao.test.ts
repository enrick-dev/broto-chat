import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { criaApp } from './app'
import { criaCifra } from './cifra'

const dir = mkdtempSync(join(tmpdir(), 'broto-aprov-neg-'))
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' })
let app: ReturnType<typeof criaApp>
const banco = new Banco()

beforeAll(async () => {
  app = criaApp({ config: cfg, db: banco, cifra: await criaCifra('y'.repeat(32)) })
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
const membro = navegador()
const fora = navegador()
let ws = ''
let outroWs = ''

/** Faz a Seiva pedir um ok (rodar comando) e devolve a aprovação pendente. */
const geraPedido = async (texto: string) => {
  const w = await dona('GET', `/api/w/${ws}`)
  const geral = w.dados.conversas.find((c: { nome: string }) => c.nome === 'geral')
  await dona('POST', `/api/w/${ws}/conversas/${geral.id}/mensagens`, { texto })
  await app.motor.ocioso()
  const pend = (await dona('GET', `/api/w/${ws}/aprovacoes?estado=pendente`)).dados
  return pend.at(-1)
}

describe('aprovações: casos de negação', () => {
  beforeAll(async () => {
    const r = await dona('POST', '/api/conta/cadastro', {
      nome: 'Rita',
      email: 'rita@ap.com',
      senha: '12345678',
    })
    ws = r.dados.workspaces[0].id
    const w = await dona('GET', `/api/w/${ws}`)
    const seiva = w.dados.agentes[0]
    await dona('PATCH', `/api/w/${ws}/agentes/${seiva.id}`, {
      acessos: { ...seiva.acessos, comandos: 'escrever' },
    })
    const cv = await dona('POST', `/api/w/${ws}/convites`, { email: 'beto@ap.com' })
    const token = String(cv.dados.link ?? cv.dados.url ?? '').split('/convite/')[1] ?? cv.dados.token
    await membro('POST', '/api/conta/cadastro', { nome: 'Beto', email: 'beto@ap.com', senha: '12345678' })
    await membro('POST', `/api/convite/${token}/aceitar`)
    const o = await fora('POST', '/api/conta/cadastro', {
      nome: 'Caio',
      email: 'caio@ap.com',
      senha: '12345678',
    })
    outroWs = o.dados.workspaces[0].id
  })

  test('membro sem permissão não decide o pedido de um agente que não cuida', async () => {
    const ap = await geraPedido('@Seiva rode `echo negado-1`')
    expect(ap?.estado).toBe('pendente')
    const r = await membro('POST', `/api/w/${ws}/aprovacoes/${ap.id}`, { decisao: 'aprovada' })
    expect(r.status).toBe(403)
    const r2 = await membro('POST', `/api/w/${ws}/aprovacoes/${ap.id}`, { decisao: 'recusada' })
    expect(r2.status).toBe(403)
    const de = (await dona('GET', `/api/w/${ws}/aprovacoes?estado=pendente`)).dados.find(
      (a: { id: string }) => a.id === ap.id,
    )
    expect(de?.estado).toBe('pendente')
  })

  test('de fora do workspace: nem decide nem lê', async () => {
    const ap = await geraPedido('@Seiva rode `echo negado-2`')
    const d = await fora('POST', `/api/w/${ws}/aprovacoes/${ap.id}`, { decisao: 'aprovada' })
    expect([401, 403, 404]).toContain(d.status)
    const l = await fora('GET', `/api/w/${ws}/aprovacoes`)
    expect([401, 403, 404]).toContain(l.status)
    // a aprovação de um workspace não vale por outro workspace
    const cruzado = await fora('POST', `/api/w/${outroWs}/aprovacoes/${ap.id}`, { decisao: 'aprovada' })
    expect(cruzado.status).toBeGreaterThanOrEqual(400)
    const de = (await dona('GET', `/api/w/${ws}/aprovacoes?estado=pendente`)).dados.find(
      (a: { id: string }) => a.id === ap.id,
    )
    expect(de?.estado).toBe('pendente')
  })

  test('sem sessão, 401', async () => {
    const anonimo = navegador()
    const ap = (await dona('GET', `/api/w/${ws}/aprovacoes?estado=pendente`)).dados[0]
    const r = await anonimo('POST', `/api/w/${ws}/aprovacoes/${ap.id}`, { decisao: 'aprovada' })
    expect(r.status).toBe(401)
  })

  test('corpo inválido e aprovação inexistente', async () => {
    const ap = (await dona('GET', `/api/w/${ws}/aprovacoes?estado=pendente`)).dados[0]
    const ruim = await dona('POST', `/api/w/${ws}/aprovacoes/${ap.id}`, { decisao: 'talvez' })
    expect(ruim.status).toBe(400)
    const nao = await dona('POST', `/api/w/${ws}/aprovacoes/nao-existe`, { decisao: 'aprovada' })
    expect(nao.status).toBe(404)
  })

  test('decidir duas vezes: a segunda é 409 e não muda o resultado', async () => {
    const ap = await geraPedido('@Seiva rode `echo negado-3`')
    const a = await dona('POST', `/api/w/${ws}/aprovacoes/${ap.id}`, { decisao: 'recusada' })
    expect(a.status).toBe(200)
    const b = await dona('POST', `/api/w/${ws}/aprovacoes/${ap.id}`, { decisao: 'aprovada' })
    expect(b.status).toBe(409)
    const lista = (await dona('GET', `/api/w/${ws}/aprovacoes?estado=recusada`)).dados
    expect(lista.some((x: { id: string }) => x.id === ap.id)).toBe(true)
  })

  test('decisão com versão velha é 409, não decide e fica no rastro (#533)', async () => {
    const ap = await geraPedido('@Seiva rode `echo negado-versao`')
    expect(ap.versao).toMatch(/^[0-9a-f]{16}$/)
    const velha = await dona('POST', `/api/w/${ws}/aprovacoes/${ap.id}`, {
      decisao: 'aprovada',
      versao: '0000000000000000',
    })
    expect(velha.status).toBe(409)
    const ainda = (await dona('GET', `/api/w/${ws}/aprovacoes?estado=pendente`)).dados.find(
      (a: { id: string }) => a.id === ap.id,
    )
    expect(ainda?.estado).toBe('pendente')
    const certa = await dona('POST', `/api/w/${ws}/aprovacoes/${ap.id}`, {
      decisao: 'recusada',
      versao: ap.versao,
    })
    expect(certa.status).toBe(200)
    expect(certa.dados.estado).toBe('recusada')
  })

  test('decisão vinda do notch fica com onde notch na aprovação e no rastro (#655)', async () => {
    const ap = await geraPedido('@Seiva rode `echo do-notch`')
    const r = await dona('POST', `/api/w/${ws}/aprovacoes/${ap.id}`, {
      decisao: 'recusada',
      versao: ap.versao,
      onde: 'notch',
      metodo: 'toque',
    })
    expect(r.status).toBe(200)
    expect(r.dados.estado).toBe('recusada')
    expect(r.dados.decididaOnde).toBe('notch')
    const ev = banco
      .eventos(ws, 200)
      .find(
        (e) =>
          e.tipo === 'aprovacao.recusada' && (e.dados as { aprovacaoId?: string })?.aprovacaoId === ap.id,
      )
    expect(ev?.dados).toMatchObject({ onde: 'notch', metodo: 'toque' })
  })

  test('notch não aprova risco alto, ação que não volta, cofre nem comando: 403 (#655)', async () => {
    const base = await geraPedido('@Seiva rode `echo base-notch`')
    // o pedido real é rodar_comando: aprovar pelo notch é 403
    const casos: Array<{ ferramenta: string; risco: 'baixo' | 'medio' | 'alto'; irreversivel?: boolean }> = [
      { ferramenta: 'web_buscar', risco: 'alto' },
      { ferramenta: 'email_enviar', risco: 'baixo', irreversivel: true },
      { ferramenta: 'cofre_usar', risco: 'baixo' },
      { ferramenta: 'rodar_comando', risco: 'baixo' },
    ]
    for (const c of casos) {
      const ap = banco.criaAprovacao({
        workspaceId: ws,
        execucaoId: base.execucaoId,
        agenteId: base.agenteId,
        conversaId: base.conversaId,
        ferramenta: c.ferramenta,
        argumentos: {},
        chamadaId: `notch-${c.ferramenta}`,
        titulo: `Pedido ${c.ferramenta}`,
        resumo: '',
        risco: c.risco,
        motivo: 'teste',
        liberavel: false,
        irreversivel: c.irreversivel ?? false,
      })
      const r = await dona('POST', `/api/w/${ws}/aprovacoes/${ap.id}`, {
        decisao: 'aprovada',
        onde: 'notch',
        metodo: 'segurar',
        segurouMs: 2000,
      })
      expect(r.status).toBe(403)
      expect(banco.aprovacao(ap.id)?.estado).toBe('pendente')
      expect(banco.aprovacao(ap.id)?.decididaOnde ?? null).toBeNull()
    }
    const real = await dona('POST', `/api/w/${ws}/aprovacoes/${base.id}`, {
      decisao: 'aprovada',
      onde: 'notch',
    })
    expect(real.status).toBe(403)
    expect(banco.aprovacao(base.id)?.estado).toBe('pendente')
    // recusar pelo notch passa
    const rec = await dona('POST', `/api/w/${ws}/aprovacoes/${base.id}`, {
      decisao: 'recusada',
      onde: 'notch',
    })
    expect(rec.status).toBe(200)
  })

  test('pedido baixo aprovado pelo notch grava onde notch e aparece na trilha (#655)', async () => {
    const base = await geraPedido('@Seiva rode `echo baixo-notch`')
    const ap = banco.criaAprovacao({
      workspaceId: ws,
      execucaoId: base.execucaoId,
      agenteId: base.agenteId,
      conversaId: base.conversaId,
      ferramenta: 'web_buscar',
      argumentos: {},
      chamadaId: 'notch-baixo',
      titulo: 'Buscar na web',
      resumo: '',
      risco: 'baixo',
      motivo: 'teste',
      liberavel: false,
    })
    const r = await dona('POST', `/api/w/${ws}/aprovacoes/${ap.id}`, {
      decisao: 'aprovada',
      onde: 'notch',
      metodo: 'toque',
    })
    expect(r.status).toBe(200)
    expect(r.dados.estado).toBe('aprovada')
    expect(r.dados.decididaOnde).toBe('notch')
    const ev = banco
      .eventos(ws, 200)
      .find(
        (e) =>
          e.tipo === 'aprovacao.aprovada' && (e.dados as { aprovacaoId?: string })?.aprovacaoId === ap.id,
      )
    expect(ev?.dados).toMatchObject({ onde: 'notch', metodo: 'toque' })
    await dona('POST', `/api/w/${ws}/aprovacoes/${base.id}`, { decisao: 'recusada' })
  })

  test('lugar desconhecido é 400 e o pedido segue pendente', async () => {
    const ap = await geraPedido('@Seiva rode `echo lugar-errado`')
    const r = await dona('POST', `/api/w/${ws}/aprovacoes/${ap.id}`, { decisao: 'aprovada', onde: 'relogio' })
    expect(r.status).toBe(400)
    const ainda = (await dona('GET', `/api/w/${ws}/aprovacoes?estado=pendente`)).dados.find(
      (a: { id: string }) => a.id === ap.id,
    )
    expect(ainda?.estado).toBe('pendente')
  })

  test('pedido de cofre: aprovar sem valor é 400 e o pedido segue pendente', async () => {
    const w = await dona('GET', `/api/w/${ws}`)
    const dm = w.dados.conversas.find((c: { tipo: string }) => c.tipo === 'direta')
    await dona('POST', `/api/w/${ws}/conversas/${dm.id}/mensagens`, { texto: 'peça a chave CHAVE_NEG' })
    await app.motor.ocioso()
    const ap = (await dona('GET', `/api/w/${ws}/aprovacoes?estado=pendente`)).dados.find(
      (a: { ferramenta: string }) => a.ferramenta === 'cofre_pedir',
    )
    expect(ap).toBeTruthy()
    const sem = await dona('POST', `/api/w/${ws}/aprovacoes/${ap.id}`, { decisao: 'aprovada' })
    expect(sem.status).toBe(400)
    const membroTenta = await membro('POST', `/api/w/${ws}/aprovacoes/${ap.id}`, {
      decisao: 'aprovada',
      valor: 'abc',
    })
    expect(membroTenta.status).toBe(403)
    const cofre = (await dona('GET', `/api/w/${ws}/cofre`)).dados
    expect(cofre.some((i: { nome: string }) => i.nome === 'CHAVE_NEG')).toBe(false)
    // duas decisões ao mesmo tempo (Conversa e notch): uma guarda, a outra é 409 (#533)
    const [x, y] = await Promise.all([
      dona('POST', `/api/w/${ws}/aprovacoes/${ap.id}`, { decisao: 'aprovada', valor: 'valor-um' }),
      dona('POST', `/api/w/${ws}/aprovacoes/${ap.id}`, { decisao: 'aprovada', valor: 'valor-dois' }),
    ])
    expect([x.status, y.status].sort()).toEqual([200, 409])
    const guardados = (await dona('GET', `/api/w/${ws}/cofre`)).dados.filter(
      (i: { nome: string }) => i.nome === 'CHAVE_NEG',
    )
    expect(guardados).toHaveLength(1)
  })

  test('marcar só leitura exige a impressão atual da ferramenta (409 se velha)', async () => {
    const cx = banco.criaConexao({
      workspaceId: ws,
      app: 'mcp',
      nome: 'Ficha',
      slug: 'ficha',
      transporte: 'http',
      url: 'http://127.0.0.1:1',
      args: [],
      autenticacao: 'nenhuma',
    })
    banco.atualizaConexao(cx.id, {
      ferramentas: [
        {
          nome: 'ler_nota',
          titulo: 'Ler nota',
          descricao: '',
          parametros: {},
          soLeitura: false,
          destrutiva: false,
          impressao: 'atual',
          alterada: true,
        },
      ],
    } as never)
    const url = `/api/w/${ws}/conexoes/${cx.id}/ferramentas/ler_nota/leitura`
    const velha = await dona('PUT', url, { soLeitura: false, impressao: 'velha' })
    expect(velha.status).toBe(409)
    const sem = await dona('PUT', url, { soLeitura: true })
    expect(sem.status).toBe(400)
    expect(banco.conexao(cx.id)?.ferramentas[0]?.alterada).toBe(true)
    const ok = await dona('PUT', url, { soLeitura: true, impressao: 'atual' })
    expect(ok.status).toBe(200)
    const dep = banco.conexao(cx.id)?.ferramentas[0]
    expect(dep?.leituraDaPessoa).toBe(true)
    expect(dep?.alterada).toBe(false)
  })

  test('"liberar sempre" de ferramenta de app sem impressão do pedido (reinício) aprova só desta vez', async () => {
    const cx = banco.criaConexao({
      workspaceId: ws,
      app: 'mcp',
      nome: 'Notas',
      slug: 'notas',
      transporte: 'http',
      url: 'http://127.0.0.1:1',
      args: [],
      autenticacao: 'nenhuma',
    })
    banco.atualizaConexao(cx.id, {
      estado: 'ligada',
      ferramentas: [
        {
          nome: 'apagar',
          titulo: 'Apagar',
          descricao: '',
          parametros: {},
          soLeitura: false,
          destrutiva: false,
          impressao: 'imp-atual',
        },
      ],
    } as never)
    const w = await dona('GET', `/api/w/${ws}`)
    const seiva = w.dados.agentes[0]
    await dona('PATCH', `/api/w/${ws}/agentes/${seiva.id}`, {
      acessos: { ...seiva.acessos, [`app:${cx.id}`]: 'escrever' },
    })
    const geral = w.dados.conversas.find((c: { nome: string }) => c.nome === 'geral')
    const real = await geraPedido('@Seiva rode `echo sempre-app`')
    const ap = banco.criaAprovacao({
      workspaceId: ws,
      execucaoId: real.execucaoId,
      agenteId: seiva.id,
      conversaId: geral.id,
      ferramenta: 'notas__apagar',
      argumentos: {},
      chamadaId: 'c1',
      titulo: 'Notas: Apagar',
      resumo: '',
      risco: 'medio',
      motivo: 'teste',
      liberavel: true,
    } as never)
    const r = await dona('POST', `/api/w/${ws}/aprovacoes/${ap.id}`, { decisao: 'aprovada', sempre: true })
    expect(r.status).toBe(200)
    const dep = (await dona('GET', `/api/w/${ws}/agentes/${seiva.id}`)).dados.agente
    expect(dep.sempreAprovado.some((k: string) => k.startsWith('notas__apagar'))).toBe(false)
  })
})

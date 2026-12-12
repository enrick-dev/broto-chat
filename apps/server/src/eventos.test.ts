import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import type { Aviso } from '@broto/tipos'
import { criaApp } from './app'
import { avisoVisivel, type VisaoDoAviso } from './avisoVisivel'
import { criaCifra } from './cifra'

const dir = mkdtempSync(join(tmpdir(), 'broto-eventos-'))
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
    return {
      status: r.status,
      dados: (r.headers.get('content-type') ?? '').includes('json') ? await r.json() : null,
    }
  }
  /** Abre o /eventos e devolve uma função que lê até achar `ate` (ou o tempo acabar). */
  const ouve = async (ws: string) => {
    const r = await app.app.request(`/api/w/${ws}/eventos`, { headers: { cookie } })
    expect(r.status).toBe(200)
    const leitor = (r.body as ReadableStream<Uint8Array>).getReader()
    const dec = new TextDecoder()
    let texto = ''
    const le = async (ate: string, ms = 5000) => {
      const fim = Date.now() + ms
      while (!texto.includes(ate) && Date.now() < fim) {
        const x = await Promise.race([leitor.read(), Bun.sleep(fim - Date.now()).then(() => null)])
        if (!x || x.done) break
        texto += dec.decode(x.value)
      }
      return texto
    }
    return { le, fecha: () => leitor.cancel() }
  }
  return Object.assign(pede, { ouve })
}

describe('/eventos só entrega o que a pessoa vê (#593)', () => {
  const ana = navegador()
  const bia = navegador()
  let ws = ''
  let biaId = ''

  test('a mensagem de uma DM entre A e um agente não chega ao SSE de B', async () => {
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
    expect(dm).toBeTruthy()
    // a Bia não participa da DM da Ana
    expect((await bia('GET', `/api/w/${ws}/conversas/${dm.id}`)).status).toBe(404)

    const sseBia = await bia.ouve(ws)
    const sseAna = await ana.ouve(ws)
    await sseBia.le('pronto')
    await sseAna.le('pronto')

    const r = await ana('POST', `/api/w/${ws}/conversas/${dm.id}/mensagens`, { texto: 'SEGREDO-DA-DM' })
    expect(r.status).toBeLessThan(300)
    app.central.avisa(ws, { tipo: 'escopo', conversaId: dm.id, agenteId: dm.agenteId ?? 'ag' })
    // um canal com todos: a Bia recebe esse aviso, então tudo o que veio antes já passou pela fila dela
    expect((await ana('POST', `/api/w/${ws}/conversas`, { nome: 'geral-dois' })).status).toBe(201)

    const daAna = await sseAna.le('"tipo":"escopo"')
    const daBia = await sseBia.le('geral-dois')
    await sseAna.fecha()
    await sseBia.fecha()

    expect(daAna).toContain('SEGREDO-DA-DM')
    expect(daBia).toContain('geral-dois')
    expect(daBia).not.toContain('SEGREDO-DA-DM')
    expect(daBia).not.toContain(dm.id)
    expect(daBia).not.toContain('"tipo":"escopo"')
    expect(daAna).toContain('"tipo":"escopo"')
  })

  test('execução e pedido de ok da DM de A chegam a B só com id, estado e agente (#662)', async () => {
    const estado = (await ana('GET', `/api/w/${ws}`)).dados
    const dm = estado.conversas.find((c: Json) => c.tipo !== 'canal')
    const agenteId: string = dm.agenteId ?? estado.agentes[0].id
    // a Bia vê o agente: sem a regra, receberia o pedido inteiro
    expect((await bia('GET', `/api/w/${ws}`)).dados.agentes.some((a: Json) => a.id === agenteId)).toBe(true)

    const e = banco.criaExecucao({
      workspaceId: ws,
      agenteId,
      conversaId: dm.id,
      pedido: 'PEDIDO-SECRETO',
      titulo: 'TITULO-SECRETO',
    })
    const ap = banco.criaAprovacao({
      workspaceId: ws,
      execucaoId: e.id,
      agenteId,
      conversaId: dm.id,
      ferramenta: 'email_enviar',
      argumentos: { para: 'ARG-SECRETO' },
      titulo: 'AP-TITULO-SECRETO',
      resumo: 'RESUMO-SECRETO',
      risco: 'alto',
      motivo: 'MOTIVO-SECRETO',
      liberavel: false,
      chamadaId: 'ch1',
    })

    const sseBia = await bia.ouve(ws)
    const sseAna = await ana.ouve(ws)
    await sseBia.le('pronto')
    await sseAna.le('pronto')
    app.central.avisa(ws, { tipo: 'execucao', execucao: e })
    app.central.avisa(ws, { tipo: 'aprovacao', aprovacao: ap })
    const daAna = await sseAna.le('RESUMO-SECRETO')
    const daBia = await sseBia.le(`"id":"${ap.id}"`)
    await sseAna.fecha()
    await sseBia.fecha()

    // Ana participa e decide: recebe tudo
    expect(daAna).toContain('PEDIDO-SECRETO')
    expect(daAna).toContain('RESUMO-SECRETO')
    // Bia: o aviso chega (a lista dela fica certa), sem nada da conversa
    expect(daBia).toContain(e.id)
    expect(daBia).toContain(ap.id)
    expect(daBia).toContain('"reservada":true')
    for (const s of ['SECRETO', dm.id]) expect(daBia).not.toContain(s)

    // REST, com a mesma regra
    const textoBia = JSON.stringify([
      (await bia('GET', `/api/w/${ws}/execucoes`)).dados,
      (await bia('GET', `/api/w/${ws}/aprovacoes`)).dados,
      (await bia('GET', `/api/w/${ws}`)).dados.aprovacoes,
      (await bia('GET', `/api/w/${ws}/inicio`)).dados.ativas,
      (await bia('GET', `/api/w/${ws}/agentes/${agenteId}`)).dados.execucoes,
    ])
    expect(textoBia).toContain(e.id)
    expect(textoBia).toContain(ap.id)
    for (const s of ['SECRETO', dm.id]) expect(textoBia).not.toContain(s)
    expect((await bia('GET', `/api/w/${ws}/execucoes/${e.id}/detalhe`)).status).toBe(404)

    const aprovacoesAna = (await ana('GET', `/api/w/${ws}/aprovacoes`)).dados
    expect(aprovacoesAna.find((x: Json) => x.id === ap.id).resumo).toBe('RESUMO-SECRETO')
    expect((await ana('GET', `/api/w/${ws}/execucoes/${e.id}/detalhe`)).status).toBe(200)
  })

  test('quem decide o pedido vê inteiro mesmo fora da conversa (#662)', async () => {
    // uma DM da Bia com o agente: a Ana não participa, mas é dona e decide os pedidos
    const agenteId: string = (await ana('GET', `/api/w/${ws}`)).dados.agentes[0].id
    const dmBia = banco.criaConversa(ws, 'direta', 'bia', [
      { tipo: 'pessoa', id: biaId },
      { tipo: 'agente', id: agenteId },
    ])
    expect((await ana('GET', `/api/w/${ws}/conversas/${dmBia.id}`)).status).toBe(404)
    const e = banco.criaExecucao({ workspaceId: ws, agenteId, conversaId: dmBia.id, pedido: 'DA-BIA' })
    const ap = banco.criaAprovacao({
      workspaceId: ws,
      execucaoId: e.id,
      agenteId,
      conversaId: dmBia.id,
      ferramenta: 'email_enviar',
      argumentos: {},
      titulo: 't',
      resumo: 'RESUMO-DA-BIA',
      risco: 'alto',
      motivo: 'm',
      liberavel: false,
      chamadaId: 'ch2',
    })
    const lista = (await ana('GET', `/api/w/${ws}/aprovacoes`)).dados
    expect(lista.find((x: Json) => x.id === ap.id).resumo).toBe('RESUMO-DA-BIA')
    // a execução não é pedido de ok: fica reservada para quem não está na conversa
    const execs = (await ana('GET', `/api/w/${ws}/execucoes`)).dados
    expect(JSON.stringify(execs)).not.toContain('DA-BIA')
  })

  test('memórias e tela de agente fora do escopo dão 404; dono vê (#626)', async () => {
    // agente num setor da Ana; a Bia (restrita aos setores dela, sem nenhum) não vê
    const setor = await ana('POST', `/api/w/${ws}/setores`, { nome: 'Financeiro' })
    expect(setor.status).toBeLessThan(300)
    const novo = await ana('POST', `/api/w/${ws}/agentes`, {
      nome: 'Fausto',
      funcao: 'contas',
      setorId: setor.dados.id,
    })
    expect(novo.status).toBeLessThan(300)
    const agenteId: string = (novo.dados.agente ?? novo.dados).id
    banco.criaMemoria({ workspaceId: ws, agenteId, texto: 'MEMORIA-RESTRITA', origem: 'pessoa' })
    expect(
      (await ana('PATCH', `/api/w/${ws}/membros/${biaId}`, { escopo: 'setores', setores: [] })).status,
    ).toBeLessThan(300)
    expect((await bia('GET', `/api/w/${ws}`)).dados.agentes.some((a: Json) => a.id === agenteId)).toBe(false)

    const maquinaId = banco.criaMaquina(
      { workspaceId: ws, nome: 'mac', tipo: 'conectada' },
      'hash-de-teste',
    ).id
    const memBia = await bia('GET', `/api/w/${ws}/agentes/${agenteId}/memorias`)
    expect(memBia.status).toBe(404)
    expect(JSON.stringify(memBia.dados)).not.toContain('MEMORIA-RESTRITA')
    const memAna = await ana('GET', `/api/w/${ws}/agentes/${agenteId}/memorias`)
    expect(memAna.status).toBe(200)
    expect(JSON.stringify(memAna.dados)).toContain('MEMORIA-RESTRITA')
    for (const fim of ['', '/uso', '/foto'])
      expect((await bia('GET', `/api/w/${ws}/maquinas/${maquinaId}/tela/${agenteId}${fim}`)).status).toBe(404)
    expect((await ana('GET', `/api/w/${ws}/maquinas/${maquinaId}/tela/${agenteId}`)).status).toBe(200)
    expect((await ana('GET', `/api/w/${ws}/maquinas/${maquinaId}/tela/${agenteId}/uso`)).status).toBe(200)
    // volta a Bia ao escopo de antes
    await ana('PATCH', `/api/w/${ws}/membros/${biaId}`, { escopo: null })
  })

  test('quem sai do time para de receber, mesmo com o SSE aberto', async () => {
    const sseBia = await bia.ouve(ws)
    const sseAna = await ana.ouve(ws)
    await sseBia.le('pronto')
    await sseAna.le('pronto')

    expect((await ana('DELETE', `/api/w/${ws}/membros/${biaId}`)).status).toBeLessThan(300)
    const novo = await ana('POST', `/api/w/${ws}/cofre`, { tipo: 'chave', nome: 'CHAVE_DEPOIS', valor: 'x' })
    expect(novo.status).toBe(201)

    const daAna = await sseAna.le('CHAVE_DEPOIS')
    const daBia = await sseBia.le('CHAVE_DEPOIS', 1500)
    await sseAna.fecha()
    await sseBia.fecha()
    expect(daAna).toContain('CHAVE_DEPOIS')
    expect(daBia).not.toContain('CHAVE_DEPOIS')
  })
})

describe('avisoVisivel', () => {
  const restrita: VisaoDoAviso = {
    pessoaId: 'p1',
    tudo: false,
    ve: (id) => id === 'ag-meu',
    setores: new Set(['s1']),
    auditoria: false,
    decide: () => false,
  }
  const participa = (id: string) => (id === 'c-minha' ? true : id === 'c-apagada' ? null : false)
  const semExecucao = () => null
  const msg = (conversaId: string) =>
    ({ tipo: 'mensagem', conversaId, mensagem: { conversaId } }) as unknown as Aviso
  const com = (tipo: string, chave: string, x: object) => ({ tipo, [chave]: x }) as unknown as Aviso

  test('mensagem e conversa só para quem participa', () => {
    expect(avisoVisivel(msg('c-minha'), restrita, participa, semExecucao)).not.toBeNull()
    expect(avisoVisivel(msg('c-outra'), restrita, participa, semExecucao)).toBeNull()
    expect(
      avisoVisivel(
        com('conversa', 'conversa', { id: 'c-outra', nome: 'x' }),
        restrita,
        participa,
        semExecucao,
      ),
    ).toBeNull()
    expect(
      avisoVisivel(com('conversa', 'conversa', { id: 'c-minha' }), restrita, participa, semExecucao),
    ).not.toBeNull()
  })

  test('canal apagado vai a todos, sem nome nem descrição', () => {
    const a = {
      tipo: 'conversa',
      removida: true,
      conversa: { id: 'c-apagada', nome: 'segredo', descricao: 'd' },
    }
    const r = avisoVisivel(a as unknown as Aviso, restrita, participa, semExecucao) as Json
    expect(r.conversa.id).toBe('c-apagada')
    expect(JSON.stringify(r)).not.toContain('segredo')
    // removida de uma conversa que ainda existe e a pessoa não participa: nada
    expect(
      avisoVisivel(
        { ...a, conversa: { id: 'c-outra' } } as unknown as Aviso,
        restrita,
        participa,
        semExecucao,
      ),
    ).toBeNull()
  })

  test('escopo da conversa só para quem participa', () => {
    const esc = (conversaId: string) => ({ tipo: 'escopo', conversaId, agenteId: 'ag-meu' }) as Aviso
    expect(avisoVisivel(esc('c-minha'), restrita, participa, semExecucao)).not.toBeNull()
    expect(avisoVisivel(esc('c-outra'), restrita, participa, semExecucao)).toBeNull()
    expect(avisoVisivel(esc('c-apagada'), restrita, participa, semExecucao)).toBeNull()
    const deOutroAgente = { tipo: 'escopo', conversaId: 'c-minha', agenteId: 'ag-outro' } as Aviso
    expect(avisoVisivel(deOutroAgente, restrita, participa, semExecucao)).toBeNull()
  })

  test('o resto segue o escopo de agentes, como as rotas', () => {
    const casos: [Aviso, boolean][] = [
      [com('memoria', 'memoria', { agenteId: 'ag-outro' }), false],
      [com('memoria', 'memoria', { agenteId: 'ag-meu' }), true],
      [com('aprovacao', 'aprovacao', { agenteId: 'ag-outro' }), false],
      [com('execucao', 'execucao', { agenteId: 'ag-outro' }), false],
      [com('entrega', 'entrega', { agenteId: 'ag-outro' }), false],
      [com('tela', 'tela', { agenteId: 'ag-outro' }), false],
      [{ tipo: 'tela_uso', maquinaId: 'm', agenteId: 'ag-outro', em: 1 }, false],
      [com('delegacao', 'delegacao', { deAgenteId: 'ag-outro', paraAgenteId: 'ag-meu' }), true],
      [com('delegacao', 'delegacao', { deAgenteId: 'ag-outro', paraAgenteId: 'ag-x' }), false],
      [com('tarefa', 'tarefa', { agenteId: null }), true],
      [com('pagina', 'pagina', { setorId: 's2' }), false],
      [com('pagina', 'pagina', { setorId: 's1' }), true],
      [com('mudanca', 'mudanca', { alvoTipo: 'agente', alvoId: 'ag-outro' }), false],
      [com('mudanca', 'mudanca', { alvoTipo: 'pessoa', alvoId: 'p1' }), true],
      [com('cofre', 'item', { id: 'k' }), true],
      [{ tipo: 'membros' }, true],
    ]
    for (const [a, ok] of casos)
      expect([a.tipo, avisoVisivel(a, restrita, participa, semExecucao) !== null]).toEqual([a.tipo, ok])
  })

  test('execução e pedido de conversa alheia saem reservados; quem decide vê o pedido (#662)', () => {
    const ex = {
      id: 'e1',
      agenteId: 'ag-meu',
      conversaId: 'c-outra',
      threadId: 't',
      pessoaId: 'p2',
      pedido: 'X-SEGREDO',
      titulo: 'X-SEGREDO',
      passos: [{ texto: 'X-SEGREDO' }],
      erro: 'X-SEGREDO',
      estado: 'rodando',
    }
    const r = avisoVisivel(com('execucao', 'execucao', ex), restrita, participa, semExecucao) as Json
    expect(r.execucao).toMatchObject({ id: 'e1', agenteId: 'ag-meu', estado: 'rodando', reservada: true })
    expect(JSON.stringify(r)).not.toContain('SEGREDO')
    expect(JSON.stringify(r)).not.toContain('c-outra')
    const minha = avisoVisivel(
      com('execucao', 'execucao', { ...ex, conversaId: 'c-minha' }),
      restrita,
      participa,
      semExecucao,
    ) as Json
    expect(minha.execucao.pedido).toBe('X-SEGREDO')
    const semConversa = avisoVisivel(
      com('execucao', 'execucao', { ...ex, conversaId: null }),
      restrita,
      participa,
      semExecucao,
    ) as Json
    expect(semConversa.execucao.reservada).toBeUndefined()

    const ap = {
      id: 'a1',
      agenteId: 'ag-meu',
      conversaId: 'c-outra',
      versao: 'v-SEGREDO',
      ferramenta: 'X-SEGREDO',
      argumentos: { a: 'X-SEGREDO' },
      titulo: 'X-SEGREDO',
      resumo: 'X-SEGREDO',
      motivo: 'X-SEGREDO',
      estado: 'pendente',
    }
    const ra = avisoVisivel(com('aprovacao', 'aprovacao', ap), restrita, participa, semExecucao) as Json
    expect(ra.aprovacao).toMatchObject({ id: 'a1', agenteId: 'ag-meu', estado: 'pendente', reservada: true })
    expect(JSON.stringify(ra)).not.toContain('SEGREDO')
    const decide: VisaoDoAviso = { ...restrita, decide: (id) => id === 'ag-outro' || id === 'ag-meu' }
    expect(
      (avisoVisivel(com('aprovacao', 'aprovacao', ap), decide, participa, semExecucao) as Json).aprovacao
        .resumo,
    ).toBe('X-SEGREDO')
    // quem decide recebe o pedido mesmo de agente fora do escopo dele
    expect(
      avisoVisivel(
        com('aprovacao', 'aprovacao', { ...ap, agenteId: 'ag-outro' }),
        decide,
        participa,
        semExecucao,
      ),
    ).not.toBeNull()
  })

  test('escopo tudo vê os agentes, mas não as conversas dos outros', () => {
    const tudo: VisaoDoAviso = { ...restrita, tudo: true, ve: () => true, auditoria: true }
    expect(
      avisoVisivel(com('memoria', 'memoria', { agenteId: 'ag-outro' }), tudo, participa, semExecucao),
    ).not.toBeNull()
    expect(avisoVisivel(msg('c-outra'), tudo, participa, semExecucao)).toBeNull()
  })
})

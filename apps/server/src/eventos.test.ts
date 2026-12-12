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
  }
  const participa = (id: string) => (id === 'c-minha' ? true : id === 'c-apagada' ? null : false)
  const msg = (conversaId: string) =>
    ({ tipo: 'mensagem', conversaId, mensagem: { conversaId } }) as unknown as Aviso
  const com = (tipo: string, chave: string, x: object) => ({ tipo, [chave]: x }) as unknown as Aviso

  test('mensagem e conversa só para quem participa', () => {
    expect(avisoVisivel(msg('c-minha'), restrita, participa)).not.toBeNull()
    expect(avisoVisivel(msg('c-outra'), restrita, participa)).toBeNull()
    expect(
      avisoVisivel(com('conversa', 'conversa', { id: 'c-outra', nome: 'x' }), restrita, participa),
    ).toBeNull()
    expect(avisoVisivel(com('conversa', 'conversa', { id: 'c-minha' }), restrita, participa)).not.toBeNull()
  })

  test('canal apagado vai a todos, sem nome nem descrição', () => {
    const a = {
      tipo: 'conversa',
      removida: true,
      conversa: { id: 'c-apagada', nome: 'segredo', descricao: 'd' },
    }
    const r = avisoVisivel(a as unknown as Aviso, restrita, participa) as Json
    expect(r.conversa.id).toBe('c-apagada')
    expect(JSON.stringify(r)).not.toContain('segredo')
    // removida de uma conversa que ainda existe e a pessoa não participa: nada
    expect(
      avisoVisivel({ ...a, conversa: { id: 'c-outra' } } as unknown as Aviso, restrita, participa),
    ).toBeNull()
  })

  test('escopo da conversa só para quem participa', () => {
    const esc = (conversaId: string) => ({ tipo: 'escopo', conversaId, agenteId: 'ag-meu' }) as Aviso
    expect(avisoVisivel(esc('c-minha'), restrita, participa)).not.toBeNull()
    expect(avisoVisivel(esc('c-outra'), restrita, participa)).toBeNull()
    expect(avisoVisivel(esc('c-apagada'), restrita, participa)).toBeNull()
    const deOutroAgente = { tipo: 'escopo', conversaId: 'c-minha', agenteId: 'ag-outro' } as Aviso
    expect(avisoVisivel(deOutroAgente, restrita, participa)).toBeNull()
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
      expect([a.tipo, avisoVisivel(a, restrita, participa) !== null]).toEqual([a.tipo, ok])
  })

  test('escopo tudo vê os agentes, mas não as conversas dos outros', () => {
    const tudo: VisaoDoAviso = { ...restrita, tudo: true, ve: () => true, auditoria: true }
    expect(avisoVisivel(com('memoria', 'memoria', { agenteId: 'ag-outro' }), tudo, participa)).not.toBeNull()
    expect(avisoVisivel(msg('c-outra'), tudo, participa)).toBeNull()
  })
})

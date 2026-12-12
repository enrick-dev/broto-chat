import { describe, expect, test } from 'bun:test'
import { type Aprovacao, escreveNotch, leEntradaNotch } from '@broto/tipos'
import { type Busca, pedidoDoNotch, ServidorDoNotch, soNoApp } from './notchServidor'

/** O cartão, ou falha o teste: sem `!` no meio. */
function cartao(a: Aprovacao, nome = 'Lia') {
  const p = pedidoDoNotch(a, nome)
  if (!p) throw new Error('sem cartão')
  return p
}

const ap = (x: Partial<Aprovacao> = {}): Aprovacao => ({
  id: 'ap_1',
  versao: 'abcdef0123456789',
  workspaceId: 'ws_1',
  execucaoId: 'ex_1',
  agenteId: 'ag_1',
  conversaId: null,
  ferramenta: 'email_enviar',
  argumentos: { para: 'ana@exemplo.com', senha: 'nunca-no-notch' },
  titulo: 'Mandar o e-mail para a Ana',
  resumo: 'detalhe que só o app mostra',
  risco: 'baixo',
  motivo: 'regra',
  liberavel: true,
  estado: 'pendente',
  decididaPor: null,
  decididaEm: null,
  criadoEm: 1,
  ...x,
})

describe('cartão do notch a partir do pedido (#504)', () => {
  test('leva só id, versão, agente, título e risco: nunca os argumentos', () => {
    const p = cartao(ap())
    expect(p).toEqual({
      id: 'ap_1',
      versao: 'abcdef0123456789',
      agente: 'Lia',
      texto: 'Mandar o e-mail para a Ana',
      risco: 'baixo',
    })
    const linha = escreveNotch({ v: 1, tipo: 'pedidos', lista: [p] })
    expect(linha).not.toContain('nunca-no-notch')
    expect(linha).not.toContain('ana@exemplo.com')
    expect(leEntradaNotch(linha.trim()).ok).toBe(true)
  })

  test.each([
    ['risco alto', { risco: 'alto' as const }],
    ['ação que não volta', { irreversivel: true }],
    ['cofre', { ferramenta: 'cofre_digitar' }],
    ['pedir segredo', { ferramenta: 'cofre_pedir' }],
    ['comando no terminal', { ferramenta: 'rodar_comando', risco: 'medio' as const }],
    ['sem versão', { versao: undefined }],
  ])('%s: só abre o app', (_, x) => {
    expect(soNoApp(ap(x))).toBe(true)
    const p = cartao(ap(x))
    expect(p.risco).toBe('alto')
    expect(leEntradaNotch(escreveNotch({ v: 1, tipo: 'pedidos', lista: [p] }).trim()).ok).toBe(true)
  })

  test('risco baixo e médio comuns seguem com Permitir', () => {
    expect(soNoApp(ap())).toBe(false)
    expect(pedidoDoNotch(ap({ risco: 'medio' }), 'Lia')?.risco).toBe('medio')
  })

  test('título em várias linhas vira uma, cortado no limite', () => {
    const p = cartao(ap({ titulo: `Linha 1\nLinha\t2 ${'x'.repeat(400)}` }))
    expect(p.texto.startsWith('Linha 1 Linha 2 ')).toBe(true)
    expect(p.texto.length).toBe(280)
    expect(leEntradaNotch(escreveNotch({ v: 1, tipo: 'pedidos', lista: [p] }).trim()).ok).toBe(true)
  })

  test('pedido já decidido ou com id fora do formato não vai ao notch', () => {
    expect(pedidoDoNotch(ap({ estado: 'aprovada' }), 'Lia')).toBeNull()
    expect(pedidoDoNotch(ap({ id: '../x' }), 'Lia')).toBeNull()
  })
})

describe('servidor do notch (#504)', () => {
  const monta = (status: Record<string, number> = {}) => {
    const pedidos: { url: string; method: string; body?: unknown }[] = []
    const busca: Busca = async (url, init) => {
      const method = init?.method ?? 'GET'
      pedidos.push({ url, method, body: init?.body ? JSON.parse(init.body) : undefined })
      const caminho = url.replace('http://local:4310/api', '')
      const corpo: Record<string, unknown> = {
        '/conta': { pessoa: { id: 'p_1' }, workspaces: [{ id: 'ws_1' }, { id: 'ws_2' }] },
        '/w/ws_1/aprovacoes?estado=pendente': [ap(), ap({ id: 'ap_2', risco: 'alto' })],
        '/w/ws_1/agentes': [{ id: 'ag_1', nome: 'Lia' }],
        '/w/ws_2/aprovacoes?estado=pendente': [ap({ id: 'ap_3', workspaceId: 'ws_2', agenteId: 'ag_9' })],
        '/w/ws_2/agentes': [{ id: 'ag_9', nome: 'Max' }],
      }
      const s = status[`${method} ${caminho}`] ?? 200
      if (s === 0) throw new Error('offline')
      return { status: s, json: async () => corpo[caminho] ?? {} }
    }
    return { s: new ServidorDoNotch('http://local:4310/', busca), pedidos }
  }

  test('junta os pendentes de todos os workspaces, com o nome do agente', async () => {
    const t = monta()
    const l = await t.s.pendentes()
    expect(l.map((p) => [p.id, p.agente, p.risco])).toEqual([
      ['ap_1', 'Lia', 'baixo'],
      ['ap_2', 'Lia', 'alto'],
      ['ap_3', 'Max', 'baixo'],
    ])
  })

  test('decide no workspace do pedido, com onde notch e a versão vista', async () => {
    const t = monta()
    await t.s.pendentes()
    expect(await t.s.decide('ap_3', 'aprovada', 'abcdef0123456789')).toBe('feita')
    expect(t.pedidos.at(-1)).toEqual({
      url: 'http://local:4310/api/w/ws_2/aprovacoes/ap_3',
      method: 'POST',
      body: { decisao: 'aprovada', versao: 'abcdef0123456789', onde: 'notch', metodo: 'toque' },
    })
  })

  test('409 é mudou; 401, 403, 400 e rede são erro', async () => {
    const t = monta({
      'POST /w/ws_1/aprovacoes/ap_1': 409,
      'POST /w/ws_2/aprovacoes/ap_3': 403,
    })
    await t.s.pendentes()
    expect(await t.s.decide('ap_1', 'aprovada', 'v')).toBe('mudou')
    expect(await t.s.decide('ap_3', 'recusada', 'v')).toBe('erro')
    for (const s of [400, 401, 500, 0]) {
      const u = monta({ 'POST /w/ws_1/aprovacoes/ap_1': s })
      await u.s.pendentes()
      expect(await u.s.decide('ap_1', 'aprovada', 'v')).toBe('erro')
    }
  })

  test('versão ausente ou fora do formato não vai ao servidor (evita 409 em laço)', async () => {
    const t = monta()
    await t.s.pendentes()
    const n = t.pedidos.length
    expect(await t.s.decide('ap_3', 'recusada', 'sem-versao')).toBe('erro')
    expect(await t.s.decide('ap_3', 'recusada', 'a b')).toBe('erro')
    expect(t.pedidos.length).toBe(n)
  })

  test('pedido que o notch não conhece não vai ao servidor', async () => {
    const t = monta()
    await t.s.pendentes()
    const n = t.pedidos.length
    expect(await t.s.decide('ap_x', 'aprovada', 'v')).toBe('mudou')
    expect(t.pedidos.length).toBe(n)
  })

  test('sem sessão: lista vazia; servidor fora: erro para quem chamou tratar', async () => {
    const semSessao = new ServidorDoNotch('http://x', async () => ({
      status: 200,
      json: async () => ({ pessoa: null }),
    }))
    expect(await semSessao.pendentes()).toEqual([])
    const t = monta({ 'GET /conta': 401 })
    expect(t.s.pendentes()).rejects.toThrow()
  })
})

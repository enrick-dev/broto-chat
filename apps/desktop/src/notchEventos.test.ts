import { describe, expect, test } from 'bun:test'
import { type EntradaNotch, escreveNotch, leEntradaNotch } from '@broto/tipos'
import {
  AssinanteNotch,
  ESPERAS_MS,
  JUNCAO_MS,
  LeitorSse,
  passoAtual,
  REACOES_POR_JUNCAO,
  SEM_DADO_MS,
} from './notchEventos'
import { type Busca, ServidorDoNotch } from './notchServidor'

// ---- um servidor falso, com relógio à mão e conexões que o teste abre e fecha

const tick = () => new Promise((r) => setTimeout(r, 0))
const esvazia = async () => {
  for (let i = 0; i < 8; i++) await tick()
}

class Relogio {
  t = 1_000_000
  private fila: { em: number; fn: () => void; id: number }[] = []
  private n = 0
  agora = () => this.t
  espera = (ms: number, fn: () => void) => {
    const id = ++this.n
    this.fila.push({ em: this.t + ms, fn, id })
    return () => {
      this.fila = this.fila.filter((x) => x.id !== id)
    }
  }
  async avanca(ms: number) {
    const fim = this.t + ms
    await esvazia()
    for (;;) {
      this.fila.sort((a, b) => a.em - b.em)
      const prox = this.fila[0]
      if (!prox || prox.em > fim) break
      this.fila.shift()
      this.t = Math.max(this.t, prox.em)
      prox.fn()
      await esvazia()
    }
    this.t = fim
    await esvazia()
  }
  get pendentes() {
    return this.fila.length
  }
}

interface Conexao {
  url: string
  headers: Record<string, string>
  signal: AbortSignal
  manda: (texto: string) => void
  fecha: () => void
}

const exec = (id: string, agenteId: string, estado: string, extra: Record<string, unknown> = {}) => ({
  id,
  agenteId,
  estado,
  titulo: `Trabalho ${id}`,
  passos: [{ texto: `passo de ${id}`, estado: 'rodando', em: 1 }],
  atualizadoEm: 1,
  ...extra,
})

const aprovacao = (id: string, agenteId = 'ag1', extra: Record<string, unknown> = {}) => ({
  id,
  versao: 'v1abcdef',
  agenteId,
  ferramenta: 'email_enviar',
  argumentos: { para: 'ana@exemplo.com', senha: 'nunca-no-notch' },
  titulo: 'Mandar o e-mail',
  risco: 'baixo',
  estado: 'pendente',
  ...extra,
})

function monta(opcoes: { agentes?: string[] } = {}) {
  const rel = new Relogio()
  const dados = {
    pessoa: true,
    workspaces: ['w1'],
    agentes: (opcoes.agentes ?? ['ag1', 'ag2', 'ag3', 'ag4']).map((id, i) => ({
      id,
      nome: `Agente ${i + 1}`,
      pausado: false,
    })),
    aprovacoes: [] as unknown[],
    execucoes: [] as unknown[],
    falha: 0 as number,
  }
  const pedidosDeRede: string[] = []
  const busca: Busca = async (url) => {
    pedidosDeRede.push(url)
    if (dados.falha) return { status: dados.falha, json: async () => ({}) }
    const caminho = url.replace(/^.*\/api/, '')
    const resp = (x: unknown) => ({ status: 200, json: async () => x })
    if (caminho === '/conta')
      return resp({
        pessoa: dados.pessoa ? { id: 'p1' } : null,
        workspaces: dados.workspaces.map((id) => ({ id })),
      })
    if (caminho.includes('/aprovacoes')) return resp(dados.aprovacoes)
    if (caminho.includes('/agentes')) return resp(dados.agentes)
    if (caminho.includes('/execucoes')) return resp(dados.execucoes)
    return { status: 404, json: async () => ({}) }
  }
  const conexoes: Conexao[] = []
  const enviados: EntradaNotch[] = []
  const registros: string[] = []
  const a = new AssinanteNotch({
    servidor: () => new ServidorDoNotch('http://127.0.0.1:4310', busca),
    fluxo: async (url, init) => {
      let ctl!: ReadableStreamDefaultController<Uint8Array>
      let fechado = false
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          ctl = c
        },
      })
      const fecha = () => {
        if (fechado) return
        fechado = true
        try {
          ctl.close()
        } catch {}
      }
      init.signal.addEventListener('abort', () => {
        if (fechado) return
        fechado = true
        try {
          ctl.error(new Error('abortado'))
        } catch {}
      })
      const enc = new TextEncoder()
      conexoes.push({
        url,
        headers: init.headers,
        signal: init.signal,
        manda: (t) => !fechado && ctl.enqueue(enc.encode(t)),
        fecha,
      })
      return { status: 200, body }
    },
    envia: (m) => enviados.push(m),
    registra: (t) => registros.push(t),
    agora: rel.agora,
    espera: rel.espera,
  })
  const aviso = (c: Conexao, x: unknown) => c.manda(`event: aviso\ndata: ${JSON.stringify(x)}\n\n`)
  const tipo = <T extends EntradaNotch['tipo']>(t: T) =>
    enviados.filter((m) => m.tipo === t) as Extract<EntradaNotch, { tipo: T }>[]
  return { rel, dados, busca, pedidosDeRede, conexoes, enviados, registros, a, aviso, tipo }
}

describe('LeitorSse', () => {
  test('junta pedaços, aceita CRLF e ignora comentário', () => {
    const vistos: [string, string][] = []
    const l = new LeitorSse((e, d) => vistos.push([e, d]))
    l.empurra('event: pron')
    l.empurra('to\r\ndata: {}\r\n\r\n: comentário\n')
    l.empurra('event: aviso\ndata: {"a":1}\n\nevent: ping\ndata: {}\n\n')
    expect(vistos).toEqual([
      ['pronto', '{}'],
      ['aviso', '{"a":1}'],
      ['ping', '{}'],
    ])
  })
})

describe('assinatura do SSE no processo principal (#630)', () => {
  test('liga: foto inicial, uma conexão por workspace, sem credencial no pedido nem no ajudante', async () => {
    const m = monta()
    m.dados.aprovacoes = [aprovacao('ap1')]
    m.dados.execucoes = [exec('ex1', 'ag1', 'rodando')]
    m.a.liga()
    await esvazia()
    expect(m.conexoes).toHaveLength(1)
    expect(m.conexoes[0]?.url).toBe('http://127.0.0.1:4310/api/w/w1/eventos')
    expect(Object.keys(m.conexoes[0]?.headers ?? {})).toEqual(['accept'])
    const estado = m.tipo('estado')[0]
    expect(estado?.pedeVoce).toBe(1)
    expect(estado?.time[0]).toEqual({ id: 'ag1', nome: 'Agente 1', estado: 'trabalhando' })
    expect(m.tipo('pedidos')[0]?.lista.map((p) => p.id)).toEqual(['ap1'])
    expect(m.tipo('execucoes')[0]?.lista[0]).toEqual({ id: 'ex1', agente: 'Agente 1', passo: 'passo de ex1' })
    // nada de argumento nem de segredo chega ao ajudante, e tudo é protocolo válido
    for (const e of m.enviados) {
      const l = escreveNotch(e)
      expect(l).not.toContain('nunca-no-notch')
      expect(l).not.toContain('ana@exemplo.com')
      expect(leEntradaNotch(l.trim()).ok).toBe(true)
    }
    m.a.desliga()
  })

  test('junção: várias mudanças dentro de 250 ms viram um envio de cada tipo', async () => {
    const m = monta()
    m.a.liga()
    await esvazia()
    const antes = m.enviados.length
    const c = m.conexoes[0] as Conexao
    // a primeira mudança passa na hora (a foto acabou de sair, então espera o resto da janela)
    await m.rel.avanca(JUNCAO_MS)
    const base = m.enviados.length
    expect(base).toBeGreaterThanOrEqual(antes)
    m.aviso(c, { tipo: 'execucao', execucao: exec('ex1', 'ag1', 'rodando') })
    await esvazia()
    for (let i = 0; i < 5; i++) {
      m.aviso(c, {
        tipo: 'execucao',
        execucao: exec('ex1', 'ag1', 'rodando', {
          passos: [{ texto: `passo ${i}`, estado: 'rodando', em: i }],
        }),
      })
      await esvazia()
    }
    // dentro da janela, só o primeiro saiu; o resto espera
    const saiu = m.enviados.slice(base).filter((x) => x.tipo === 'execucoes')
    expect(saiu.length).toBeLessThanOrEqual(1)
    await m.rel.avanca(JUNCAO_MS)
    const todas = m.tipo('execucoes')
    expect(todas[todas.length - 1]?.lista[0]?.passo).toBe('passo 4')
    // nunca duas atualizações do mesmo tipo a menos de 250 ms uma da outra: no total, bem menos que 6
    expect(todas.length).toBeLessThanOrEqual(3)
    m.a.desliga()
  })

  test('execuções: só o passo dos 3 agentes que mexeram mais recentemente', async () => {
    const m = monta()
    m.dados.execucoes = [
      exec('e1', 'ag1', 'rodando', { atualizadoEm: 10 }),
      exec('e2', 'ag2', 'rodando', { atualizadoEm: 40 }),
      exec('e3', 'ag3', 'rodando', { atualizadoEm: 30 }),
      exec('e4', 'ag4', 'rodando', { atualizadoEm: 20 }),
      exec('e5', 'ag2', 'rodando', { atualizadoEm: 5 }),
    ]
    m.a.liga()
    await esvazia()
    expect(m.tipo('execucoes')[0]?.lista.map((x) => x.id)).toEqual(['e2', 'e3', 'e4'])
    m.a.desliga()
  })

  test('pedido novo reage e conta em pedeVoce; decidido some', async () => {
    const m = monta()
    m.a.liga()
    await esvazia()
    await m.rel.avanca(JUNCAO_MS)
    const c = m.conexoes[0] as Conexao
    m.aviso(c, { tipo: 'aprovacao', aprovacao: aprovacao('ap9', 'ag2') })
    await m.rel.avanca(JUNCAO_MS)
    const r = m.enviados.filter((x) => x.tipo === 'reacao')
    expect(r).toEqual([
      { v: 1, tipo: 'reacao', agente: 'Agente 2', reacao: 'pedido', texto: 'Mandar o e-mail' },
    ])
    const est = m.tipo('estado')
    expect(est[est.length - 1]?.pedeVoce).toBe(1)
    // o mesmo pedido de novo (versão nova) não reage outra vez
    m.aviso(c, { tipo: 'aprovacao', aprovacao: aprovacao('ap9', 'ag2', { versao: 'v2abcdef' }) })
    await m.rel.avanca(JUNCAO_MS)
    expect(m.enviados.filter((x) => x.tipo === 'reacao')).toHaveLength(1)
    // decidido em outro lugar: sai do notch
    m.aviso(c, { tipo: 'aprovacao', aprovacao: aprovacao('ap9', 'ag2', { estado: 'aprovada' }) })
    await m.rel.avanca(JUNCAO_MS)
    const ped = m.tipo('pedidos')
    expect(ped[ped.length - 1]?.lista).toEqual([])
    m.a.desliga()
  })

  test('entrega e falha reagem; execução que já chegou terminada não reage', async () => {
    const m = monta()
    m.dados.execucoes = [exec('e1', 'ag1', 'rodando'), exec('e2', 'ag2', 'rodando')]
    m.a.liga()
    await esvazia()
    await m.rel.avanca(JUNCAO_MS)
    const c = m.conexoes[0] as Conexao
    m.aviso(c, { tipo: 'execucao', execucao: exec('e1', 'ag1', 'pronta') })
    m.aviso(c, { tipo: 'execucao', execucao: exec('e2', 'ag2', 'falhou', { erro: 'segredo do erro' }) })
    m.aviso(c, { tipo: 'execucao', execucao: exec('e7', 'ag3', 'pronta') })
    await m.rel.avanca(JUNCAO_MS)
    const r = m.enviados.filter((x) => x.tipo === 'reacao')
    expect(r.map((x) => (x.tipo === 'reacao' ? x.reacao : ''))).toEqual(['entrega', 'falha'])
    expect(JSON.stringify(r)).not.toContain('segredo do erro')
    m.a.desliga()
  })

  test('rajada de reações: só as mais novas passam', async () => {
    const m = monta()
    m.a.liga()
    await esvazia()
    await m.rel.avanca(JUNCAO_MS)
    const c = m.conexoes[0] as Conexao
    for (let i = 0; i < 8; i++) m.aviso(c, { tipo: 'aprovacao', aprovacao: aprovacao(`ap${i}`) })
    await m.rel.avanca(JUNCAO_MS)
    // a primeira passa na hora; a rajada que sobra vira, no máximo, 3 balões, os mais novos
    const r = m.enviados.filter((x) => x.tipo === 'reacao')
    expect(r.length).toBeLessThanOrEqual(1 + REACOES_POR_JUNCAO)
    expect(r.length).toBeLessThan(8)
    m.a.desliga()
  })

  test('conexão cai: espera 1 s, refaz a foto e abre de novo, sem reação velha', async () => {
    const m = monta()
    m.a.liga()
    await esvazia()
    await m.rel.avanca(JUNCAO_MS)
    const fotos = () => m.pedidosDeRede.filter((u) => u.endsWith('/conta')).length
    expect(fotos()).toBe(1)
    m.dados.aprovacoes = [aprovacao('ap5')] // chegou enquanto estava fora
    ;(m.conexoes[0] as Conexao).fecha()
    await esvazia()
    expect(m.conexoes).toHaveLength(1) // ainda esperando
    await m.rel.avanca(ESPERAS_MS[0] - 1)
    expect(m.conexoes).toHaveLength(1)
    await m.rel.avanca(1)
    expect(fotos()).toBe(2)
    expect(m.conexoes).toHaveLength(2)
    await m.rel.avanca(JUNCAO_MS)
    const ped = m.tipo('pedidos')
    expect(ped[ped.length - 1]?.lista.map((p) => p.id)).toEqual(['ap5'])
    expect(m.enviados.filter((x) => x.tipo === 'reacao')).toHaveLength(0)
    m.a.desliga()
  })

  test('servidor fora: tenta de novo com espera crescente e volta quando responde', async () => {
    const m = monta()
    m.dados.falha = 503
    m.a.liga()
    await esvazia()
    expect(m.conexoes).toHaveLength(0)
    const fotos = () => m.pedidosDeRede.filter((u) => u.endsWith('/conta')).length
    expect(fotos()).toBe(1)
    await m.rel.avanca(ESPERAS_MS[0])
    expect(fotos()).toBe(2)
    await m.rel.avanca(ESPERAS_MS[1] - 1)
    expect(fotos()).toBe(2)
    await m.rel.avanca(1)
    expect(fotos()).toBe(3)
    m.dados.falha = 0
    await m.rel.avanca(ESPERAS_MS[2])
    expect(m.conexoes).toHaveLength(1)
    expect(m.registros.some((r) => r.includes('sem o servidor'))).toBe(true)
    m.a.desliga()
  })

  test('Mac dormindo e acordando: refaz a conexão e a foto na hora', async () => {
    const m = monta()
    m.a.liga()
    await esvazia()
    const primeira = m.conexoes[0] as Conexao
    // dormiu: a conexão ficou meio aberta, nada chega nem cai
    await m.rel.avanca(20_000)
    m.dados.execucoes = [exec('ex1', 'ag1', 'rodando')]
    m.a.acordou()
    await esvazia()
    expect(primeira.signal.aborted).toBe(true)
    expect(m.conexoes).toHaveLength(2)
    await m.rel.avanca(JUNCAO_MS)
    const ex = m.tipo('execucoes')
    expect(ex[ex.length - 1]?.lista[0]?.id).toBe('ex1')
    m.a.desliga()
  })

  test('conexão calada por 70 s é tida como morta e refeita', async () => {
    const m = monta()
    m.a.liga()
    await esvazia()
    await m.rel.avanca(SEM_DADO_MS - 1000)
    // um ping renova o prazo
    ;(m.conexoes[0] as Conexao).manda('event: ping\ndata: {}\n\n')
    await esvazia()
    await m.rel.avanca(SEM_DADO_MS - 1000)
    expect(m.conexoes).toHaveLength(1)
    await m.rel.avanca(1000)
    await m.rel.avanca(ESPERAS_MS[0])
    expect(m.conexoes).toHaveLength(2)
    expect(m.registros.some((r) => r.includes('calado'))).toBe(true)
    m.a.desliga()
  })

  test('o servidor manda recarregar: foto nova', async () => {
    const m = monta()
    m.a.liga()
    await esvazia()
    const c = m.conexoes[0] as Conexao
    m.dados.execucoes = [exec('ex2', 'ag3', 'rodando')]
    c.manda('event: recarregar\ndata: {}\n\n')
    await esvazia()
    await m.rel.avanca(ESPERAS_MS[0])
    expect(m.conexoes).toHaveLength(2)
    await m.rel.avanca(JUNCAO_MS)
    const ex = m.tipo('execucoes')
    expect(ex[ex.length - 1]?.lista[0]?.id).toBe('ex2')
    m.a.desliga()
  })

  test('sem login (conta sem pessoa): não abre conexão e volta a olhar depois', async () => {
    const m = monta()
    m.dados.pessoa = false
    m.a.liga()
    await esvazia()
    expect(m.conexoes).toHaveLength(0)
    m.dados.pessoa = true
    await m.rel.avanca(ESPERAS_MS[0])
    expect(m.conexoes).toHaveLength(1)
    m.a.desliga()
  })

  test('desliga: fecha a conexão, cancela as esperas e não reabre', async () => {
    const m = monta()
    m.a.liga()
    await esvazia()
    const c = m.conexoes[0] as Conexao
    m.a.desliga()
    await esvazia()
    expect(c.signal.aborted).toBe(true)
    expect(m.rel.pendentes).toBe(0)
    await m.rel.avanca(60_000)
    expect(m.conexoes).toHaveLength(1)
    expect(m.a.ligado).toBe(false)
    // religar começa do zero
    m.a.liga()
    await esvazia()
    expect(m.conexoes).toHaveLength(2)
    m.a.desliga()
  })

  test('agente pausado fica fora; aviso de tipo que não interessa não manda nada', async () => {
    const m = monta()
    m.dados.agentes[1] = { id: 'ag2', nome: 'Agente 2', pausado: true }
    m.a.liga()
    await esvazia()
    await m.rel.avanca(JUNCAO_MS)
    expect(m.tipo('estado')[0]?.time.map((x) => x.id)).not.toContain('ag2')
    const n = m.enviados.length
    m.aviso(m.conexoes[0] as Conexao, { tipo: 'mensagem', conversaId: 'c1', mensagem: { texto: 'oi' } })
    await m.rel.avanca(JUNCAO_MS * 2)
    expect(m.enviados.length).toBe(n)
    m.a.desliga()
  })
})

describe('passo atual', () => {
  test('o que está rodando; senão o último; senão o título; sem quebra de linha', () => {
    expect(
      passoAtual({
        titulo: 't',
        passos: [
          { texto: 'a', estado: 'feito', em: 1 },
          { texto: 'b\nc', estado: 'rodando', em: 2 },
          { texto: 'd', estado: 'feito', em: 3 },
        ],
      }),
    ).toBe('b c')
    expect(passoAtual({ titulo: 't', passos: [{ texto: 'z', estado: 'feito', em: 1 }] })).toBe('z')
    expect(passoAtual({ titulo: 'Título', passos: [] })).toBe('Título')
    expect(passoAtual({ titulo: '', passos: [] })).toBe('Trabalhando')
  })
})

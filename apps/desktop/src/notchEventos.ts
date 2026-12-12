/**
 * O notch ao vivo (ADR 0039, #630). O processo principal do Electron assina o SSE do servidor
 * (`GET /api/w/:ws/eventos`) com a sessão que o app já tem e traduz o que chega em estado, pedidos,
 * execuções e reações para o ajudante. A janela não participa e o ajudante nunca vê sessão nem
 * endereço: recebe só o que mostrar.
 *
 * - Foto inicial ao ligar e de novo a cada reconexão (ou quando o servidor manda `recarregar`):
 *   o que se perdeu com a conexão fora volta de uma vez, sem reações velhas.
 * - Reconecta sozinho, esperando 1 s, 2 s, 4 s, 8 s, 15 s e depois 30 s. Sem dado por 70 s
 *   (o servidor manda um ping a cada 25 s) a conexão é tida como morta e refeita. Quando o Mac
 *   acorda (`acordou`), refaz na hora: depois de dormir a conexão costuma estar meio aberta.
 * - O que muda é juntado: no máximo uma atualização de cada tipo a cada 250 ms, e nada é
 *   reenviado se não mudou.
 * - Execuções: só o passo atual dos 3 agentes que mexeram mais recentemente.
 * - Reação só para o que acontece depois da foto: pedido novo, entrega e falha.
 */

import {
  type AgenteNotch,
  type Aprovacao,
  type EntradaNotch,
  type Execucao,
  type ExecucaoNotch,
  type Id,
  LIMITES_NOTCH,
  type PedidoNotch,
  type ReacaoNotch,
} from '@broto/tipos'
import { type FotoDoNotch, linha, pedidoDoNotch, type ServidorDoNotch } from './notchServidor'

export const JUNCAO_MS = 250
export const ESPERAS_MS = [1000, 2000, 4000, 8000, 15_000, 30_000] as const
/** o servidor manda um ping a cada 25 s: sem nada por tanto tempo, a conexão morreu */
export const SEM_DADO_MS = 70_000
/** a conexão que ficou de pé tanto tempo não conta como queda seguida */
export const ESTAVEL_MS = 30_000
export const EXECUCOES_MAX = 3
export const REACOES_POR_JUNCAO = 3

const ATIVAS = new Set(['na_fila', 'rodando', 'esperando'])

/** O fluxo de uma conexão SSE, para os testes trocarem por um falso. */
export type AbreFluxo = (
  url: string,
  init: { signal: AbortSignal; headers: Record<string, string> },
) => Promise<{ status: number; body: ReadableStream<Uint8Array> | null }>

export interface DepsAssinante {
  /** o servidor de agora (null: sem endereço ainda). Chamado a cada foto. */
  servidor: () => ServidorDoNotch | null
  fluxo: AbreFluxo
  envia: (m: EntradaNotch) => void
  registra: (texto: string) => void
  agora?: () => number
  espera?: (ms: number, fn: () => void) => () => void
}

/** Junta pedaços do SSE em eventos `{ evento, dado }`. */
export class LeitorSse {
  private resto = ''
  private evento = 'message'
  private dado: string[] = []

  constructor(private readonly aoEvento: (evento: string, dado: string) => void) {}

  empurra(pedaco: string) {
    this.resto += pedaco
    for (;;) {
      const fim = this.resto.indexOf('\n')
      if (fim === -1) return
      const l = this.resto.slice(0, fim).replace(/\r$/, '')
      this.resto = this.resto.slice(fim + 1)
      if (l === '') {
        if (this.dado.length) this.aoEvento(this.evento, this.dado.join('\n'))
        this.evento = 'message'
        this.dado = []
      } else if (l.startsWith('event:')) this.evento = l.slice(6).trim()
      else if (l.startsWith('data:')) this.dado.push(l.slice(5).replace(/^ /, ''))
      // comentário (":") e campos desconhecidos são ignorados
    }
  }
}

type Marca = 'estado' | 'pedidos' | 'execucoes'

export class AssinanteNotch {
  private ativo = false
  private geracao = 0
  private aborta: AbortController | null = null
  private solta: (() => void) | null = null
  private cancelaEspera: (() => void) | null = null
  private cancelaJuncao: (() => void) | null = null
  private cancelaMorto: (() => void) | null = null

  private servidor: ServidorDoNotch | null = null
  private agentes = new Map<Id, { nome: string; pausado: boolean }>()
  /** pedidos pendentes, na ordem em que chegaram */
  private pedidos = new Map<Id, PedidoNotch>()
  private execucoes = new Map<Id, Execucao>()

  private sujo = new Set<Marca>()
  private reacoes: EntradaNotch[] = []
  private ultimoEnvio = new Map<Marca, string>()
  private ultimaJuncao = Number.NEGATIVE_INFINITY

  private readonly agora: () => number
  private readonly espera: (ms: number, fn: () => void) => () => void

  constructor(private readonly deps: DepsAssinante) {
    this.agora = deps.agora ?? Date.now
    this.espera =
      deps.espera ??
      ((ms, fn) => {
        const t = setTimeout(fn, ms)
        return () => clearTimeout(t)
      })
  }

  get ligado() {
    return this.ativo
  }

  liga() {
    if (this.ativo) return
    this.ativo = true
    this.recomeca()
  }

  /** Desliga de vez: fecha a conexão e esquece tudo (nada fica guardado fora do ajudante). */
  desliga() {
    this.ativo = false
    this.geracao++
    this.para()
    this.cancelaJuncao?.()
    this.cancelaJuncao = null
    this.servidor = null
    this.agentes.clear()
    this.pedidos.clear()
    this.execucoes.clear()
    this.sujo.clear()
    this.reacoes = []
    this.ultimoEnvio.clear()
  }

  /** O Mac acordou (ou a rede voltou): a conexão antiga não vale, refaz na hora. */
  acordou() {
    if (!this.ativo) return
    this.recomeca()
  }

  // ---- conexão

  private vale(g: number) {
    return this.ativo && g === this.geracao
  }

  private para() {
    this.aborta?.abort()
    this.aborta = null
    this.cancelaEspera?.()
    this.cancelaEspera = null
    this.cancelaMorto?.()
    this.cancelaMorto = null
    const s = this.solta
    this.solta = null
    s?.()
  }

  private recomeca() {
    this.geracao++
    this.para()
    void this.ciclo(this.geracao)
  }

  private async ciclo(g: number) {
    let falhas = 0
    while (this.vale(g)) {
      let estavel = false
      try {
        const servidor = this.deps.servidor()
        if (!servidor) throw new Error('sem endereço do servidor')
        const foto = await servidor.foto()
        if (!this.vale(g)) return
        this.servidor = servidor
        this.aplicaFoto(foto)
        const desde = this.agora()
        const motivo = await this.escuta(g, servidor, foto.workspaces)
        estavel = this.agora() - desde >= ESTAVEL_MS
        if (motivo === 'recarregar') this.deps.registra('Notch: o servidor pediu para recarregar')
      } catch (erro) {
        if (!this.vale(g)) return
        this.deps.registra(`Notch: sem o servidor (${(erro as Error).message})`)
      }
      if (!this.vale(g)) return
      falhas = estavel ? 0 : falhas + 1
      await this.dorme(g, ESPERAS_MS[Math.min(Math.max(falhas - 1, 0), ESPERAS_MS.length - 1)] ?? 30_000)
    }
  }

  private dorme(g: number, ms: number): Promise<void> {
    return new Promise((ok) => {
      if (!this.vale(g)) return ok()
      this.solta = ok
      this.cancelaEspera = this.espera(ms, () => {
        this.cancelaEspera = null
        this.solta = null
        ok()
      })
    })
  }

  /** Abre o SSE de cada workspace; volta quando qualquer um cair ou pedir recarregar. */
  private escuta(g: number, servidor: ServidorDoNotch, workspaces: Id[]): Promise<'caiu' | 'recarregar'> {
    const ac = new AbortController()
    this.aborta = ac
    return new Promise((ok) => {
      let fim = false
      const acaba = (motivo: 'caiu' | 'recarregar') => {
        if (fim) return
        fim = true
        this.cancelaMorto?.()
        this.cancelaMorto = null
        ac.abort()
        ok(motivo)
      }
      // sem nada do servidor (nem ping) por 70 s: a conexão morreu sem avisar
      const vigia = () => {
        this.cancelaMorto?.()
        this.cancelaMorto = this.espera(SEM_DADO_MS, () => {
          this.deps.registra('Notch: o servidor ficou calado; refazendo a conexão')
          acaba('caiu')
        })
      }
      vigia()
      // sem workspace (ainda sem login) não há o que ouvir: volta a olhar daqui a pouco
      if (!workspaces.length) return acaba('caiu')
      for (const ws of workspaces) {
        void this.fluxo(g, servidor, ws, ac.signal, vigia, acaba)
      }
    })
  }

  private async fluxo(
    g: number,
    servidor: ServidorDoNotch,
    ws: Id,
    signal: AbortSignal,
    vigia: () => void,
    acaba: (m: 'caiu' | 'recarregar') => void,
  ) {
    try {
      const r = await this.deps.fluxo(servidor.urlApi(`/w/${encodeURIComponent(ws)}/eventos`), {
        signal,
        headers: { accept: 'text/event-stream' },
      })
      if (r.status !== 200 || !r.body) throw new Error(`eventos ${r.status}`)
      vigia()
      const leitor = new LeitorSse((evento, dado) => {
        if (!this.vale(g)) return
        if (evento === 'recarregar') return acaba('recarregar')
        if (evento === 'aviso') this.aviso(ws, dado)
      })
      const dec = new TextDecoder()
      const reader = r.body.getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        vigia()
        leitor.empurra(dec.decode(value, { stream: true }))
      }
      if (this.vale(g)) acaba('caiu')
    } catch (erro) {
      if (signal.aborted || !this.vale(g)) return
      this.deps.registra(`Notch: a conexão caiu (${(erro as Error).message})`)
      acaba('caiu')
    }
  }

  // ---- o que chega

  private aplicaFoto(f: FotoDoNotch) {
    this.agentes = new Map(f.agentes.map((a) => [a.id, { nome: a.nome, pausado: Boolean(a.pausado) }]))
    this.pedidos = new Map(f.pedidos.map((p) => [p.id, p]))
    this.execucoes = new Map(f.execucoes.filter((e) => ATIVAS.has(e.estado)).map((e) => [e.id, e]))
    this.reacoes = []
    for (const m of ['estado', 'pedidos', 'execucoes'] as const) this.sujo.add(m)
    this.agenda()
  }

  private aviso(ws: Id, dado: string) {
    let a: { tipo?: string } & Record<string, unknown>
    try {
      a = JSON.parse(dado)
    } catch {
      return
    }
    switch (a.tipo) {
      case 'agente': {
        const ag = a.agente as { id?: Id; nome?: string; pausado?: boolean } | undefined
        if (!ag?.id || !ag.nome) return
        this.agentes.set(ag.id, { nome: ag.nome, pausado: Boolean(ag.pausado) })
        this.sujo.add('estado')
        break
      }
      case 'execucao': {
        const e = a.execucao as Execucao | undefined
        if (!e?.id) return
        this.execucao(e)
        break
      }
      case 'aprovacao': {
        const ap = a.aprovacao as Aprovacao | undefined
        if (!ap?.id) return
        this.aprovacao(ws, ap)
        break
      }
      default:
        return
    }
    this.agenda()
  }

  private nome(agenteId: Id) {
    return this.agentes.get(agenteId)?.nome ?? 'Agente'
  }

  private execucao(e: Execucao) {
    const antes = this.execucoes.get(e.id)
    if (ATIVAS.has(e.estado)) this.execucoes.set(e.id, e)
    else this.execucoes.delete(e.id)
    this.sujo.add('estado')
    this.sujo.add('execucoes')
    // só reage ao que terminou diante de nós: a execução já estava em andamento
    if (!antes) return
    if (e.estado === 'pronta') this.reage(e.agenteId, 'entrega', e.titulo || 'Terminei')
    else if (e.estado === 'falhou') this.reage(e.agenteId, 'falha', e.titulo || 'Não deu certo')
  }

  private aprovacao(ws: Id, ap: Aprovacao) {
    const havia = this.pedidos.has(ap.id)
    const p = ap.estado === 'pendente' ? pedidoDoNotch(ap, this.nome(ap.agenteId)) : null
    if (!p) {
      if (this.pedidos.delete(ap.id)) this.sujo.add('pedidos').add('estado')
      return
    }
    this.pedidos.set(ap.id, p)
    this.servidor?.lembra(ap.id, ws)
    this.sujo.add('pedidos').add('estado')
    if (!havia) this.reage(ap.agenteId, 'pedido', p.texto)
  }

  private reage(agenteId: Id, reacao: ReacaoNotch, texto: string) {
    const t = linha(texto, LIMITES_NOTCH.texto)
    if (!t) return
    this.reacoes.push({
      v: 1,
      tipo: 'reacao',
      agente: linha(this.nome(agenteId), LIMITES_NOTCH.nome),
      reacao,
      texto: t,
    })
  }

  // ---- o que sai

  private agenda() {
    if (this.cancelaJuncao) return
    const falta = JUNCAO_MS - (this.agora() - this.ultimaJuncao)
    if (falta <= 0) return this.junta()
    this.cancelaJuncao = this.espera(falta, () => {
      this.cancelaJuncao = null
      this.junta()
    })
  }

  private junta() {
    this.ultimaJuncao = this.agora()
    const sujo = this.sujo
    this.sujo = new Set()
    if (sujo.has('estado')) this.manda('estado', this.montaEstado())
    if (sujo.has('pedidos'))
      this.manda('pedidos', {
        v: 1,
        tipo: 'pedidos',
        lista: [...this.pedidos.values()].slice(0, LIMITES_NOTCH.pedidos),
      })
    if (sujo.has('execucoes')) this.manda('execucoes', this.montaExecucoes())
    // as mais novas, só algumas: uma rajada não vira uma fila de balões
    for (const r of this.reacoes.slice(-REACOES_POR_JUNCAO)) this.deps.envia(r)
    this.reacoes = []
  }

  private manda(marca: Marca, m: EntradaNotch) {
    const s = JSON.stringify(m)
    if (this.ultimoEnvio.get(marca) === s) return
    this.ultimoEnvio.set(marca, s)
    this.deps.envia(m)
  }

  private montaEstado(): EntradaNotch {
    const comPedido = new Set<Id>()
    for (const e of this.execucoes.values()) if (e.estado === 'esperando') comPedido.add(e.agenteId)
    const trabalhando = new Set<Id>()
    for (const e of this.execucoes.values()) if (e.estado !== 'esperando') trabalhando.add(e.agenteId)
    const peso = { trabalhando: 0, esperando: 1, dormindo: 2 } as const
    const time: AgenteNotch[] = []
    for (const [id, a] of this.agentes) {
      if (a.pausado) continue
      const nome = linha(a.nome, LIMITES_NOTCH.nome)
      if (!nome) continue
      const estado = trabalhando.has(id) ? 'trabalhando' : comPedido.has(id) ? 'esperando' : 'dormindo'
      time.push({ id, nome, estado })
    }
    time.sort((x, y) => peso[x.estado] - peso[y.estado] || x.nome.localeCompare(y.nome, 'pt-BR'))
    return {
      v: 1,
      tipo: 'estado',
      time: time.slice(0, LIMITES_NOTCH.time),
      pedeVoce: Math.min(this.pedidos.size, 9999),
    }
  }

  private montaExecucoes(): EntradaNotch {
    const porAgente = new Map<Id, Execucao>()
    for (const e of this.execucoes.values()) {
      if (e.estado !== 'rodando') continue
      const atual = porAgente.get(e.agenteId)
      if (!atual || e.atualizadoEm > atual.atualizadoEm) porAgente.set(e.agenteId, e)
    }
    const lista: ExecucaoNotch[] = [...porAgente.values()]
      .sort((a, b) => b.atualizadoEm - a.atualizadoEm)
      .slice(0, EXECUCOES_MAX)
      .map((e) => ({
        id: e.id,
        agente: linha(this.nome(e.agenteId), LIMITES_NOTCH.nome) || 'Agente',
        passo: passoAtual(e),
      }))
    return { v: 1, tipo: 'execucoes', lista }
  }
}

/** O passo de agora, numa linha: o que está rodando, senão o último, senão o título. */
export function passoAtual(e: Pick<Execucao, 'passos' | 'titulo'>): string {
  const passos = e.passos ?? []
  const p = [...passos].reverse().find((x) => x.estado === 'rodando') ?? passos[passos.length - 1]
  return (
    linha(p?.texto ?? '', LIMITES_NOTCH.passo) || linha(e.titulo ?? '', LIMITES_NOTCH.passo) || 'Trabalhando'
  )
}

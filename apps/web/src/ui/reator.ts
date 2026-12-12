import { type Temperamento, trocaReacao } from './temperamento'

/** Quem manda: evento passa por cima de tudo, ponteiro de ocioso. */
export type Prioridade = 'evento' | 'ponteiro' | 'ocioso'
const PESO: Record<Prioridade, number> = { ocioso: 0, ponteiro: 1, evento: 2 }

export const MESMA_REACAO_MS = 8000
export const ENTRE_EVENTOS_MS = 1500

/** Uma reação do catálogo do mascote (duração em segundos, como no `<broto-pet>`). */
export interface InfoReacao {
  id: string
  grupo: string
  duracao: number
}

/** Um Broto na tela que sabe tocar reações. */
export interface AlvoReacao {
  el: HTMLElement | null
  /** toca a reação (id do catálogo ou expressão antiga) */
  toca: (id: string) => unknown
  temperamento?: () => Temperamento | undefined
}

export interface OpcoesReage {
  prioridade?: Prioridade
  /** toca só neste Broto (ponteiro em cima de um card) */
  so?: HTMLElement | null
  /**
   * reação ao que a pessoa fez (enviar uma mensagem): passa na frente da janela entre eventos
   * e segura os eventos do servidor até terminar, para o elogio e o riso não se perderem (#554)
   */
  daPessoa?: boolean
}

export interface OpcoesReator {
  agora?: () => number
  aleatorio?: () => number
  catalogo?: () => readonly InfoReacao[]
  movimentoReduzido?: () => boolean
  set?: (f: () => void, ms: number) => unknown
  clear?: (h: unknown) => void
}

/** Só olhar e plataforma continuam com movimento reduzido: sem pulos nem rodopios. */
const GRUPOS_REDUZIDO = new Set(['olhar', 'plataforma'])

interface Agente {
  alvos: Map<AlvoReacao, { peso: number; ate: number }>
  porReacao: Map<string, number>
  ultimoEvento: number
  /** até quando (ms) a reação da pessoa segura os eventos do servidor */
  pessoaAte: number
  pendente?: { reacao: string; opcoes: OpcoesReage; timer: unknown }
}

/**
 * Ponto único das reações: prioridade, intervalo mínimo (8 s por reação, 1,5 s entre eventos
 * do mesmo agente), troca pelo temperamento e `so`. Reações fora do catálogo (as expressões
 * antigas, como `heureux` e `swirl`) passam direto.
 */
export function criarReator(op: OpcoesReator = {}) {
  const agora = op.agora ?? (() => Date.now())
  const aleatorio = op.aleatorio ?? Math.random
  const set = op.set ?? ((f, ms) => setTimeout(f, ms))
  const clear = op.clear ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>))
  const movimentoReduzido =
    op.movimentoReduzido ??
    (() => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches)
  const catalogo =
    op.catalogo ??
    (() => {
      const C = typeof customElements !== 'undefined' ? customElements.get('broto-pet') : undefined
      return ((C as unknown as { reacoes?: InfoReacao[] } | undefined)?.reacoes ??
        []) as readonly InfoReacao[]
    })

  const agentes = new Map<string, Agente>()

  function agente(id: string): Agente {
    let a = agentes.get(id)
    if (!a) {
      a = { alvos: new Map(), porReacao: new Map(), ultimoEvento: Number.NEGATIVE_INFINITY, pessoaAte: 0 }
      agentes.set(id, a)
    }
    return a
  }

  function aplica(agenteId: string, reacao: string, opcoes: OpcoesReage, semJanela: boolean): boolean {
    const a = agentes.get(agenteId)
    if (!a || a.alvos.size === 0) return false
    const prioridade = opcoes.prioridade ?? 'evento'
    const daPessoa = opcoes.daPessoa === true
    const t0 = agora()
    const sorteio = aleatorio()
    let tocou = false
    const marcas: [string, Prioridade][] = []
    // a troca vale por Broto (o temperamento é do agente, mas o gesto de cada um é seu)
    for (const [alvo, estado] of a.alvos) {
      if (opcoes.so && alvo.el !== opcoes.so) continue
      const id = trocaReacao(alvo.temperamento?.() ?? vazio, reacao, () => sorteio)
      const info = catalogo().find((r) => r.id === id)
      if (!info) {
        // expressão ou ação antiga: toca como sempre
        alvo.toca(id)
        tocou = true
        continue
      }
      if (movimentoReduzido() && (prioridade === 'ocioso' || !GRUPOS_REDUZIDO.has(info.grupo))) continue
      const janela = semJanela ? 0 : ENTRE_EVENTOS_MS - (t0 - a.ultimoEvento)
      const espera = Math.max(janela, a.pessoaAte - t0)
      if (!daPessoa && prioridade === 'evento' && espera > 0) {
        // a última pendente vence, menos a da pessoa, que nunca fica pendente
        if (a.pendente) clear(a.pendente.timer)
        const pendente = { reacao, opcoes, timer: undefined as unknown }
        pendente.timer = set(() => {
          if (a.pendente === pendente) a.pendente = undefined
          aplica(agenteId, reacao, opcoes, true)
        }, espera)
        a.pendente = pendente
        return false
      }
      const ultima = a.porReacao.get(id)
      if (ultima !== undefined && t0 - ultima < MESMA_REACAO_MS) continue
      if (estado.ate > t0 && PESO[prioridade] < estado.peso) continue
      alvo.toca(id)
      estado.peso = PESO[prioridade]
      estado.ate = t0 + info.duracao * 1000
      marcas.push([id, prioridade])
      if (daPessoa) a.pessoaAte = Math.max(a.pessoaAte, t0 + info.duracao * 1000)
      tocou = true
    }
    // o intervalo vale entre chamadas, não entre os Brotos da mesma chamada
    for (const [id, p] of marcas) {
      a.porReacao.set(id, t0)
      if (p === 'evento') a.ultimoEvento = t0
    }
    return tocou
  }

  return {
    /** Registra um Broto do agente; devolve a função que o remove. */
    registra(agenteId: string, alvo: AlvoReacao): () => void {
      const a = agente(agenteId)
      a.alvos.set(alvo, { peso: 0, ate: 0 })
      return () => {
        a.alvos.delete(alvo)
        if (a.alvos.size === 0) {
          if (a.pendente) clear(a.pendente.timer)
          agentes.delete(agenteId)
        }
      }
    },
    /** Toca a reação nos Brotos do agente (ou só em `so`). Devolve se algum tocou. */
    reage(agenteId: string, reacao: string, opcoes: OpcoesReage = {}): boolean {
      return aplica(agenteId, reacao, opcoes, false)
    },
    /** Quando (ms) o agente reagiu a um evento pela última vez. */
    ultimoEvento: (agenteId: string) => agentes.get(agenteId)?.ultimoEvento ?? Number.NEGATIVE_INFINITY,
  }
}

const vazio: Temperamento = {
  intervalo: [10, 20],
  ociosas: {},
  ponteiro: 0,
  jeitoPonteiro: 'segue-ponteiro',
  troca: {},
}

export type Reator = ReturnType<typeof criarReator>

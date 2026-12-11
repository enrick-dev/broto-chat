import { duracaoReacao, intervaloMs, sorteia, type Temperamento } from './temperamento'

/** O que o agendador pergunta a cada Broto antes de mandar um gesto. */
export interface EstadoBroto {
  congelado: boolean
  foraDaTela: boolean
  tamanho: number
  /** pensando ou trabalhando: o motor já anima a ação */
  ocupado: boolean
  /** dormindo: nada, ou `cochila` raramente */
  dormindo?: boolean
  /** quando (ms) o Broto reagiu a um evento pela última vez */
  reacaoEventoEm: number
}

export interface AlvoAgendado {
  temperamento: () => Temperamento
  estado: () => EstadoBroto
  /** manda o gesto para o Broto */
  gesto: (id: string) => void
}

export interface Relogio {
  agora: () => number
  set: (f: () => void, ms: number) => unknown
  clear: (h: unknown) => void
}

export interface OpcoesAgendador {
  relogio?: Relogio
  aleatorio?: () => number
  movimentoReduzido?: () => boolean
  abaVisivel?: () => boolean
  /** hora local 0-23 */
  hora?: () => number
  maxJuntos?: number
}

export const ATRASO_INICIAL_MAX_MS = 6000
export const MAX_JUNTOS = 2
export const TAMANHO_MIN = 24
export const JANELA_EVENTO_MS = 4000
const TENTA_DE_NOVO_MS = 1500

const RELOGIO_REAL: Relogio = {
  agora: () => Date.now(),
  set: (f, ms) => setTimeout(f, ms),
  clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
}

/** Gestos de sono: de madrugada (0h a 6h, hora local) ganham peso para todos. */
const SONO = new Set(['boceja', 'cochila'])
export function fatorHora(hora: number, id: string): number {
  return hora >= 0 && hora < 6 && SONO.has(id) ? 2.5 : 1
}

/** Aplica a hora do dia aos pesos, sem mexer no temperamento original. */
export function comHora(t: Temperamento, hora: number): Temperamento {
  const ociosas: Record<string, number> = { ...t.ociosas }
  for (const id of Object.keys(ociosas)) ociosas[id] = (ociosas[id] ?? 0) * fatorHora(hora, id)
  // de madrugada todos podem bocejar ou cochilar, mesmo sem ter esses gestos de rotina
  if (hora >= 0 && hora < 6) for (const id of SONO) ociosas[id] ??= 0.5
  return { ...t, ociosas }
}

/** Gestos de quem está ocupado: raros, a cada 20 a 40 s. */
export const GESTOS_OCUPADO = ['confere-lista', 'carregando']
export const OCUPADO_MIN_MS = 20000
export const OCUPADO_MAX_MS = 40000
/** Quem dorme só cochila, e de longe em longe. */
export const DORMINDO_MS = 60000

/** Por que o Broto não deve reagir agora (ou null, se pode). */
export function motivoNaoReagir(
  e: EstadoBroto,
  agora: number,
  global: { movimentoReduzido: boolean; abaVisivel: boolean },
): string | null {
  if (global.movimentoReduzido) return 'movimento-reduzido'
  if (!global.abaVisivel) return 'aba-escondida'
  if (e.congelado) return 'congelado'
  if (e.foraDaTela) return 'fora-da-tela'
  if (e.tamanho < TAMANHO_MIN) return 'pequeno'
  if (agora - e.reacaoEventoEm < JANELA_EVENTO_MS) return 'reacao-recente'
  return null
}

/**
 * Agendador único dos gestos ociosos: um timer por Broto, no máximo 2 em gesto ao mesmo
 * tempo, primeiro gesto entre 0 e 6 s para não saírem todos juntos. Sem rAF.
 */
export function criarAgendador(op: OpcoesAgendador = {}) {
  const relogio = op.relogio ?? RELOGIO_REAL
  const aleatorio = op.aleatorio ?? Math.random
  const movimentoReduzido =
    op.movimentoReduzido ??
    (() => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches)
  const abaVisivel = op.abaVisivel ?? (() => typeof document === 'undefined' || !document.hidden)
  const hora = op.hora ?? (() => new Date().getHours())
  const max = op.maxJuntos ?? MAX_JUNTOS

  const emGesto = new Set<symbol>()
  const registros = new Map<symbol, { timer: unknown; ultimas: string[]; fim: unknown }>()

  function agenda(chave: symbol, alvo: AlvoAgendado, ms: number) {
    const r = registros.get(chave)
    if (!r) return
    r.timer = relogio.set(() => dispara(chave, alvo), ms)
  }

  function intervalo(alvo: AlvoAgendado) {
    const e = alvo.estado()
    if (e.ocupado) return OCUPADO_MIN_MS + aleatorio() * (OCUPADO_MAX_MS - OCUPADO_MIN_MS)
    if (e.dormindo) return DORMINDO_MS * (1 + aleatorio())
    return Math.max(1000, intervaloMs(alvo.temperamento(), aleatorio))
  }

  function dispara(chave: symbol, alvo: AlvoAgendado) {
    const r = registros.get(chave)
    if (!r) return
    const motivo = motivoNaoReagir(alvo.estado(), relogio.agora(), {
      movimentoReduzido: movimentoReduzido(),
      abaVisivel: abaVisivel(),
    })
    if (motivo) return agenda(chave, alvo, TENTA_DE_NOVO_MS + aleatorio() * 1000)
    // passou do limite: espera de 1 a 3 s
    if (emGesto.size >= max) return agenda(chave, alvo, 1000 + aleatorio() * 2000)
    const e = alvo.estado()
    const t = comHora(alvo.temperamento(), hora())
    const id = e.dormindo
      ? 'cochila'
      : e.ocupado
        ? (GESTOS_OCUPADO[Math.floor(aleatorio() * GESTOS_OCUPADO.length)] as string)
        : sorteia(t, r.ultimas, aleatorio)
    r.ultimas = [...r.ultimas, id].slice(-2)
    const dur = duracaoReacao(id)
    emGesto.add(chave)
    alvo.gesto(id)
    r.fim = relogio.set(() => emGesto.delete(chave), dur)
    agenda(chave, alvo, dur + intervalo(alvo))
  }

  return {
    /** Registra um Broto; devolve a função que o remove. */
    registra(alvo: AlvoAgendado): () => void {
      const chave = Symbol('broto')
      registros.set(chave, { timer: undefined, ultimas: [], fim: undefined })
      agenda(chave, alvo, aleatorio() * ATRASO_INICIAL_MAX_MS)
      return () => {
        const r = registros.get(chave)
        if (!r) return
        relogio.clear(r.timer)
        relogio.clear(r.fim)
        emGesto.delete(chave)
        registros.delete(chave)
      }
    },
    /** Quantos Brotos estão em gesto agora. */
    juntos: () => emGesto.size,
    tamanho: () => registros.size,
  }
}

export type Agendador = ReturnType<typeof criarAgendador>

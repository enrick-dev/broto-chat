import { EXPRESSOES_BROTO } from '@broto/tipos'

export type JeitoPonteiro =
  | 'segue-ponteiro'
  | 'encara-ponteiro'
  | 'vigia-ponteiro'
  | 'brinca-ponteiro'
  | 'ignora-ponteiro'

/** Personalidade de movimento do agente (calculada, nunca guardada). */
export interface Temperamento {
  /** segundos entre gestos ociosos: [mínimo, máximo] */
  intervalo: [number, number]
  /** peso de cada reação ociosa (id → peso); ausente = não usa */
  ociosas: Record<string, number>
  /** chance de reagir quando o mouse para no card (0 a 1) */
  ponteiro: number
  /** qual reação de ponteiro prefere */
  jeitoPonteiro: JeitoPonteiro
  /** troca de reação de evento por uma do jeito dele (ex.: comemora → saltita) */
  troca: Record<string, string>
  /** chance (0 a 1) de a troca valer; ausente = sempre */
  trocaChance?: Record<string, number>
}

/** Duração (ms) de cada reação do catálogo, da tabela do briefing da #416. */
export const DURACAO_REACAO: Record<string, number> = {
  'olha-esquerda': 1600,
  'olha-direita': 1600,
  'olha-cima': 1800,
  'olha-baixo': 1800,
  'olha-horizonte': 3800,
  'varre-sala': 3400,
  espiadinha: 1500,
  'olha-por-cima-do-ombro': 2400,
  'segue-mosca': 3400,
  'olha-o-ceu': 2800,
  'revira-olhos': 1800,
  desconfia: 2400,
  'olha-diagonal': 2000,
  'olha-chao': 1900,
  espreguica: 2800,
  boceja: 2600,
  cochila: 3400,
  balanca: 2800,
  pulinho: 1100,
  rodopio: 1400,
  'respira-fundo': 3000,
  suspira: 2400,
  saltita: 2200,
  'inclina-curioso': 2200,
  'estica-para-ver': 2200,
  timido: 2600,
  'confere-lista': 3200,
  carregando: 3000,
}

/** Gestos que o agendador pode sortear. Duração desconhecida vale 2,5 s. */
export const duracaoReacao = (id: string) => DURACAO_REACAO[id] ?? 2500

type Pesos = Record<string, number>
interface Base {
  intervalo: [number, number]
  gestos: string[]
  ponteiro: number
  jeito: JeitoPonteiro
  troca?: Record<string, string>
  trocaChance?: Record<string, number>
}

/** Perfil base por expressão (tabela do briefing da #416). */
const BASE: Record<(typeof EXPRESSOES_BROTO)[number], Base> = {
  neutre: {
    intervalo: [10, 22],
    gestos: ['olha-esquerda', 'olha-direita', 'varre-sala', 'olha-horizonte'],
    ponteiro: 0.4,
    jeito: 'segue-ponteiro',
  },
  heureux: {
    intervalo: [8, 18],
    gestos: ['balanca', 'olha-o-ceu', 'pulinho', 'varre-sala'],
    ponteiro: 0.6,
    jeito: 'segue-ponteiro',
    troca: { concorda: 'pulinho' },
  },
  attentif: {
    intervalo: [9, 20],
    gestos: ['varre-sala', 'olha-cima', 'estica-para-ver', 'olha-baixo'],
    ponteiro: 0.7,
    jeito: 'encara-ponteiro',
  },
  curieux: {
    intervalo: [7, 16],
    gestos: ['inclina-curioso', 'espiadinha', 'estica-para-ver', 'segue-mosca', 'olha-diagonal'],
    ponteiro: 0.8,
    jeito: 'segue-ponteiro',
    troca: { 'chegou-mensagem': 'estica-para-ver' },
  },
  excite: {
    intervalo: [6, 14],
    gestos: ['balanca', 'pulinho', 'rodopio', 'segue-mosca'],
    ponteiro: 0.8,
    jeito: 'brinca-ponteiro',
    troca: { comemora: 'saltita' },
  },
  fier: {
    intervalo: [12, 24],
    gestos: ['olha-horizonte', 'respira-fundo', 'olha-cima'],
    ponteiro: 0.3,
    jeito: 'encara-ponteiro',
    troca: { comemora: 'orgulhoso' },
  },
  timide: {
    intervalo: [14, 28],
    gestos: ['olha-chao', 'espiadinha', 'olha-baixo'],
    ponteiro: 0.3,
    jeito: 'vigia-ponteiro',
    troca: { ri: 'timido' },
  },
  mefiant: {
    intervalo: [10, 22],
    gestos: ['olha-por-cima-do-ombro', 'desconfia', 'varre-sala'],
    ponteiro: 0.6,
    jeito: 'vigia-ponteiro',
    troca: { concorda: 'desconfia' },
    trocaChance: { concorda: 0.25 },
  },
  blase: {
    intervalo: [16, 32],
    gestos: ['revira-olhos', 'suspira', 'olha-o-ceu', 'boceja'],
    ponteiro: 0.2,
    jeito: 'ignora-ponteiro',
    troca: { comemora: 'pulinho' },
  },
  somnolent: {
    intervalo: [18, 36],
    gestos: ['boceja', 'cochila', 'olha-horizonte'],
    ponteiro: 0.2,
    jeito: 'segue-ponteiro',
  },
}

/** FNV-1a de 32 bits: o mesmo texto dá sempre o mesmo número. */
export function fnv1a(texto: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

/** Gerador pseudoaleatório estável (mulberry32) a partir de uma semente. */
export function aleatorioDe(semente: number): () => number {
  let a = semente >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const MIN_OCIOSAS = 3

const memo = new Map<string, Temperamento>()

/**
 * Temperamento do agente: o perfil base da expressão, com variação estável pelo id
 * (intervalo ±20%, pesos ±30%, zera até 2 gestos), nunca com menos de 3 gestos.
 * Puro e memorizado: o mesmo (id, expressão) devolve o mesmo objeto.
 */
export function temperamento(agenteId: string, expressao?: string): Temperamento {
  const chave = `${agenteId}\u0000${expressao ?? ''}`
  const guardado = memo.get(chave)
  if (guardado) return guardado
  const exp = (EXPRESSOES_BROTO as readonly string[]).includes(expressao ?? '')
    ? (expressao as (typeof EXPRESSOES_BROTO)[number])
    : 'neutre'
  const base = BASE[exp]
  const rnd = aleatorioDe(fnv1a(chave))
  const pesos: Pesos = {}
  for (const id of base.gestos) pesos[id] = 0.7 + rnd() * 0.6
  const zerar = Math.min(Math.floor(rnd() * 3), Math.max(0, base.gestos.length - MIN_OCIOSAS))
  for (let i = 0; i < zerar; i++) {
    const vivos = Object.keys(pesos)
    const alvo = vivos[Math.floor(rnd() * vivos.length)]
    if (alvo) delete pesos[alvo]
  }
  const f = 0.8 + rnd() * 0.4
  const t: Temperamento = {
    intervalo: [Math.round(base.intervalo[0] * f * 10) / 10, Math.round(base.intervalo[1] * f * 10) / 10],
    ociosas: pesos,
    ponteiro: base.ponteiro,
    jeitoPonteiro: base.jeito,
    troca: base.troca ?? {},
    ...(base.trocaChance ? { trocaChance: base.trocaChance } : {}),
  }
  memo.set(chave, t)
  return t
}

/** Intervalo sorteado (ms) entre dois gestos ociosos. */
export function intervaloMs(t: Temperamento, aleatorio: () => number): number {
  const [min, max] = t.intervalo
  return (min + aleatorio() * (max - min)) * 1000
}

/**
 * Sorteia o próximo gesto pelos pesos, sem repetir os dois últimos
 * (a menos que sobrem menos de 2 opções). `aleatorio` devolve números em [0, 1).
 */
export function sorteia(t: Temperamento, ultimas: readonly string[], aleatorio: () => number): string {
  const evitar = ultimas.slice(-2)
  const todas = Object.entries(t.ociosas)
  let opcoes = todas.filter(([id]) => !evitar.includes(id))
  if (opcoes.length === 0) opcoes = todas
  const total = opcoes.reduce((s, [, p]) => s + p, 0)
  let ponto = aleatorio() * total
  for (const [id, p] of opcoes) {
    ponto -= p
    if (ponto < 0) return id
  }
  return (opcoes[opcoes.length - 1] as [string, number])[0]
}

/** Aplica a troca do temperamento a uma reação de evento (`aleatorio` decide a chance). */
export function trocaReacao(t: Temperamento, reacao: string, aleatorio: () => number = Math.random): string {
  const alvo = t.troca[reacao]
  if (!alvo) return reacao
  const chance = t.trocaChance?.[reacao] ?? 1
  return aleatorio() < chance ? alvo : reacao
}

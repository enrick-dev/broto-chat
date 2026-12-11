import { EXPRESSOES_BROTO } from '@broto/tipos'

/** Um gesto ocioso do catálogo do mascote, com o peso no sorteio e a duração aproximada. */
export interface GestoOcioso {
  id: string
  peso: number
  /** duração aproximada em ms, para saber quando o Broto terminou */
  duracaoMs: number
}

export interface Temperamento {
  /** intervalo médio entre gestos, em ms */
  intervaloMs: number
  ociosas: GestoOcioso[]
}

/** Gestos ociosos que o agendador pode sortear (ids do catálogo do broto-pet.js). */
export const GESTOS_OCIOSOS: Record<string, number> = {
  'olha-esquerda': 2200,
  'olha-direita': 2200,
  'olha-cima': 2200,
  'olha-baixo': 2200,
  'olha-horizonte': 3000,
  'varre-sala': 3500,
  espiadinha: 2500,
  'olha-por-cima-do-ombro': 3000,
  'segue-mosca': 3500,
  'olha-o-ceu': 3000,
  'revira-olhos': 2200,
  desconfia: 2800,
  espreguica: 3500,
  boceja: 3200,
  cochila: 4500,
  balanca: 2500,
  pulinho: 1500,
  encolhe: 2000,
  'inclina-curioso': 2500,
  'respira-fundo': 3000,
  suspira: 2800,
  timido: 2800,
  'piscada-dupla': 1500,
  saltita: 2500,
  'olha-diagonal': 2200,
  'olha-chao': 2400,
}

type Pesos = Record<string, number>

const BASE: Record<(typeof EXPRESSOES_BROTO)[number], { intervaloMs: number; pesos: Pesos }> = {
  neutre: {
    intervaloMs: 9000,
    pesos: {
      'olha-esquerda': 3,
      'olha-direita': 3,
      'olha-horizonte': 2,
      'respira-fundo': 2,
      balanca: 2,
      'piscada-dupla': 1,
      'olha-baixo': 1,
    },
  },
  heureux: {
    intervaloMs: 7000,
    pesos: { pulinho: 3, saltita: 3, balanca: 2, 'piscada-dupla': 2, 'olha-cima': 1, 'olha-diagonal': 1 },
  },
  attentif: {
    intervaloMs: 8000,
    pesos: {
      'olha-esquerda': 3,
      'olha-direita': 3,
      'varre-sala': 3,
      'olha-horizonte': 2,
      'inclina-curioso': 1,
      'olha-diagonal': 1,
    },
  },
  curieux: {
    intervaloMs: 6500,
    pesos: {
      'inclina-curioso': 3,
      'segue-mosca': 3,
      espiadinha: 2,
      'olha-cima': 2,
      'olha-diagonal': 2,
      'olha-baixo': 1,
    },
  },
  excite: {
    intervaloMs: 5500,
    pesos: { pulinho: 3, saltita: 3, balanca: 2, 'olha-cima': 2, 'segue-mosca': 1, 'piscada-dupla': 1 },
  },
  fier: {
    intervaloMs: 10000,
    pesos: {
      'respira-fundo': 3,
      'olha-horizonte': 3,
      'olha-o-ceu': 2,
      'olha-esquerda': 1,
      'olha-direita': 1,
      'piscada-dupla': 1,
    },
  },
  timide: {
    intervaloMs: 11000,
    pesos: {
      timido: 3,
      encolhe: 3,
      'olha-chao': 3,
      'olha-baixo': 2,
      espiadinha: 2,
      'olha-por-cima-do-ombro': 1,
    },
  },
  mefiant: {
    intervaloMs: 8500,
    pesos: {
      desconfia: 3,
      'olha-por-cima-do-ombro': 3,
      'olha-esquerda': 2,
      'olha-direita': 2,
      'varre-sala': 2,
      'revira-olhos': 1,
    },
  },
  blase: {
    intervaloMs: 12000,
    pesos: {
      'revira-olhos': 3,
      suspira: 3,
      boceja: 2,
      'olha-o-ceu': 2,
      'olha-baixo': 1,
      'olha-horizonte': 1,
    },
  },
  somnolent: {
    intervaloMs: 13000,
    pesos: { boceja: 3, cochila: 3, espreguica: 3, suspira: 2, 'respira-fundo': 2, 'olha-baixo': 1 },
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
 * (intervalo ±20%, pesos ±30%, zera 1 ou 2 gestos), nunca com menos de 3 gestos.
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
  const ids = Object.keys(base.pesos)
  let ociosas: GestoOcioso[] = ids.map((id) => ({
    id,
    peso: (base.pesos[id] ?? 1) * (0.7 + rnd() * 0.6),
    duracaoMs: GESTOS_OCIOSOS[id] ?? 2500,
  }))
  const zerar = Math.min(1 + Math.floor(rnd() * 2), Math.max(0, ids.length - MIN_OCIOSAS))
  for (let i = 0; i < zerar; i++) {
    const vivos = ociosas.filter((o) => o.peso > 0)
    const alvo = vivos[Math.floor(rnd() * vivos.length)]
    if (alvo) alvo.peso = 0
  }
  ociosas = ociosas.filter((o) => o.peso > 0)
  const t: Temperamento = {
    intervaloMs: Math.round(base.intervaloMs * (0.8 + rnd() * 0.4)),
    ociosas,
  }
  memo.set(chave, t)
  return t
}

/**
 * Sorteia o próximo gesto pelos pesos, sem repetir os dois últimos
 * (a menos que sobrem menos de 2 opções). `aleatorio` devolve números em [0, 1).
 */
export function sorteia(t: Temperamento, ultimas: readonly string[], aleatorio: () => number): string {
  const evitar = ultimas.slice(-2)
  let opcoes = t.ociosas.filter((o) => !evitar.includes(o.id))
  if (opcoes.length === 0) opcoes = t.ociosas
  const total = opcoes.reduce((s, o) => s + o.peso, 0)
  let ponto = aleatorio() * total
  for (const o of opcoes) {
    ponto -= o.peso
    if (ponto < 0) return o.id
  }
  return (opcoes[opcoes.length - 1] as GestoOcioso).id
}

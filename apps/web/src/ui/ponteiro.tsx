import { type ReactNode, type RefObject, useEffect, useRef } from 'react'
import { reage } from './Broto'
import { type JeitoPonteiro, temperamento } from './temperamento'

export const PAUSA_MS = 600
export const REPETE_MS = 10000
export const VELOCIDADE_RAPIDA = 1500
export const INSISTE_MS = 3000

export interface OpcoesPonteiro {
  /** a reação de ponteiro, sempre só no Broto do card */
  toca: (reacao: string) => void
  chance: number
  jeito: JeitoPonteiro
  /** o agente está pensando ou trabalhando */
  ocupado: () => boolean
  /** o temperamento brincalhão (animado, curioso, feliz) ou desconfiado */
  brinca: boolean
  /** mouse rápido vira brinca ou vigia (padrão sim; em listas, não, para não virar onda) */
  rapido?: boolean
  agora?: () => number
  aleatorio?: () => number
  set?: (f: () => void, ms: number) => unknown
  clear?: (h: unknown) => void
}

/**
 * O que o ponteiro faz no card de um agente: pausa de 600 ms vira reação (com a chance do
 * temperamento), depois nada por 10 s; mouse rápido vira brinca ou vigia; agente ocupado e
 * mouse insistindo por mais de 3 s vira `ignora-ponteiro`, uma vez.
 */
export function criarPonteiro(op: OpcoesPonteiro) {
  const agora = op.agora ?? (() => Date.now())
  const aleatorio = op.aleatorio ?? Math.random
  const set = op.set ?? ((f, ms) => setTimeout(f, ms))
  const clear = op.clear ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>))
  let pausa: unknown
  let insiste: unknown
  let ultima = Number.NEGATIVE_INFINITY
  let ultimoMov: { x: number; y: number; t: number } | undefined
  let ignorou = false

  const livre = () => agora() - ultima >= REPETE_MS
  const marca = () => {
    ultima = agora()
  }

  function agendaPausa() {
    clear(pausa)
    pausa = set(() => {
      if (op.ocupado() || !livre()) return
      if (aleatorio() < op.chance) {
        op.toca(op.jeito)
        marca()
      }
    }, PAUSA_MS)
  }

  return {
    entra() {
      ignorou = false
      ultimoMov = undefined
      agendaPausa()
      clear(insiste)
      insiste = set(() => {
        if (op.ocupado() && !ignorou) {
          ignorou = true
          op.toca('ignora-ponteiro')
        }
      }, INSISTE_MS)
    },
    mexe(x: number, y: number) {
      const t = agora()
      if (ultimoMov && t > ultimoMov.t) {
        const v = (Math.hypot(x - ultimoMov.x, y - ultimoMov.y) / (t - ultimoMov.t)) * 1000
        if (op.rapido !== false && v > VELOCIDADE_RAPIDA && livre() && !op.ocupado()) {
          op.toca(op.brinca ? 'brinca-ponteiro' : 'vigia-ponteiro')
          marca()
        }
      }
      ultimoMov = { x, y, t }
      // mexeu: a pausa recomeça
      if (livre()) agendaPausa()
    },
    sai() {
      clear(pausa)
      clear(insiste)
      ultimoMov = undefined
    },
  }
}

const BRINCALHAO = new Set(['excite', 'curieux', 'heureux'])

/**
 * Ponteiro no card do agente (lista, galeria, cabeçalho da conversa), não no Broto de 18 px.
 * Só com `(hover: hover)`. A reação toca só no Broto grande do card (`.broto` dentro dele).
 */
export function usePonteiroNoCard(
  ref: RefObject<HTMLElement | null>,
  agenteId: string | undefined,
  opcoes: { expressao?: string | undefined; ocupado?: boolean; rapido?: boolean } = {},
) {
  const { expressao, ocupado = false, rapido = true } = opcoes
  useEffect(() => {
    const card = ref.current
    if (!card || !agenteId) return
    if (typeof matchMedia !== 'function' || !matchMedia('(hover: hover)').matches) return
    const t = temperamento(agenteId, expressao)
    const p = criarPonteiro({
      toca: (r) =>
        reage(agenteId, r, { prioridade: 'ponteiro', so: card.querySelector<HTMLElement>('.broto') }),
      chance: t.ponteiro,
      jeito: t.jeitoPonteiro,
      ocupado: () => ocupado,
      brinca: BRINCALHAO.has(expressao ?? 'neutre'),
      rapido,
    })
    const move = (e: PointerEvent) => p.mexe(e.clientX, e.clientY)
    card.addEventListener('pointerenter', p.entra)
    card.addEventListener('pointermove', move)
    card.addEventListener('pointerleave', p.sai)
    return () => {
      p.sai()
      card.removeEventListener('pointerenter', p.entra)
      card.removeEventListener('pointermove', move)
      card.removeEventListener('pointerleave', p.sai)
    }
  }, [ref, agenteId, expressao, ocupado, rapido])
}

/** Um `<li>` de agente que reage ao ponteiro (para listas, onde não dá para usar o hook em cada item). */
export function ItemComPonteiro({
  agenteId,
  expressao,
  ocupado,
  className,
  children,
}: {
  agenteId: string | undefined
  expressao?: string | undefined
  ocupado?: boolean
  className?: string
  children: ReactNode
}) {
  const ref = useRef<HTMLLIElement>(null)
  usePonteiroNoCard(ref, agenteId, { expressao, ocupado: ocupado ?? false })
  return (
    <li ref={ref} className={className}>
      {children}
    </li>
  )
}

import { ESTADO_BROTO, type EstadoAgente, EXPRESSOES_BROTO, NOME_EXPRESSAO } from '@broto/tipos'
import { useEffect, useRef } from 'react'
import type { BrotoPetElement } from '../broto.d'

/** A cor de cada Broto em hexadecimal, para o nome do autor e outros detalhes de texto. */
export const COR_HEX: Record<string, string> = {
  ouro: '#f2c94c',
  orange: '#ff8a3d',
  rose: '#ff6fa8',
  violet: '#9b7bff',
  bleu: '#4a95ff',
  turquoise: '#2ec4b6',
  vert: '#34c77b',
  ambre: '#ffb547',
}

/**
 * Reações de um agente que todos os Brotos dele mostram ao mesmo tempo (lista, conversa,
 * galeria): aprovou, aprendeu algo, terminou uma tarefa.
 */
const ouvintes = new Map<string, Set<(r: string) => void>>()

export function reage(agenteId: string, reacao: string) {
  for (const f of ouvintes.get(agenteId) ?? []) f(reacao)
}

/** O Broto animado (Web Component do broto-chat-mascot). */
export function Broto({
  cor = 'ouro',
  estado = 'parado',
  tamanho = 28,
  seguir = false,
  expressao,
  olhar,
  interativo = false,
  agenteId,
  reacao,
}: {
  cor?: string
  estado?: EstadoAgente
  tamanho?: number
  seguir?: boolean
  /** expressão de repouso (a personalidade do agente) */
  expressao?: string | undefined
  /** olhar parado: cima, baixo, esquerda, direita */
  olhar?: string | undefined
  /** reage ao ponteiro: atento, feliz no clique, contente com carinho */
  interativo?: boolean
  /** recebe as reações deste agente */
  agenteId?: string | undefined
  /** reação ao montar (um agente que acabou de nascer, por exemplo) */
  reacao?: string | undefined
}) {
  const ref = useRef<BrotoPetElement>(null)
  useEffect(() => {
    if (!agenteId) return
    const f = (r: string) => ref.current?.reage?.(r)
    let l = ouvintes.get(agenteId)
    if (!l) {
      l = new Set()
      ouvintes.set(agenteId, l)
    }
    l.add(f)
    return () => {
      l?.delete(f)
    }
  }, [agenteId])
  useEffect(() => {
    if (!reacao) return
    // o elemento termina de montar no próximo quadro
    const t = setTimeout(() => ref.current?.reage?.(reacao), 120)
    return () => clearTimeout(t)
  }, [reacao])
  return (
    <span
      className={`broto ${interativo ? 'broto-interativo' : ''}`}
      style={{ width: tamanho, height: tamanho }}
      aria-hidden="true"
    >
      <broto-pet
        ref={ref}
        color={cor}
        state={ESTADO_BROTO[estado] ?? 'idle'}
        size={tamanho}
        follow={seguir || undefined}
        interactive={interativo || undefined}
        {...(expressao ? { expression: expressao } : {})}
        {...(olhar ? { look: olhar } : {})}
      />
    </span>
  )
}

/** Escolha da personalidade: cada expressão aparece no próprio Broto do agente. */
export function EscolheExpressao({
  cor,
  valor,
  muda,
  previa,
  colunas = 3,
}: {
  cor: string
  valor: string
  muda: (e: string) => void
  /** ao passar o mouse, o Broto grande mostra a personalidade antes de escolher */
  previa?: (e: string | null) => void
  colunas?: number
}) {
  return (
    <fieldset
      className="expressoes"
      aria-label="Personalidade do Broto"
      style={{ gridTemplateColumns: `repeat(${colunas}, minmax(0, 1fr))` }}
      onMouseLeave={() => previa?.(null)}
    >
      {EXPRESSOES_BROTO.map((e) => (
        <button
          key={e}
          type="button"
          aria-pressed={valor === e}
          className={valor === e ? 'sel' : ''}
          onClick={() => muda(e)}
          onMouseEnter={() => previa?.(e)}
          onFocus={() => previa?.(e)}
          onBlur={() => previa?.(null)}
        >
          <Broto cor={cor} expressao={e} tamanho={44} />
          <span>{NOME_EXPRESSAO[e]}</span>
        </button>
      ))}
    </fieldset>
  )
}

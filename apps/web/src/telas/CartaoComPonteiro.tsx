import { type ReactNode, useRef } from 'react'
import { usePonteiroNoCard } from '../ui/ponteiro'

/** pensando ou trabalhando: o ponteiro insistindo vira `ignora-ponteiro` */
export const agenteOcupado = (estado?: string) => estado === 'pensando' || estado === 'trabalhando'

/**
 * Um card de agente (linha da Equipe, identidade no painel da conversa) que reage ao ponteiro.
 * A reação toca só no primeiro Broto dentro dele; sem `(hover: hover)` não faz nada.
 */
export function CartaoComPonteiro({
  agente,
  className,
  rapido = true,
  children,
}: {
  agente: { id: string; estado?: string; expressao?: string | undefined; pausado?: boolean }
  className?: string
  /** em listas, `false`: só a pausa de 600 ms reage (mouse passando rápido não vira onda) */
  rapido?: boolean
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  // pausado dorme: não reage ao ponteiro
  usePonteiroNoCard(ref, agente.pausado ? undefined : agente.id, {
    expressao: agente.expressao,
    ocupado: agenteOcupado(agente.estado),
    rapido,
  })
  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  )
}

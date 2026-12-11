import { type LimitesComando, rodaComLimites as roda } from '@broto/tipos/comando'

export type { ResultadoComando } from '@broto/tipos/comando'

export const LIMITES_COMANDO = { segundos: 60, maxSaidaKb: 256 }

export const rodaComLimites = (
  cmd: string[],
  opcoes: Parameters<typeof roda>[1],
  limites: LimitesComando = LIMITES_COMANDO,
) => roda(cmd, opcoes, limites)

export function avisoDeEstouro(estouro: 'tempo' | 'saida', limites: LimitesComando) {
  return estouro === 'tempo'
    ? `[comando encerrado: passou de ${limites.segundos} s]`
    : `[comando encerrado: a saída passou de ${limites.maxSaidaKb} KB]`
}

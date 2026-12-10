/** Limites de tempo e cancelamento: uma chamada que trava não segura a execução para sempre. */

export class TempoEsgotado extends Error {
  constructor(rotulo: string, ms: number) {
    super(`${rotulo} passou de ${Math.round(ms / 1000)} s e foi cortado (timed out)`)
    this.name = 'TempoEsgotado'
  }
}

/**
 * Roda `fn` com um sinal próprio: aborta quando `pai` aborta (uma pessoa parou) ou quando passa
 * de `ms` (então rejeita com TempoEsgotado). A pessoa parar nunca vira TempoEsgotado.
 */
export async function comLimite<T>(
  rotulo: string,
  ms: number,
  pai: AbortSignal | undefined,
  fn: (sinal: AbortSignal) => Promise<T>,
): Promise<T> {
  const ctrl = new AbortController()
  const aoParar = () => ctrl.abort()
  if (pai?.aborted) ctrl.abort()
  else pai?.addEventListener('abort', aoParar, { once: true })
  let estourou = false
  let timer: ReturnType<typeof setTimeout> | undefined
  const limite = new Promise<never>((_, rejeita) => {
    timer = setTimeout(() => {
      estourou = true
      ctrl.abort()
      rejeita(new TempoEsgotado(rotulo, ms))
    }, ms)
  })
  try {
    return await Promise.race([fn(ctrl.signal), limite])
  } catch (erro) {
    if (estourou && !(erro instanceof TempoEsgotado)) throw new TempoEsgotado(rotulo, ms)
    throw erro
  } finally {
    clearTimeout(timer)
    pai?.removeEventListener('abort', aoParar)
  }
}

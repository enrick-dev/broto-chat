import { describe, expect, test } from 'bun:test'
import { comLimite, TempoEsgotado } from './limite'

const espera = (ms: number, s: AbortSignal) =>
  new Promise<string>((ok, no) => {
    const t = setTimeout(() => ok('ok'), ms)
    s.addEventListener('abort', () => {
      clearTimeout(t)
      no(new Error('abortou'))
    })
  })

describe('comLimite', () => {
  test('devolve o resultado quando termina a tempo', async () => {
    expect(await comLimite('x', 200, undefined, (s) => espera(5, s))).toBe('ok')
  })
  test('estoura o tempo, aborta o sinal e diz "timed out"', async () => {
    let sinal: AbortSignal | undefined
    const r = comLimite('A ferramenta', 20, undefined, (s) => {
      sinal = s
      return espera(1000, s)
    })
    await expect(r).rejects.toBeInstanceOf(TempoEsgotado)
    await expect(r).rejects.toThrow(/timed out/)
    expect(sinal?.aborted).toBe(true)
  })
  test('quando uma pessoa para, o sinal aborta e não vira tempo esgotado', async () => {
    const pai = new AbortController()
    const r = comLimite('x', 1000, pai.signal, (s) => espera(1000, s))
    pai.abort()
    await expect(r).rejects.toThrow('abortou')
  })
  test('sinal já abortado entra abortado', async () => {
    const pai = new AbortController()
    pai.abort()
    let abortado = false
    await comLimite('x', 100, pai.signal, async (s) => {
      abortado = s.aborted
    })
    expect(abortado).toBe(true)
  })
})

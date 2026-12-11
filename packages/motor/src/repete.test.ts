import { describe, expect, test } from 'bun:test'
import { comRepeticao, ehTransitorio, recuo } from './repete'

const p = { repeticoes: 2, recuoMs: 100, recuoMaxMs: 250 }

describe('repete', () => {
  test('classifica erros', () => {
    for (const m of ['429', 'HTTP 503', 'ECONNRESET', 'fetch failed', 'rate limit']) {
      expect(ehTransitorio(new Error(m))).toBe(true)
    }
    for (const m of ['401', '400 bad request', '403', 'A resposta passou de 30 s (timed out)']) {
      expect(ehTransitorio(new Error(m))).toBe(false)
    }
  })

  test('recuo dobra e respeita o teto', () => {
    const z = () => 0
    expect([0, 1, 2, 3].map((i) => recuo(p, i, z))).toEqual([100, 200, 250, 250])
  })

  test('parar durante a espera encerra sem nova chamada', async () => {
    const ctrl = new AbortController()
    let n = 0
    await expect(
      comRepeticao(
        async () => {
          n++
          throw new Error('503')
        },
        p,
        { sinal: ctrl.signal, dorme: async () => ctrl.abort() },
      ),
    ).rejects.toThrow('503')
    expect(n).toBe(1)
  })
})

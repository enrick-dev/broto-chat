import { describe, expect, test } from 'bun:test'
import { Pendentes } from './sso'

describe('Pendentes (state do SSO)', () => {
  const base = { workspaceId: 'w', verificador: 'v', nonce: 'n' }

  test('usa uma vez só', () => {
    const p = new Pendentes()
    const state = p.guarda(base)
    expect(p.pega(state)?.nonce).toBe('n')
    expect(p.pega(state)).toBeNull()
  })

  test('state desconhecido ou vazio não passa', () => {
    const p = new Pendentes()
    p.guarda(base)
    expect(p.pega('')).toBeNull()
    expect(p.pega('inventado')).toBeNull()
  })

  test('state expirado não passa', () => {
    const p = new Pendentes()
    const state = p.guarda(base)
    const real = Date.now
    Date.now = () => real() + 11 * 60_000
    try {
      expect(p.pega(state)).toBeNull()
    } finally {
      Date.now = real
    }
  })

  test('states são diferentes entre si', () => {
    const p = new Pendentes()
    expect(p.guarda(base)).not.toBe(p.guarda(base))
  })
})

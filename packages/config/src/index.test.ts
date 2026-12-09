import { expect, test } from 'bun:test'
import { config } from './index'

test('usa os padrões quando nada é informado', () => {
  const c = config({})
  expect(c.PORT).toBe(3000)
  expect(c.NODE_ENV).toBe('development')
})

test('recusa um segredo curto', () => {
  expect(() => config({ BROTO_SECRET: 'curto' })).toThrow(/Configuração inválida/)
})

import { describe, expect, test } from 'bun:test'
import { config, enderecoLocal } from './index'

test('usa os padrões quando nada é informado', () => {
  const c = config({})
  expect(c.PORT).toBe(3000)
  expect(c.NODE_ENV).toBe('development')
})

test('recusa um segredo curto', () => {
  expect(() => config({ BROTO_SECRET: 'curto' })).toThrow(/Configuração inválida/)
})

describe('enderecoLocal', () => {
  test('locais', () => {
    for (const u of ['http://localhost:3000', 'http://127.0.0.1:3000', 'http://10.1.2.3', 'http://192.168.0.5', 'http://172.20.1.1', 'http://mac.local'])
      expect(enderecoLocal(u)).toBe(true)
  })
  test('nome de host que começa com número não é local', () => {
    for (const u of ['https://10.empresa.com', 'https://127.exemplo.com', 'https://192.168.exemplo.com', 'https://172.16.exemplo.com', 'https://x.ts.net', 'http://10.0.0.999', 'http://172.32.0.1'])
      expect(enderecoLocal(u)).toBe(false)
  })
})

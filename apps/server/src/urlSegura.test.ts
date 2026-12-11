import { describe, expect, test } from 'bun:test'
import { urlInsegura } from './urlSegura'

describe('urlInsegura', () => {
  test('https e máquina local são seguros', () => {
    for (const u of [
      'https://broto.exemplo.com',
      'http://localhost:3000',
      'http://127.0.0.1:3000',
      'http://[::1]:3000',
    ])
      expect(urlInsegura(u)).toBe(false)
  })
  test('tailnet é segura', () => {
    for (const u of ['http://100.101.2.3:3000', 'http://mac.tail1234.ts.net:3000'])
      expect(urlInsegura(u)).toBe(false)
  })
  test('http público é inseguro', () => {
    for (const u of [
      'http://broto.exemplo.com',
      'http://8.8.8.8:3000',
      'http://100.10.2.3',
      'http://localhost.evil.com',
      'lixo',
    ])
      expect(urlInsegura(u)).toBe(true)
  })
})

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

test('erros saem em português, uma linha por variável, sem o valor', () => {
  let msg = ''
  try {
    config({
      PORT: 'abc',
      BROTO_SECRET: 'curto',
      PUBLIC_URL: 'nao-e-url',
      TRUST_PROXY: 'talvez',
      SMTP_URL: 'http://u:senhasecreta@h',
    })
  } catch (e) {
    msg = (e as Error).message
  }
  expect(msg).toContain('- PORT: valor inválido, esperava um número')
  expect(msg).toContain('- BROTO_SECRET: precisa de pelo menos 32 caracteres')
  expect(msg).toContain('- PUBLIC_URL: precisa ser um endereço completo')
  expect(msg).toContain('- TRUST_PROXY: use um destes valores: true, false')
  expect(msg).toContain('- SMTP_URL: use smtp:// ou smtps://')
  expect(msg).not.toContain('senhasecreta')
})

describe('enderecoLocal', () => {
  test('locais', () => {
    for (const u of [
      'http://localhost:3000',
      'http://127.0.0.1:3000',
      'http://10.1.2.3',
      'http://192.168.0.5',
      'http://172.20.1.1',
      'http://mac.local',
    ])
      expect(enderecoLocal(u)).toBe(true)
  })
  test('nome de host que começa com número não é local', () => {
    for (const u of [
      'https://10.empresa.com',
      'https://127.exemplo.com',
      'https://192.168.exemplo.com',
      'https://172.16.exemplo.com',
      'https://x.ts.net',
      'http://10.0.0.999',
      'http://172.32.0.1',
    ])
      expect(enderecoLocal(u)).toBe(false)
  })
})

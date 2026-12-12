import { describe, expect, test } from 'bun:test'
import { conexoesStdio, config, enderecoLocal, soEsteComputador } from './index'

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

describe('conexões por comando local (#691)', () => {
  const com = (env: Record<string, string>) => conexoesStdio(config(env))

  test('servidor exposto, sem opção: desligadas', () => {
    expect(com({})).toBe(false)
    expect(com({ HOST: '0.0.0.0', PUBLIC_URL: 'http://localhost:3000' })).toBe(false)
    expect(com({ HOST: '192.168.0.10', PUBLIC_URL: 'http://192.168.0.10:3000' })).toBe(false)
  })

  test('loopback com endereço público de fora (túnel): desligadas', () => {
    expect(com({ HOST: '127.0.0.1', PUBLIC_URL: 'https://mac.exemplo.ts.net' })).toBe(false)
    expect(com({ HOST: '127.0.0.1', PUBLIC_URL: 'http://192.168.0.10:3000' })).toBe(false)
  })

  test('app de computador (loopback e endereço local): ligadas', () => {
    expect(com({ HOST: '127.0.0.1', PUBLIC_URL: 'http://127.0.0.1:4310' })).toBe(true)
    expect(com({ HOST: 'localhost', PUBLIC_URL: 'http://localhost:3000' })).toBe(true)
    expect(com({ HOST: '::1', PUBLIC_URL: 'http://[::1]:3000' })).toBe(true)
  })

  test('a opção explícita vale nos dois sentidos', () => {
    expect(com({ CONEXOES_STDIO: 'ligado' })).toBe(true)
    expect(com({ CONEXOES_STDIO: 'desligado', HOST: '127.0.0.1' })).toBe(false)
    expect(() => config({ CONEXOES_STDIO: 'sim' })).toThrow(/CONEXOES_STDIO/)
  })

  test('loopback é só este computador', () => {
    expect(soEsteComputador('127.0.0.1')).toBe(true)
    expect(soEsteComputador('127.1.2.3')).toBe(true)
    expect(soEsteComputador('[::1]')).toBe(true)
    expect(soEsteComputador('127.0.0.1.exemplo.com')).toBe(false)
    expect(soEsteComputador('10.0.0.1')).toBe(false)
    expect(soEsteComputador('0.0.0.0')).toBe(false)
  })
})

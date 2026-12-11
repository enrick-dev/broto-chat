import { describe, expect, test } from 'bun:test'
import { enderecoPermitido } from './cartao'

describe('endereço do botão de cartão', () => {
  test('aceita https e rota interna simples', () => {
    expect(enderecoPermitido('https://exemplo.com/a')).toBe(true)
    expect(enderecoPermitido('/conversas/abc')).toBe(true)
  })
  test('recusa controle e espaço que o navegador leria como endereço externo', () => {
    for (const a of [
      '/\t/x.com',
      '/\n/x.com',
      '/\r/x.com',
      '/ /x.com',
      'https://x.com/\na',
      '//x.com',
      '/\\x.com',
    ])
      expect(enderecoPermitido(a)).toBe(false)
  })
  test('recusa segredo no endereço', () => {
    expect(enderecoPermitido(`https://x.com/?k=${'a1B2c3D4e5'.repeat(4)}`)).toBe(false)
    expect(enderecoPermitido('https://x.com/?token=abc')).toBe(false)
  })
  test('%09 é só texto, não controle', () => {
    expect(enderecoPermitido('/%09/x')).toBe(true)
  })
})

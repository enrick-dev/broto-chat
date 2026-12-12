import { describe, expect, test } from 'bun:test'
import {
  avisoTokens,
  esperaDoErro,
  mensagemDeErro,
  pedeCodigo,
  relogio,
  rotuloApagar,
  senhaTrocada,
  tempoDeEspera,
} from './contaSeguranca'

describe('senha e 2FA na Conta (#597)', () => {
  test('429 diz quanto esperar', () => {
    expect(mensagemDeErro({ status: 429, espera: 45 })).toBe('Muitas tentativas. Tente de novo em 45 s.')
    expect(mensagemDeErro({ status: 429, espera: 125 })).toBe('Muitas tentativas. Tente de novo em 3 min.')
    expect(mensagemDeErro({ status: 429 })).toBe('Muitas tentativas. Espere um pouco e tente de novo.')
    expect(tempoDeEspera(0.2)).toBe('1 s')
  })
  test('contagem do botão no 429', () => {
    expect(relogio(179)).toBe('2:59')
    expect(relogio(60)).toBe('1:00')
    expect(relogio(5.2)).toBe('0:06')
    expect(relogio(-3)).toBe('0:00')
    expect(esperaDoErro({ status: 429, espera: 180 })).toBe(180)
    expect(esperaDoErro({ status: 429 })).toBe(0)
    expect(esperaDoErro({ status: 401, espera: 30 })).toBe(0)
    expect(esperaDoErro(null)).toBe(0)
  })
  test('outros erros usam a mensagem do servidor', () => {
    expect(mensagemDeErro({ status: 403, message: 'A senha não confere.' })).toBe('A senha não confere.')
    expect(mensagemDeErro(null)).toBe('Não deu certo. Tente de novo.')
  })
  test('só o 401 com precisaCodigo limpa o código', () => {
    expect(pedeCodigo({ status: 401, dados: { precisaCodigo: true } })).toBe(true)
    expect(pedeCodigo({ status: 403, dados: {} })).toBe(false)
    expect(pedeCodigo({ status: 429 })).toBe(false)
  })
  test('aviso e rótulo dos tokens', () => {
    expect(avisoTokens(0)).toBe('')
    expect(avisoTokens(1)).toBe('1 token pessoal continua valendo depois da troca.')
    expect(avisoTokens(3)).toBe('3 tokens pessoais continuam valendo depois da troca.')
    expect(rotuloApagar(1)).toBe('Apagar o token também')
    expect(rotuloApagar(3)).toBe('Apagar os 3 tokens também')
  })
  test('mensagem depois de trocar', () => {
    expect(senhaTrocada({ tokensApagados: 0, tokensMantidos: 0 })).toBe('Senha trocada.')
    expect(senhaTrocada({ tokensApagados: 0, tokensMantidos: 2 })).toBe(
      'Senha trocada. 2 tokens pessoais continuam valendo.',
    )
    expect(senhaTrocada({ tokensApagados: 2, tokensMantidos: 0 })).toBe(
      'Senha trocada. 2 tokens pessoais apagados.',
    )
    expect(senhaTrocada({ tokensApagados: 1 })).toBe('Senha trocada. 1 token pessoal apagado.')
  })
})

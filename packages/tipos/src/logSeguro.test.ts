import { describe, expect, test } from 'bun:test'
import { descreveErro, redige } from './logSeguro'

const falso = (n: number) => 'x'.repeat(n)

describe('log seguro', () => {
  test('oculta tokens, senhas e cabeçalhos', () => {
    const v = falso(20)
    expect(redige(`falhou com Authorization: Bearer ${v}`)).not.toContain(v)
    expect(redige(`token=${v}`)).toBe('token=[oculto]')
    expect(redige(`{"password":"${v}"}`)).not.toContain(v)
    expect(redige(`chave sk-${v}`)).not.toContain(v)
  })

  test('oculta usuário e senha em endereços', () => {
    const t = redige('conexão smtp://usuario:minhasenha@smtp.exemplo.com:587 recusada')
    expect(t).not.toContain('minhasenha')
    expect(t).toContain('smtp.exemplo.com')
  })

  test('mantém o texto comum', () => {
    expect(redige('canal não encontrado')).toBe('canal não encontrado')
  })

  test('descreve erros, textos e objetos sem segredo', () => {
    const v = falso(12)
    expect(descreveErro(new Error(`APP_TOKEN=${v} inválido`))).not.toContain(v)
    expect(descreveErro(`secret: ${v}`)).toBe('secret: [oculto]')
    expect(descreveErro({ senha: 'a', token: v })).not.toContain(v)
  })
})

import { describe, expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { confereSoma } from './verifica'

const bytes = new TextEncoder().encode('conteudo do zip')
const soma = createHash('sha256').update(bytes).digest('hex')
const nome = 'broto.chat-0.3.0-mac-arm64.zip'

describe('confereSoma', () => {
  test('aceita quando a soma bate', () => {
    expect(() => confereSoma(bytes, `${soma}  ${nome}\n`, nome)).not.toThrow()
    expect(() => confereSoma(bytes, `${soma} *${nome}\n`, nome)).not.toThrow()
  })
  test('recusa sem SHA256SUMS', () => {
    expect(() => confereSoma(bytes, null, nome)).toThrow('SHA256SUMS')
  })
  test('recusa quando a soma não bate', () => {
    expect(() => confereSoma(bytes, `${'0'.repeat(64)}  ${nome}\n`, nome)).toThrow('SHA-256')
  })
  test('recusa quando o arquivo não está na lista', () => {
    expect(() => confereSoma(bytes, `${soma}  outro.zip\n`, nome)).toThrow('SHA-256')
  })
})

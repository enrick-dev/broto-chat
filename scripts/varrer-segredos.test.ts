import { expect, test } from 'bun:test'
import { varrerTexto } from './varrer-segredos'

test('acha chave privada e token GitHub sem devolver o valor', () => {
  const t = `a\n-----BEGIN ${'RSA PRIVATE KEY'}-----\nghp${'_'}${'x'.repeat(36)}`
  const a = varrerTexto('f.txt', t)
  expect(a.map((x) => x.linha)).toEqual([2, 3])
  expect(JSON.stringify(a)).not.toContain('xxxx')
})

test('texto comum passa', () => {
  expect(varrerTexto('f.txt', 'const chave = process.env.X\nsk-curto')).toEqual([])
})

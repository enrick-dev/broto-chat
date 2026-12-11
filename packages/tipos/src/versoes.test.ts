import { expect, test } from 'bun:test'
import { avisoDeVersao, comparaVersoes } from './versoes'

test('compara versões', () => {
  expect(comparaVersoes('1.2.0', '1.10.0')).toBeLessThan(0)
  expect(comparaVersoes('2.0', '2.0.0')).toBe(0)
  expect(comparaVersoes('1.0.1-rc1', '1.0.0')).toBeGreaterThan(0)
})

test('app velho para o servidor avisa', () => {
  const a = avisoDeVersao('0.5.0', { versao: '0.9.0', versaoMinimaApp: '0.8.0' })
  expect(a?.quem).toBe('app')
})

test('servidor velho para o app avisa', () => {
  expect(avisoDeVersao('0.9.0', { versao: '0.3.0' }, '0.5.0')?.quem).toBe('servidor')
})

test('servidor antigo sem o campo não quebra nem avisa à toa', () => {
  expect(avisoDeVersao('0.9.0', { versao: '0.3.0' })).toBeNull()
  expect(avisoDeVersao('0.9.0', {})).toBeNull()
})

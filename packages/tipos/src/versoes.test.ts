import { expect, test } from 'bun:test'
import { avisoDeVersao, comparaVersoes } from './versoes'

test('compara versões', () => {
  expect(comparaVersoes('1.2.0', '1.10.0')).toBeLessThan(0)
  expect(comparaVersoes('2.0', '2.0.0')).toBe(0)
  expect(comparaVersoes('1.0.1-rc1', '1.0.0')).toBeGreaterThan(0)
})

test('app antigo para o servidor avisa', () => {
  const a = avisoDeVersao('0.5.0', { versao: '0.9.0', versaoMinimaApp: '0.8.0' })
  expect(a?.quem).toBe('app')
  expect(a?.texto).toBe(
    'Este app (0.5.0) é antigo para este servidor. Atualize para a versão 0.8.0 ou mais nova.',
  )
})

test('servidor antigo para o app avisa e diz quem age', () => {
  const a = avisoDeVersao('0.9.0', { versao: '0.3.0' }, '0.5.0')
  expect(a?.quem).toBe('servidor')
  expect(a?.texto).toBe(
    'O servidor (0.3.0) é antigo para este app. Quem cuida dele precisa atualizar para a versão 0.5.0 ou mais nova.',
  )
})

test('servidor antigo sem o campo não quebra nem avisa à toa', () => {
  expect(avisoDeVersao('0.9.0', { versao: '0.3.0' })).toBeNull()
  expect(avisoDeVersao('0.9.0', {})).toBeNull()
})

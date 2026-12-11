import { expect, test } from 'bun:test'
import desktop from '../../../apps/desktop/package.json'
import { VERSAO } from './index'

test('a versão do produto bate com a do app de desktop', () => {
  expect(VERSAO).toBe(desktop.version)
})

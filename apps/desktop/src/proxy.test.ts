import { expect, test } from 'bun:test'
import { confiaNoProxy } from './proxy'

test('confia no proxy só no tailscale e no funnel', () => {
  expect(confiaNoProxy('tailscale')).toBe(true)
  expect(confiaNoProxy('funnel')).toBe(true)
  expect(confiaNoProxy('local')).toBe(false)
  expect(confiaNoProxy('endereco')).toBe(false)
})

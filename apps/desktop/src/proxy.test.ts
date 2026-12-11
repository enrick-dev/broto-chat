import { expect, test } from 'bun:test'
import { confiaNoProxy, entradaLocalLigada } from './proxy'

test('confia no proxy só no tailscale e no funnel', () => {
  expect(confiaNoProxy('tailscale')).toBe(true)
  expect(confiaNoProxy('funnel')).toBe(true)
  expect(confiaNoProxy('local')).toBe(false)
  expect(confiaNoProxy('endereco')).toBe(false)
})

test('entrar neste computador liga só no alcance local', () => {
  expect(entradaLocalLigada('local')).toBe(true)
  expect(entradaLocalLigada('tailscale')).toBe(false)
  expect(entradaLocalLigada('funnel')).toBe(false)
  expect(entradaLocalLigada('endereco')).toBe(false)
})

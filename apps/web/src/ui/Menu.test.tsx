import { describe, expect, test } from 'bun:test'
import { ariaAtalho, indiceMenu, rotuloAtalho } from './Menu'

describe('indiceMenu', () => {
  test('setas dão a volta', () => {
    expect(indiceMenu('ArrowDown', 2, 3)).toBe(0)
    expect(indiceMenu('ArrowUp', 0, 3)).toBe(2)
  })
  test('Home e End vão às pontas', () => {
    expect(indiceMenu('Home', 1, 4)).toBe(0)
    expect(indiceMenu('End', 1, 4)).toBe(3)
  })
  test('sem itens ou outra tecla não anda', () => {
    expect(indiceMenu('End', 0, 0)).toBeNull()
    expect(indiceMenu('a', 0, 3)).toBeNull()
  })
})

describe('ariaAtalho', () => {
  test('no Mac, símbolos viram nomes de tecla', () => {
    expect(ariaAtalho('⇧⌘N', true)).toBe('Shift+Meta+N')
    expect(ariaAtalho('⌘ k', true)).toBe('Meta+K')
  })
  test('no Windows e no Linux, ⌘ vira Control', () => {
    expect(ariaAtalho('⇧⌘N', false)).toBe('Control+Shift+N')
    expect(ariaAtalho('⌘ k', false)).toBe('Control+K')
  })
})

describe('rotuloAtalho', () => {
  test('no Mac, símbolos na ordem do Mac', () => {
    expect(rotuloAtalho('⇧⌘N', true)).toBe('⇧⌘N')
    expect(rotuloAtalho('⌘ ⇧ n', true)).toBe('⇧⌘N')
  })
  test('no Windows e no Linux, Ctrl+Shift', () => {
    expect(rotuloAtalho('⇧⌘N', false)).toBe('Ctrl+Shift+N')
    expect(rotuloAtalho('⌘K', false)).toBe('Ctrl+K')
  })
})

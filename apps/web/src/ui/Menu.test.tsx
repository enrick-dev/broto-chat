import { describe, expect, test } from 'bun:test'
import { ariaAtalho, indiceMenu } from './Menu'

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
  test('símbolos viram nomes de tecla', () => {
    expect(ariaAtalho('⇧⌘N')).toBe('Shift+Meta+N')
    expect(ariaAtalho('⌘ k')).toBe('Meta+K')
  })
})

import { describe, expect, test } from 'bun:test'
import { classificarFalha } from './falhaProvedor'

const T = 1_000_000

describe('classificarFalha', () => {
  test('429 com retry-after em segundos', () => {
    const r = classificarFalha({ status: 429, cabecalhos: { 'Retry-After': '120' } }, T)
    expect(r).toEqual({ tipo: 'limite', resetEm: T + 120_000, trocavel: true })
  })
  test('429 sem cabeçalho usa pausa padrão', () => {
    expect(classificarFalha({ status: 429 }, T).resetEm).toBe(T + 300_000)
  })
  test('retry-after absurdo é limitado a 24 h', () => {
    expect(classificarFalha({ status: 429, cabecalhos: { 'retry-after': '99999999' } }, T).resetEm).toBe(
      T + 86_400_000,
    )
  })
  test('402 e mensagem de saldo viram sem_credito', () => {
    expect(classificarFalha({ status: 402 }, T).tipo).toBe('sem_credito')
    expect(classificarFalha({ status: 400, mensagem: 'Your credit balance is too low' }, T).tipo).toBe(
      'sem_credito',
    )
  })
  test('401 é auth; 503 é transitória e não troca', () => {
    expect(classificarFalha({ status: 401 }, T).tipo).toBe('auth')
    expect(classificarFalha({ status: 503 }, T)).toEqual({
      tipo: 'transitoria',
      resetEm: null,
      trocavel: false,
    })
  })
  test('resto é outra', () => {
    expect(classificarFalha({ status: 400, mensagem: 'bad json' }, T).tipo).toBe('outra')
  })
})

import { expect, test } from 'bun:test'
import { janela, resumoExtrativo } from './memoria'

const l = (i: number, texto = `m${i}`) => ({ id: String(i), em: i, autor: 'Ana', texto })

test('janela: respeita o orçamento e guarda um mínimo', () => {
  const linhas = Array.from({ length: 50 }, (_, i) => l(i, 'x'.repeat(1000)))
  const { recentes, deFora } = janela(linhas, 5000)
  expect(recentes.at(-1)?.id).toBe('49')
  expect(recentes.length).toBe(6)
  expect(deFora).toBe(44)
  expect(janela(linhas.slice(0, 3), 10).recentes).toHaveLength(3)
})

test('resumo sem IA guarda mais do que tem decisão e corta pelo começo', () => {
  const r = resumoExtrativo('Antes: nada', [
    l(1, `ok ${'a'.repeat(300)}`),
    l(2, `Combinado: prazo até sexta ${'b'.repeat(300)}`),
  ])
  expect(r.startsWith('Antes: nada')).toBe(true)
  expect(r.split('\n')[1]?.length).toBeLessThan(160)
  expect(r.split('\n')[2]?.length).toBeGreaterThan(300)
  expect(
    resumoExtrativo(
      '',
      Array.from({ length: 200 }, (_, i) => l(i, 'y'.repeat(100))),
      1000,
    ).length,
  ).toBeLessThanOrEqual(1001)
})

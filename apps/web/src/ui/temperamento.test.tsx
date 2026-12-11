import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { EXPRESSOES_BROTO } from '@broto/tipos'
import { aleatorioDe, MIN_OCIOSAS, sorteia, temperamento } from './temperamento'

const catalogo = readFileSync(new URL('../../public/broto-pet.js', import.meta.url), 'utf8')

describe('temperamento', () => {
  test('é puro e memorizado', () => {
    expect(temperamento('a1', 'heureux')).toBe(temperamento('a1', 'heureux'))
  })

  test('ids distintos dão perfis distintos', () => {
    const perfis = new Set(
      Array.from({ length: 20 }, (_, i) => JSON.stringify(temperamento(`agente-${i}`, 'neutre'))),
    )
    expect(perfis.size).toBeGreaterThan(15)
  })

  test('todo perfil tem 3+ ociosas e ids do catálogo', () => {
    for (const exp of EXPRESSOES_BROTO) {
      for (let i = 0; i < 30; i++) {
        const t = temperamento(`id-${i}`, exp)
        expect(t.ociosas.length).toBeGreaterThanOrEqual(MIN_OCIOSAS)
        for (const o of t.ociosas) {
          expect(o.peso).toBeGreaterThan(0)
          expect(catalogo.includes(`id:\`${o.id}\``)).toBe(true)
        }
      }
    }
  })

  test('expressão desconhecida cai no neutro', () => {
    expect(temperamento('x', 'qualquer').ociosas.length).toBeGreaterThanOrEqual(MIN_OCIOSAS)
  })
})

describe('sorteia', () => {
  const t = temperamento('s1', 'neutre')

  test('nunca repete as duas últimas', () => {
    const rnd = aleatorioDe(7)
    let ultimas: string[] = []
    for (let i = 0; i < 500; i++) {
      const id = sorteia(t, ultimas, rnd)
      expect(ultimas).not.toContain(id)
      ultimas = [...ultimas, id].slice(-2)
    }
  })

  test('respeita os pesos', () => {
    const pesado = {
      intervaloMs: 1,
      ociosas: [
        { id: 'a', peso: 9, duracaoMs: 1 },
        { id: 'b', peso: 1, duracaoMs: 1 },
        { id: 'c', peso: 0.0001, duracaoMs: 1 },
      ],
    }
    const rnd = aleatorioDe(3)
    const cont: Record<string, number> = { a: 0, b: 0, c: 0 }
    for (let i = 0; i < 2000; i++) cont[sorteia(pesado, [], rnd) as string]++
    expect(cont.a as number).toBeGreaterThan((cont.b as number) * 5)
  })
})

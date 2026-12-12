import { describe, expect, test } from 'bun:test'
import { criarPonteiro } from './ponteiro'

function monta(extra = {}) {
  let t = 0
  const filas: { em: number; f: () => void }[] = []
  const tocou: string[] = []
  const p = criarPonteiro({
    toca: (r) => tocou.push(r),
    chance: 1,
    jeito: 'segue-ponteiro',
    ocupado: () => false,
    brinca: true,
    agora: () => t,
    aleatorio: () => 0,
    set: (f, ms) => {
      const x = { em: t + ms, f }
      filas.push(x)
      return x
    },
    clear: (h) => {
      const i = filas.indexOf(h as never)
      if (i >= 0) filas.splice(i, 1)
    },
    ...extra,
  })
  const avanca = (ms: number) => {
    t += ms
    for (const x of [...filas])
      if (x.em <= t) {
        filas.splice(filas.indexOf(x), 1)
        x.f()
      }
  }
  return { p, tocou, avanca }
}

describe('ponteiro no card', () => {
  test('pausa de 600 ms toca o jeito; depois nada por 10 s', () => {
    const m = monta()
    m.p.entra()
    m.avanca(500)
    expect(m.tocou).toEqual([])
    m.avanca(200)
    expect(m.tocou).toEqual(['segue-ponteiro'])
    m.p.sai()
    m.avanca(5000)
    m.p.entra()
    m.avanca(1000)
    expect(m.tocou.length).toBe(1)
    m.p.sai()
    m.avanca(10000)
    m.p.entra()
    m.avanca(700)
    expect(m.tocou.length).toBe(2)
  })

  test('chance 0 nunca reage', () => {
    const m = monta({ chance: 0, aleatorio: () => 0.5 })
    m.p.entra()
    m.avanca(2000)
    expect(m.tocou).toEqual([])
  })

  test('mouse rápido: brinca (ou vigia, se desconfiado)', () => {
    const m = monta()
    m.p.mexe(0, 0)
    m.avanca(100)
    m.p.mexe(400, 0)
    expect(m.tocou).toEqual(['brinca-ponteiro'])
    const v = monta({ brinca: false })
    v.p.mexe(0, 0)
    v.avanca(100)
    v.p.mexe(400, 0)
    expect(v.tocou).toEqual(['vigia-ponteiro'])
  })

  test('rapido: false (lista): mouse rápido não reage, a pausa sim', () => {
    const m = monta({ rapido: false })
    m.p.entra()
    m.p.mexe(0, 0)
    m.avanca(100)
    m.p.mexe(400, 0)
    expect(m.tocou).toEqual([])
    m.avanca(600)
    expect(m.tocou).toEqual(['segue-ponteiro'])
  })

  test('agente ocupado e mouse insistindo por 3 s: ignora, uma vez', () => {
    const m = monta({ ocupado: () => true })
    m.p.entra()
    m.avanca(2900)
    expect(m.tocou).toEqual([])
    m.avanca(200)
    expect(m.tocou).toEqual(['ignora-ponteiro'])
    m.avanca(10000)
    expect(m.tocou.length).toBe(1)
  })
})

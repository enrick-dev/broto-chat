import { describe, expect, test } from 'bun:test'
import { Andamento, vigiaSono } from '../src/sono'

const semRelogio = () => ({ para: () => {} })

describe('vigia de sono', () => {
  test('batidas no ritmo não contam como sono', () => {
    let t = 0
    const acordou: number[] = []
    const v = vigiaSono({ acordou: (ms) => acordou.push(ms), agora: () => t, agenda: semRelogio })
    for (let i = 0; i < 10; i++) {
      t += 5_000
      v.confere()
    }
    // um atraso pequeno (máquina ocupada) também não
    t += 12_000
    v.confere()
    expect(acordou).toEqual([])
  })

  test('um salto grande no relógio avisa que acordou e quanto dormiu', () => {
    let t = 0
    const acordou: number[] = []
    const v = vigiaSono({ acordou: (ms) => acordou.push(ms), agora: () => t, agenda: semRelogio })
    t += 5_000
    v.confere()
    t += 5_000 + 3_600_000
    v.confere()
    expect(acordou).toEqual([3_600_000])
    // depois de acordar, volta ao ritmo normal
    t += 5_000
    v.confere()
    expect(acordou).toHaveLength(1)
  })

  test('para desliga o relógio', () => {
    let parou = false
    const v = vigiaSono({ acordou: () => {}, agenda: () => ({ para: () => (parou = true) }) })
    v.para()
    expect(parou).toBe(true)
  })
})

describe('ordens em andamento', () => {
  test('resposta volta pela mesma conexão em que a ordem chegou', () => {
    const a = new Andamento(() => 0)
    a.novaConexao()
    a.comeca('o1', 'exec')
    expect(a.termina('o1')).toBe(true)
    expect(a.total).toBe(0)
  })

  test('conexão que caiu deixa as ordens dela interrompidas', () => {
    const a = new Andamento(() => 7)
    const c1 = a.novaConexao()
    a.comeca('o1', 'exec')
    a.comeca('o2', 'tela')
    expect(a.interrompidas(c1).map((o) => [o.id, o.tipo, o.desde])).toEqual([
      ['o1', 'exec', 7],
      ['o2', 'tela', 7],
    ])
  })

  test('resposta atrasada não vai para a conexão nova', () => {
    const a = new Andamento()
    a.novaConexao()
    a.comeca('o1', 'exec')
    const c2 = a.novaConexao()
    expect(a.termina('o1')).toBe(false)
    expect(a.interrompidas(c2)).toEqual([])
    expect(a.total).toBe(0)
  })

  test('id desconhecido não é respondido', () => {
    const a = new Andamento()
    a.novaConexao()
    expect(a.termina('nada')).toBe(false)
  })
})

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
    const c1 = a.novaConexao()
    a.comeca(c1, 'o1', 'exec')
    expect(a.termina(c1, 'o1')).toBe(true)
    expect(a.total).toBe(0)
  })

  test('conexão que caiu deixa as ordens dela interrompidas e tira da lista', () => {
    const a = new Andamento(() => 7)
    const c1 = a.novaConexao()
    a.comeca(c1, 'o1', 'exec')
    a.comeca(c1, 'o2', 'tela')
    expect(a.interrompidas(c1).map((o) => [o.id, o.tipo, o.desde])).toEqual([
      ['o1', 'exec', 7],
      ['o2', 'tela', 7],
    ])
    // uma ordem que nunca termina não fica na lista para sempre
    expect(a.total).toBe(0)
  })

  test('resposta atrasada não vai para a conexão nova', () => {
    const a = new Andamento()
    const c1 = a.novaConexao()
    a.comeca(c1, 'o1', 'exec')
    const c2 = a.novaConexao()
    expect(a.termina(c1, 'o1')).toBe(false)
    expect(a.interrompidas(c2)).toEqual([])
    expect(a.total).toBe(0)
  })

  test('mesmo id em duas conexões (servidor reiniciou): uma não apaga nem engole a outra', () => {
    const a = new Andamento()
    const c1 = a.novaConexao()
    a.comeca(c1, 'o1', 'exec')
    const c2 = a.novaConexao()
    a.comeca(c2, 'o1', 'tela')
    expect(a.total).toBe(2)
    // o o1 velho termina primeiro: não responde e não mexe no novo
    expect(a.termina(c1, 'o1')).toBe(false)
    expect(a.total).toBe(1)
    // o o1 novo ainda responde pela conexão dele
    expect(a.termina(c2, 'o1')).toBe(true)
    expect(a.total).toBe(0)
  })

  test('id desconhecido não é respondido', () => {
    const a = new Andamento()
    const c1 = a.novaConexao()
    expect(a.termina(c1, 'nada')).toBe(false)
  })
})

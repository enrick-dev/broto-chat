import { describe, expect, test } from 'bun:test'
import { JANELA_USO_MS, RegistroDeUso } from '../src/uso'

describe('uso da tela', () => {
  test('registra conversa, agente e hora', () => {
    let t = 1000
    const r = new RegistroDeUso(() => t)
    r.registra('ana', 'ana', 'c1')
    t = 2000
    r.registra('ana', 'ana', 'c1')
    const u = r.usos('ana')
    expect(u.ultimo).toEqual({ conversaId: 'c1', agenteId: 'ana', em: 2000, acoes: 2 })
    expect(u.recentes).toHaveLength(1)
  })

  test('várias conversas: a mais nova vem primeiro', () => {
    let t = 0
    const r = new RegistroDeUso(() => t)
    r.registra('ana', 'ana', 'c1')
    t = 5
    r.registra('ana', 'ana', 'c2')
    expect(r.usos('ana').recentes.map((x) => x.conversaId)).toEqual(['c2', 'c1'])
    expect(r.usos('ana').ultimo?.em).toBe(5)
  })

  test('usos velhos saem da janela, mas o último fica', () => {
    let t = 0
    const r = new RegistroDeUso(() => t)
    r.registra('ana', 'ana', 'c1')
    t = JANELA_USO_MS + 1
    const u = r.usos('ana')
    expect(u.recentes).toEqual([])
    expect(u.ultimo?.conversaId).toBe('c1')
  })

  test('telas separadas e esquecer ao desligar', () => {
    const r = new RegistroDeUso()
    r.registra('ana', 'ana', 'c1')
    expect(r.usos('bia').ultimo).toBeNull()
    r.esquece('ana')
    expect(r.usos('ana').ultimo).toBeNull()
  })

  test('sem conversa não lança', () => {
    const r = new RegistroDeUso()
    expect(() => r.registra('x', 'x', undefined)).not.toThrow()
    expect(r.usos('x').ultimo?.conversaId).toBeNull()
  })
})

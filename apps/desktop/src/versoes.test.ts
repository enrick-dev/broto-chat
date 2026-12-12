import { describe, expect, test } from 'bun:test'
import {
  aceitaDeNovo,
  desfeitaDepoisDeTentar,
  maisNova,
  recusa,
  recusasValendo,
  valeInstalar,
} from './versoes'

describe('maisNova', () => {
  test('compara major, minor e patch', () => {
    expect(maisNova('0.3.0', '0.2.9')).toBe(true)
    expect(maisNova('v1.0.0', '0.9.9')).toBe(true)
    expect(maisNova('0.2.0', '0.2.0')).toBe(false)
    expect(maisNova('0.2.0-beta', '0.2.0')).toBe(false)
  })
})

describe('versão recusada depois de voltar (#686)', () => {
  test('a versão desfeita não é baixada de novo na madrugada seguinte', () => {
    const recusadas = recusa([], '0.3.0')
    expect(valeInstalar('0.3.0', '0.2.0', recusadas)).toBe(false)
    expect(valeInstalar('v0.3.0', '0.2.0', recusadas)).toBe(false)
  })
  test('uma versão mais nova que a recusada instala normalmente', () => {
    const recusadas = recusa([], 'v0.3.0')
    expect(valeInstalar('0.3.1', '0.2.0', recusadas)).toBe(true)
  })
  test('sem recusa, só instala versão mais nova', () => {
    expect(valeInstalar('0.3.0', '0.2.0', [])).toBe(true)
    expect(valeInstalar('0.2.0', '0.2.0', [])).toBe(false)
  })
  test('tentar de novo tira a recusa', () => {
    const recusadas = aceitaDeNovo(recusa(['0.2.5'], '0.3.0'), 'v0.3.0')
    expect(recusadas).toEqual(['0.2.5'])
    expect(valeInstalar('0.3.0', '0.2.0', recusadas)).toBe(true)
  })
  test('não repete e guarda só as últimas', () => {
    let r: string[] = []
    for (let i = 0; i < 15; i++) r = recusa(r, `0.${i}.0`)
    r = recusa(r, '0.14.0')
    expect(r.length).toBe(10)
    expect(r.at(-1)).toBe('0.14.0')
    expect(new Set(r).size).toBe(r.length)
  })
  test('recusas antigas somem quando o app já passou delas', () => {
    expect(recusasValendo(['0.3.0', '0.5.0'], '0.4.0')).toEqual(['0.5.0'])
  })
})

describe('aviso de volta ao tentar de novo (#686)', () => {
  const desfeita = { de: '0.3.0', para: '0.2.5', em: 1, avisada: true }

  test('some quando a versão tentada de novo é a que falhou', () => {
    expect(desfeitaDepoisDeTentar(desfeita, 'v0.3.0')).toBeNull()
  })

  test('fica quando a versão tentada é outra (inclusive a de volta)', () => {
    expect(desfeitaDepoisDeTentar(desfeita, '0.2.5')).toBe(desfeita)
    expect(desfeitaDepoisDeTentar(null, '0.3.0')).toBeNull()
  })
})

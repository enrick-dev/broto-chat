import { afterAll, describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pastaPermitida } from './caminhos'

const raiz = mkdtempSync(join(tmpdir(), 'broto-caminhos-'))
const dados = join(raiz, 'dados')
const registros = join(raiz, 'registros')
mkdirSync(dados)
mkdirSync(registros)
const permitidas = [dados, registros]
afterAll(() => rmSync(raiz, { recursive: true, force: true }))

describe('pastaPermitida', () => {
  test('aceita as pastas do app', () => {
    expect(pastaPermitida(dados, permitidas)).toBe(dados)
    expect(pastaPermitida(`${registros}/`, permitidas)).toBe(registros)
  })
  test('recusa ../ que sai da pasta', () => {
    expect(pastaPermitida(`${dados}/../../../../Applications/Calculator.app`, permitidas)).toBeNull()
    expect(pastaPermitida(`${dados}/../registros/../../x`, permitidas)).toBeNull()
  })
  test('recusa pasta vizinha com o mesmo começo', () => {
    mkdirSync(`${dados}-mal`)
    expect(pastaPermitida(`${dados}-mal`, permitidas)).toBeNull()
  })
  test('recusa arquivo ou subpasta dentro da pasta', () => {
    expect(pastaPermitida(join(dados, 'script.command'), permitidas)).toBeNull()
  })
  test('recusa link simbólico que aponta para fora', () => {
    const fora = join(raiz, 'fora')
    mkdirSync(fora)
    const link = join(raiz, 'link')
    symlinkSync(fora, link)
    expect(pastaPermitida(link, permitidas)).toBeNull()
  })
  test('recusa valores que não são texto ou têm byte nulo', () => {
    expect(pastaPermitida(undefined, permitidas)).toBeNull()
    expect(pastaPermitida(42, permitidas)).toBeNull()
    expect(pastaPermitida('', permitidas)).toBeNull()
    expect(pastaPermitida(`${dados}\0`, permitidas)).toBeNull()
  })
})

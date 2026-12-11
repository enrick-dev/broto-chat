import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { claro, escuro, variavel } from './index'

const css = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8')

test('o CSS tem todas as cores do tema escuro', () => {
  for (const [nome, hex] of Object.entries(escuro)) expect(css).toContain(`${variavel(nome)}: ${hex};`)
})

test('o CSS tem todas as cores do tema claro', () => {
  for (const [nome, hex] of Object.entries(claro)) expect(css).toContain(`${variavel(nome)}: ${hex};`)
})

test('os dois temas têm os mesmos papéis', () => {
  expect(Object.keys(claro).sort()).toEqual(Object.keys(escuro).sort())
})

const luz = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0)
}

/** razão de contraste WCAG entre duas cores #rrggbb */
export const contraste = (a: string, b: string) => {
  const [x, y] = [luz(a), luz(b)].sort((m, n) => n - m)
  return ((x ?? 0) + 0.05) / ((y ?? 0) + 0.05)
}

// Paleta grafite. Texto de leitura, texto-fraco no fundo e texto branco no acento passam AA (4.5:1).
// Acento como elemento de interface fica no piso de 3:1. Estados também são usados como texto: 4.5:1.
const leitura = [
  ['texto', 'fundo'],
  ['texto', 'superficie'],
  ['texto', 'elevada'],
  ['texto', 'bolha'],
  ['textoSuave', 'fundo'],
  ['textoSuave', 'superficie'],
  ['sobrePrincipal', 'principal'],
  ['textoFraco', 'fundo'],
  ['sobreAcento', 'acento'],
] as const

const interface_ = [
  ['acento', 'fundo'],
  ['acento', 'superficie'],
  ['acento', 'bolha'],
] as const

const fundos = ['fundo', 'superficie', 'elevada', 'bolha'] as const
const estados = ['atencao', 'aoVivo', 'pronto', 'risco', 'erro', 'ia', 'agendado'] as const

const falhas = (
  cores: typeof escuro | typeof claro,
  pares: readonly (readonly [string, string])[],
  minimo: number,
) =>
  pares
    .filter(
      ([fg, bg]) => contraste(cores[fg as keyof typeof cores], cores[bg as keyof typeof cores]) < minimo,
    )
    .map(([fg, bg]) => `${fg}/${bg}`)

for (const [tema, cores] of [
  ['escuro', escuro],
  ['claro', claro],
] as const) {
  test(`texto de leitura passa AA (4.5:1) no tema ${tema}`, () => {
    expect(falhas(cores, leitura, 4.5)).toEqual([])
  })
  test(`acento passa 3:1 no tema ${tema}`, () => {
    expect(falhas(cores, interface_, 3)).toEqual([])
  })
  test(`cores de estado passam AA (4.5:1) nos fundos do tema ${tema}`, () => {
    expect(
      falhas(
        cores,
        estados.flatMap((e) => fundos.map((f) => [e, f] as const)),
        4.5,
      ),
    ).toEqual([])
  })
}

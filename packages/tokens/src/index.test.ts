import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { claro, corDoAgente, escuro, sobreBroto, telaDemo, variavel } from './index'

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

const pares = [
  ['texto', 'fundo'],
  ['texto', 'superficie'],
  ['texto', 'elevada'],
  ['texto', 'bolha'],
  ['textoSuave', 'fundo'],
  ['textoSuave', 'superficie'],
  ['sobrePrincipal', 'principal'],
  ['sobreAcento', 'acento'],
  ['textoFraco', 'fundo'],
  ['acento', 'fundo'],
  ['acento', 'superficie'],
  ['acento', 'bolha'],
] as const

for (const [tema, cores] of [
  ['escuro', escuro],
  ['claro', claro],
] as const) {
  test(`contraste AA (4.5:1) no tema ${tema}`, () => {
    for (const [fg, bg] of pares) {
      expect({ par: `${fg}/${bg}`, ok: contraste(cores[fg], cores[bg]) >= 4.5 }).toEqual({
        par: `${fg}/${bg}`,
        ok: true,
      })
    }
  })
}

test('o CSS tem as cores do agente, do texto sobre o Broto e da tela de demonstração', () => {
  expect(css).toContain(`--sobre-broto: ${sobreBroto};`)
  for (const [nome, hex] of Object.entries(corDoAgente)) expect(css).toContain(`--cor-${nome}: ${hex};`)
  for (const [nome, hex] of Object.entries(telaDemo))
    expect(css).toContain(`${variavel(`demo-${nome}`)}: ${hex};`)
})

const fundos = ['fundo', 'superficie', 'elevada', 'bolha'] as const
const estados = ['atencao', 'aoVivo', 'pronto', 'risco', 'erro', 'ia', 'agendado'] as const

for (const [tema, cores] of [
  ['escuro', escuro],
  ['claro', claro],
] as const) {
  test(`cores de estado passam AA (4.5:1) nos fundos do tema ${tema}`, () => {
    const falhas: string[] = []
    for (const f of fundos)
      for (const e of estados) {
        const r = contraste(cores[e], cores[f])
        if (r < 4.5) falhas.push(`${e}/${f} ${r.toFixed(2)}`)
      }
    expect(falhas).toEqual([])
  })
}

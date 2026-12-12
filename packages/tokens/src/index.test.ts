import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { claro, corAgente, corBroto, coresDeNome, coresDoBroto, escuro, variavel } from './index'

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

// Paleta grafite. Os três tons de texto passam AA (4.5:1) em todos os fundos onde aparecem,
// e o texto sobre o principal e o acento também. Acento, anel de foco e estados ficam no piso de 3:1.
const fundos = ['moldura', 'fundo', 'superficie', 'elevada', 'bolha'] as const
const textos = ['texto', 'textoSuave', 'textoFraco'] as const
const estados = ['atencao', 'aoVivo', 'pronto', 'risco', 'erro', 'ia', 'agendado'] as const

const leitura = [
  ...textos.flatMap((t) => fundos.map((f) => [t, f] as const)),
  ['sobrePrincipal', 'principal'],
  ['sobreAcento', 'acento'],
] as const

// o anel de foco (:focus-visible) usa aoVivo e entra junto com os estados
const interface_ = fundos.map((f) => ['acento', f] as const)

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
  test(`cores de estado passam 3:1 nos fundos do tema ${tema}`, () => {
    expect(
      falhas(
        cores,
        estados.flatMap((e) => fundos.map((f) => [e, f] as const)),
        3,
      ),
    ).toEqual([])
  })
  test(`borda de campo passa 3:1 em todos os fundos do tema ${tema}`, () => {
    expect(
      falhas(
        cores,
        fundos.map((f) => ['linhaCampo', f] as const),
        3,
      ),
    ).toEqual([])
  })
  test(`no tema ${tema}, a linha dos divisores continua mais leve que a borda de campo`, () => {
    expect(contraste(cores.linha, cores.fundo)).toBeLessThan(contraste(cores.linhaCampo, cores.fundo))
  })
  test(`texto fraco continua mais apagado que o suave no tema ${tema}`, () => {
    expect(contraste(cores.textoFraco, cores.fundo)).toBeLessThan(contraste(cores.textoSuave, cores.fundo))
  })
  test(`no tema ${tema}, suave e fraco ficam a pelo menos 1,3:1 um do outro`, () => {
    expect(contraste(cores.textoSuave, cores.textoFraco)).toBeGreaterThanOrEqual(1.3)
  })
}

test('o CSS tem as cores de nome dos dois temas', () => {
  for (const cores of Object.values(coresDeNome))
    for (const [cor, hex] of Object.entries(cores)) expect(css).toContain(`--nome-${cor}: ${hex};`)
})

test('as cores de nome cobrem as mesmas cores nos dois temas', () => {
  expect(Object.keys(coresDeNome.claro).sort()).toEqual(Object.keys(coresDeNome.escuro).sort())
})

// No claro, o nome do agente e o texto de atenção são texto de leitura: 4,5:1 em todos os fundos.
test('no tema claro, nomes de agente e texto de atenção passam 4,5:1 em todos os fundos', () => {
  const ruins = [...Object.entries(coresDeNome.claro), ['atencao', claro.atencao] as const].flatMap(
    ([cor, hex]) => fundos.filter((f) => contraste(hex, claro[f]) < 4.5).map((f) => `${cor}/${f}`),
  )
  expect(ruins).toEqual([])
})

test('corBroto e corAgente têm as mesmas chaves de coresDoBroto', () => {
  expect(Object.keys(corBroto).sort()).toEqual([...coresDoBroto].sort())
  expect(Object.keys(corAgente).sort()).toEqual([...coresDoBroto].sort())
})

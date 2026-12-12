import { expect, test } from 'bun:test'
import {
  ehAcesso,
  escopoConversa,
  menorAcesso,
  podeAmpliar,
  podeReduzir,
  reducoesValidas,
} from './escopoConversa'

const agente = { id: 'seiva', acessos: { arquivos: 'escrever', comandos: 'nenhum', web: 'ler' } as const }

const item = (e: ReturnType<typeof escopoConversa>, grupo: string) =>
  [...e.pode, ...e.naoPode].find((i) => i.grupo === grupo)

test('sem reduções, vale o acesso do agente e o desligado aparece com motivo', () => {
  const e = escopoConversa(agente, null, {})
  expect(e.restrito).toBe(false)
  expect(item(e, 'arquivos')).toMatchObject({ acesso: 'escrever', motivo: null })
  expect(e.naoPode.find((i) => i.grupo === 'comandos')?.motivo).toBe('desligado-no-agente')
  // gestão só por escolha: fora do principal, não pode
  expect(e.naoPode.find((i) => i.grupo === 'gestao')?.motivo).toBe('desligado-no-agente')
})

test('a conversa só reduz: pedir mais do que o agente tem não amplia', () => {
  const e = escopoConversa(agente, null, { web: 'escrever', comandos: 'escrever', arquivos: 'ler' })
  expect(item(e, 'web')?.acesso).toBe('ler')
  expect(item(e, 'comandos')?.acesso).toBe('nenhum')
  expect(item(e, 'arquivos')).toMatchObject({ acesso: 'ler', doAgente: 'escrever' })
})

test('tirar um grupo na conversa vira não pode com o motivo certo', () => {
  const e = escopoConversa(agente, null, { arquivos: 'nenhum' })
  expect(e.naoPode.find((i) => i.grupo === 'arquivos')?.motivo).toBe('tirado-na-conversa')
})

test('falha de leitura: tudo fica de fora, o mais restrito', () => {
  const e = escopoConversa(agente, null, null)
  expect(e.restrito).toBe(true)
  expect(e.pode).toEqual([])
  expect(e.naoPode.every((i) => i.acesso === 'nenhum' && i.motivo === 'escopo-ilegivel')).toBe(true)
})

test('reduzir e ampliar respeitam o teto do agente', () => {
  expect(menorAcesso('escrever', 'ler')).toBe('ler')
  expect(podeReduzir('escrever', 'ler')).toBe(true)
  expect(podeReduzir('ler', 'ler')).toBe(false)
  expect(podeReduzir('ler', 'escrever')).toBe(false)
  expect(podeAmpliar('nenhum', 'ler', 'escrever')).toBe(true)
  expect(podeAmpliar('ler', 'escrever', 'ler')).toBe(false)
  expect(podeAmpliar('ler', 'ler', 'escrever')).toBe(false)
})

test('reduções do banco: grupo desconhecido sai, acesso inválido vira nenhum', () => {
  expect(reducoesValidas({ arquivos: 'ler', inventado: 'nenhum', web: 'tudo', comandos: 3 })).toEqual({
    arquivos: 'ler',
    web: 'nenhum',
    comandos: 'nenhum',
  })
  expect(reducoesValidas(null)).toEqual({})
  expect(reducoesValidas(['arquivos'])).toEqual({})
})

test('chaves embutidas do objeto não passam como acesso', () => {
  for (const x of ['toString', 'constructor', '__proto__', 'hasOwnProperty', 'valueOf'])
    expect(ehAcesso(x)).toBe(false)
  expect(ehAcesso('ler')).toBe(true)
  const r = reducoesValidas({ arquivos: 'toString', web: 'constructor', comandos: '__proto__' })
  expect(r).toEqual({ arquivos: 'nenhum', web: 'nenhum', comandos: 'nenhum' })
  const bruto = JSON.parse('{"__proto__": "escrever", "toString": "escrever"}')
  expect(reducoesValidas(bruto)).toEqual({})
})

test('escopoConversa não confia no pedido: inválido vale nenhum', () => {
  const sujo = { arquivos: 'toString', web: 'constructor' } as unknown as Record<string, 'ler'>
  const e = escopoConversa(agente, null, sujo)
  expect(e.pode.some((i) => !ehAcesso(i.acesso))).toBe(false)
  expect(item(e, 'arquivos')).toMatchObject({ acesso: 'nenhum', motivo: 'tirado-na-conversa' })
  expect(item(e, 'web')).toMatchObject({ acesso: 'nenhum', motivo: 'tirado-na-conversa' })
  // herdado do protótipo não conta como pedido
  expect(item(escopoConversa(agente, null, {}), 'arquivos')?.acesso).toBe('escrever')
})

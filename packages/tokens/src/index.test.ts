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

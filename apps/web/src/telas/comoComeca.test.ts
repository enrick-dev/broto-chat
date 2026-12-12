import { expect, test } from 'bun:test'
import { GRUPOS_FERRAMENTAS } from '@broto/tipos'
import { comoComeca } from './comoComeca'

test('padrão: sem terminal e com os nomes das chaves do cofre', () => {
  const c = comoComeca(GRUPOS_FERRAMENTAS)
  expect(c.jaPode).toContain('Vê os nomes das chaves do cofre, nunca os valores')
  expect(c.jaPode.some((x) => x.includes('terminal'))).toBe(false)
  expect(c.aindaNao).toEqual(['Seus apps e contas', 'Terminal', 'Usar as chaves do cofre'])
})

test('Dev e QA mostram o terminal em "Já pode"', () => {
  const c = comoComeca(GRUPOS_FERRAMENTAS, { comandos: 'escrever' })
  expect(c.jaPode).toContain('Usa o terminal na pasta dele')
  expect(c.aindaNao).not.toContain('Terminal')
})

test('agente importado segue o arquivo', () => {
  const c = comoComeca(GRUPOS_FERRAMENTAS, { cofre: 'escrever', web: 'nenhum' })
  expect(c.jaPode).toContain('Usa as chaves do cofre, sem ver os valores')
  expect(c.jaPode.some((x) => x.includes('internet'))).toBe(false)
  expect(c.aindaNao).not.toContain('Usar as chaves do cofre')
})

test('gestão só aparece quando o acesso existe', () => {
  expect(comoComeca(GRUPOS_FERRAMENTAS).jaPode.some((x) => x.includes('agentes'))).toBe(false)
})

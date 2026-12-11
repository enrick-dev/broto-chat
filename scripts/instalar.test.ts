import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'

const script = readFileSync(new URL('../instalar.sh', import.meta.url), 'utf8')

test('a sintaxe do instalar.sh é válida', () => {
  const r = Bun.spawnSync(['sh', '-n', new URL('../instalar.sh', import.meta.url).pathname])
  expect(r.exitCode).toBe(0)
})

test('o padrão escuta só em 127.0.0.1 e 0.0.0.0 só vem com --inseguro', () => {
  expect(script).toContain('HOST=127.0.0.1')
  const atribuicoes = script.match(/^\s+HOST=0\.0\.0\.0$/gm) ?? []
  expect(atribuicoes.length).toBe(1)
  const i = script.search(/^\s+HOST=0\.0\.0\.0$/m)
  expect(script.lastIndexOf('"$INSEGURO" = 1', i)).toBeGreaterThan(-1)
  expect(script).toContain('--inseguro) INSEGURO=1')
})

test('o fim mostra o túnel SSH no modo local', () => {
  expect(script).toContain('ssh -L $PORTA:127.0.0.1:$PORTA')
})

test('o instalador não imprime o segredo-mestre', () => {
  expect(script).not.toMatch(/echo[^\n]*\$SEGREDO/)
})

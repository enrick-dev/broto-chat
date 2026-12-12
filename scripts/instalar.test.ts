import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'

const script = readFileSync(new URL('../instalar.sh', import.meta.url), 'utf8')

function rodarAviso(segredo: string) {
  const fn = script.match(/aviso_segredo\(\) \{[\s\S]*?\n\}/)?.[0] ?? ''
  const r = Bun.spawnSync([
    'sh',
    '-c',
    `AMBIENTE=/etc/broto-chat.env\nBROTO_SECRET='${segredo}'\n${fn}\naviso_segredo`,
  ])
  return r.stdout.toString() + r.stderr.toString()
}

test('o aviso diz onde está o segredo e por que guardar fora, sem o valor', () => {
  const valor = 'valor-secreto-de-teste-123'
  const saida = rodarAviso(valor)
  expect(saida).toContain('BROTO_SECRET')
  expect(saida).toContain('/etc/broto-chat.env')
  expect(saida).toContain('fora do servidor')
  expect(saida).toContain('não restaura o cofre')
  expect(saida).not.toContain(valor)
  expect(saida).not.toContain('—')
})

test('o instalador chama o aviso no fim e nunca imprime o segredo', () => {
  expect(script).toMatch(/\naviso_segredo\n[^\n]*\nexit 0/)
  expect(script).not.toMatch(/(echo|printf|diz)[^\n]*\$SEGREDO/)
})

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

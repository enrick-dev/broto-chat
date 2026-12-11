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

import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { cores } from './index'

test('o CSS e o TypeScript têm as mesmas cores', () => {
  const css = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8')
  for (const [nome, hex] of Object.entries(cores)) {
    const variavel = `--${nome.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`
    expect(css).toContain(`${variavel}: ${hex};`)
  }
})

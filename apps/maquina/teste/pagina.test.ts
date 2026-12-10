import { afterEach, describe, expect, test } from 'bun:test'
import { join } from 'node:path'
import { ARGS_DEPURACAO, Navegador } from '../src/pagina'

const falso = join(import.meta.dir, 'falso-chrome.ts')
let nav: Navegador | null = null
afterEach(() => nav?.kill())

describe('navegador do agente', () => {
  test('depura por pipe, nunca por porta TCP', () => {
    expect(ARGS_DEPURACAO).toEqual(['--remote-debugging-pipe'])
    expect(ARGS_DEPURACAO.join(' ')).not.toContain('port')
  })

  test('avalia na aba atual falando pelos pipes', async () => {
    nav = new Navegador([process.execPath, falso])
    expect(await nav.avalia<string>('1+1')).toBe('ok:1+1')
  })

  test('falha limpo quando o navegador fecha', async () => {
    nav = new Navegador([process.execPath, '-e', 'process.exit(0)'])
    await Bun.sleep(300)
    await expect(nav.avalia('1')).rejects.toThrow()
  })
})

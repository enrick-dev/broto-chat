import { expect, test } from 'bun:test'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { montaNotchWeb } from './notchWeb'

const raiz = join(import.meta.dir, '..', '..', '..')

test('a pasta do notch leva a página, os tokens e o broto-pet.js, tudo local', () => {
  const pasta = mkdtempSync(join(tmpdir(), 'notch-web-'))
  try {
    montaNotchWeb(raiz, join(pasta, 'notch-web'))
    const f = readdirSync(join(pasta, 'notch-web'))
    for (const nome of [
      'notch.html',
      'notch.css',
      'notch.js',
      'tokens.css',
      'broto-pet.js',
      'chapeu3d.js',
      'chapeus',
    ])
      expect(f).toContain(nome)
    expect(existsSync(join(pasta, 'notch-web', 'notch.html'))).toBe(true)
  } finally {
    rmSync(pasta, { recursive: true, force: true })
  }
})

test('a página do notch não abre rede nem guarda nada, e não põe texto de fora como HTML', () => {
  const web = join(raiz, 'apps', 'desktop', 'notch', 'web')
  const html = readFileSync(join(web, 'notch.html'), 'utf8')
  const js = readFileSync(join(web, 'notch.js'), 'utf8')
  const css = readFileSync(join(web, 'notch.css'), 'utf8')
  // a CSP começa fechada: nada de rede (só arquivo local)
  expect(html).toContain("default-src 'none'")
  expect(html).toContain("base-uri 'none'")
  expect(html).toContain("form-action 'none'")
  // o painel aberto cabe em 160 pt: o que não cabe sai da lista e vira "+N" no título
  expect(js).toContain('c.execucoes.slice(0, 1)')
  expect(js).toContain('Trabalhando · +')
  expect(html).not.toMatch(/connect-src[^"]*https?:/)
  for (const t of [html, js, css]) expect(t).not.toMatch(/https?:\/\//)
  expect(js).not.toMatch(
    /fetch\(|XMLHttpRequest|WebSocket|localStorage|sessionStorage|innerHTML|insertAdjacentHTML|eval\(/,
  )
})

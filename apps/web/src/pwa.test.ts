import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { escuro } from '@broto/tokens'

const publico = (n: string) => new URL(`../public/${n}`, import.meta.url)

describe('PWA (#475)', () => {
  const m = JSON.parse(readFileSync(publico('manifest.webmanifest'), 'utf8'))
  test('manifesto instalável', () => {
    expect(m.display).toBe('standalone')
    expect(m.start_url).toBe('/')
    expect(m.description).not.toMatch(/celular|iphone|android/i)
    const tamanhos = m.icons.map((i: { sizes: string }) => i.sizes)
    expect(tamanhos).toContain('192x192')
    expect(tamanhos).toContain('512x512')
    for (const i of m.icons) expect(readFileSync(publico(i.src.slice(1))).length).toBeGreaterThan(100)
  })
  test('cores do manifesto e do index iguais ao fundo do tema escuro', () => {
    expect(m.theme_color).toBe(escuro.fundo)
    expect(m.background_color).toBe(escuro.fundo)
    const h = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
    expect(h).toContain(`name="theme-color" content="${escuro.fundo}"`)
  })
  test('index liga manifesto e ícone da Apple', () => {
    const h = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
    expect(h).toContain('rel="manifest"')
    expect(h).toContain('rel="apple-touch-icon"')
    expect(readFileSync(publico('icones/apple-touch-icon.png')).length).toBeGreaterThan(100)
  })
  test('service worker não guarda dados', () => {
    const sw = readFileSync(publico('sw.js'), 'utf8')
    expect(sw).toContain("startsWith('/api/')")
    expect(sw).toContain("req.method !== 'GET'")
    expect(sw).not.toMatch(/\/api\/w\//)
  })
})

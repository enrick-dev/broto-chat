import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { inflateSync } from 'node:zlib'
import { claro, escuro } from '@broto/tokens'

const publico = (n: string) => new URL(`../public/${n}`, import.meta.url)

// alfa do pixel (0, 0) de um PNG RGBA gerado por scripts/gera-icones-pwa.mjs (filtro 0 por linha)
function alfaDoCanto(n: string) {
  const b = readFileSync(publico(n))
  expect(b[25]).toBe(6)
  const idat: Buffer[] = []
  for (let o = 8; o < b.length; ) {
    const tam = b.readUInt32BE(o)
    if (b.toString('latin1', o + 4, o + 8) === 'IDAT') idat.push(b.subarray(o + 8, o + 8 + tam))
    o += 12 + tam
  }
  return inflateSync(Buffer.concat(idat))[4]
}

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
  test('any transparente e maskable com fundo cheio, em arquivos separados', () => {
    const icones = m.icons as { src: string; purpose: string }[]
    const any = icones.filter((i) => i.purpose === 'any').map((i) => i.src)
    const mask = icones.filter((i) => i.purpose === 'maskable').map((i) => i.src)
    expect(any.length + mask.length).toBe(icones.length)
    expect(any).toHaveLength(2)
    expect(mask).toHaveLength(2)
    expect(any.some((s) => mask.includes(s))).toBe(false)
    for (const s of any) expect(alfaDoCanto(s.slice(1))).toBe(0)
    for (const s of mask) expect(alfaDoCanto(s.slice(1))).toBe(255)
    expect(alfaDoCanto('icones/apple-touch-icon.png')).toBe(255)
    expect(readFileSync(publico('icones/broto.svg'), 'utf8')).not.toContain('<rect')
  })
  test('cores do manifesto e do index iguais ao fundo do tema escuro', () => {
    expect(m.theme_color).toBe(escuro.fundo)
    expect(m.background_color).toBe(escuro.fundo)
    const h = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
    expect(h).toContain(`name="theme-color" content="${escuro.fundo}"`)
    expect(h).toContain(`name="theme-color" content="${claro.fundo}" media="(prefers-color-scheme: light)"`)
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

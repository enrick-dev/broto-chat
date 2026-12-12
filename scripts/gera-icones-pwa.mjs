// Gera os PNGs do ícone do app a partir da mesma geometria do apps/web/public/icones/broto.svg,
// sem dependências. "any" sai com fundo transparente (só o Broto); "maskable" e apple-touch saem
// com o grafite cheio, porque o sistema recorta o ícone e pinta o transparente de preto ou branco. Uso: bun scripts/gera-icones-pwa.mjs

import { writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'

const FUNDO = [0x1a, 0x1a, 0x1a]
const OURO = [0xf2, 0xc9, 0x4c]
const OURO_CLARO = [0xf8, 0xdc, 0x82]
const BRANCO = [255, 255, 255]

// geometria em um quadro de 512 (a mesma do SVG); o corpo cabe na zona segura do ícone mascarável
const corpo = { cx: 256, cy: 251, rx: 118, ry: 123 }
const olhos = [216, 296].map((cx) => ({ cx, cy: 250, rx: 15, ry: 24 }))
const brilhos = [221, 301].map((cx) => ({ cx, cy: 240, rx: 5, ry: 5 }))
const dentro = (e, x, y) => ((x - e.cx) / e.rx) ** 2 + ((y - e.cy) / e.ry) ** 2 <= 1

function cor(x, y, cheio) {
  if (brilhos.some((e) => dentro(e, x, y))) return BRANCO
  if (olhos.some((e) => dentro(e, x, y))) return FUNDO
  if (dentro(corpo, x, y)) {
    const t = Math.min(1, Math.hypot((x - 195) / 410, (y - 154) / 410))
    return OURO_CLARO.map((c, i) => c + (OURO[i] - c) * t)
  }
  return cheio ? FUNDO : null
}

const crcTab = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc = (b) => {
  let c = 0xffffffff
  for (const x of b) c = crcTab[(c ^ x) & 255] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
const bloco = (tipo, dados) => {
  const b = Buffer.alloc(12 + dados.length)
  b.writeUInt32BE(dados.length, 0)
  b.write(tipo, 4, 'latin1')
  dados.copy(b, 8)
  b.writeUInt32BE(crc(b.subarray(4, 8 + dados.length)), 8 + dados.length)
  return b
}

// RGBA; nas bordas do Broto a cor é a média só das amostras opacas, e o alfa é a fração delas
function png(tam, cheio) {
  const SS = 3
  const linhas = Buffer.alloc(tam * (tam * 4 + 1))
  for (let y = 0; y < tam; y++) {
    const o = y * (tam * 4 + 1)
    for (let x = 0; x < tam; x++) {
      const s = [0, 0, 0]
      let n = 0
      for (let j = 0; j < SS; j++)
        for (let i = 0; i < SS; i++) {
          const c = cor(((x + (i + 0.5) / SS) * 512) / tam, ((y + (j + 0.5) / SS) * 512) / tam, cheio)
          if (!c) continue
          n++
          for (let k = 0; k < 3; k++) s[k] += c[k]
        }
      const p = o + 1 + x * 4
      for (let k = 0; k < 3; k++) linhas[p + k] = n ? Math.round(s[k] / n) : 0
      linhas[p + 3] = Math.round((n * 255) / (SS * SS))
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(tam, 0)
  ihdr.writeUInt32BE(tam, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    bloco('IHDR', ihdr),
    bloco('IDAT', deflateSync(linhas)),
    bloco('IEND', Buffer.alloc(0)),
  ])
}

const pasta = new URL('../apps/web/public/icones/', import.meta.url)
for (const [nome, tam, cheio] of [
  ['icone-192.png', 192, false],
  ['icone-512.png', 512, false],
  ['icone-maskable-192.png', 192, true],
  ['icone-maskable-512.png', 512, true],
  ['apple-touch-icon.png', 180, true],
])
  writeFileSync(new URL(nome, pasta), png(tam, cheio))

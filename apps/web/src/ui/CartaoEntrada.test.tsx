import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { CartaoEntrada, MEDIDAS_ENTRADA, TrioEntrada } from './CartaoEntrada'
import { Jardim, sorteiaJardim, TOTAL_JARDIM, TOTAL_JARDIM_CELULAR } from './Jardim'

const lê = (caminho: string) => readFileSync(new URL(caminho, import.meta.url), 'utf8')
const inicioCss = lê('../../../desktop/recursos/inicio/inicio.css')
const inicioJs = lê('../../../desktop/recursos/inicio/inicio.js')
const entradaCss = lê('../entrada.css')

describe('jardim das telas de entrada', () => {
  test('o sorteio sai igual ao do app de computador (inicio.js)', () => {
    const fonte = inicioJs.slice(inicioJs.indexOf('const CORES'), inicioJs.indexOf('// ---- telas'))
    const feitos: Record<string, string>[] = []
    const documento = {
      querySelector: () => ({ append: (b: Record<string, string>) => feitos.push(b) }),
      createElement: () => {
        const b: Record<string, unknown> = {}
        b.style = { setProperty: (k: string, v: string) => (b[k] = v) }
        b.setAttribute = (k: string, v: string) => (b[k] = v)
        return b
      },
    }
    new Function('document', '$', fonte)(documento, () => documento.querySelector())
    const plantas = sorteiaJardim()
    expect(feitos.length).toBe(TOTAL_JARDIM)
    feitos.forEach((b, i) => {
      const p = plantas[i]
      expect(b.size).toBe(String(p?.tamanho))
      expect(b.color).toBe(p?.cor)
      expect(b.expression).toBe(p?.expressao)
      expect(b.frozen).toBe(String(p?.congelado))
      expect(b['--o']).toBe(String(p?.opacidade))
      expect(b['--x']).toBe(`${p?.dx}px`)
      expect(b['--y']).toBe(`${p?.dy}px`)
      expect(b['--t']).toBe(`${p?.duracao}s`)
      expect(b['--d']).toBe(`${p?.atraso}s`)
    })
  })

  test('o miolo fica livre para o cartão e o tamanho vai de 18 a 48', () => {
    for (const p of sorteiaJardim()) {
      expect(p.esquerda <= 32 || p.esquerda >= 68).toBe(true)
      expect(p.tamanho).toBeGreaterThanOrEqual(18)
      expect(p.tamanho).toBeLessThanOrEqual(48)
    }
  })

  test('são 22 Brotos escondidos dos leitores de tela; só 10 no celular', () => {
    const h = renderToStaticMarkup(<Jardim />)
    expect(h).toContain('aria-hidden="true"')
    expect(h.match(/<broto-pet/g)?.length).toBe(TOTAL_JARDIM)
    expect(h.match(/so-largo/g)?.length).toBe(TOTAL_JARDIM - TOTAL_JARDIM_CELULAR)
  })
})

describe('cartão de entrada', () => {
  test('as medidas-chave batem com as do inicio.css', () => {
    const cartao = inicioCss.slice(inicioCss.indexOf('\n.cartao {'), inicioCss.indexOf('@keyframes entra'))
    expect(cartao).toContain(`width: min(${MEDIDAS_ENTRADA.largura}px, 100%)`)
    expect(cartao).toContain(`border-radius: ${MEDIDAS_ENTRADA.raio}px`)
    expect(cartao).toContain(`padding: ${MEDIDAS_ENTRADA.padding}`)
    const nosso = entradaCss.slice(
      entradaCss.indexOf('.entrada-cartao {'),
      entradaCss.indexOf('@keyframes entra'),
    )
    expect(nosso).toContain(`width: min(${MEDIDAS_ENTRADA.largura}px, 100%)`)
    expect(nosso).toContain(`border-radius: ${MEDIDAS_ENTRADA.raio}px`)
    expect(nosso).toContain(`padding: ${MEDIDAS_ENTRADA.padding}`)
  })

  test('as duas casas não trazem cor própria: só tokens', () => {
    const semCor = (css: string) => css.replace(/rgba?\([^)]*\)|#000\b/g, '')
    expect(semCor(inicioCss)).not.toMatch(/#[0-9a-fA-F]{3,6}\b/)
    expect(semCor(entradaCss)).not.toMatch(/#[0-9a-fA-F]{3,6}\b/)
  })

  test('com movimento reduzido: Brotos parados e cartão sem animação', () => {
    for (const css of [inicioCss, entradaCss]) {
      const bloco = css.slice(css.indexOf('prefers-reduced-motion: reduce'))
      expect(bloco).toContain('animation: none')
    }
  })

  test('mostra o trio, o título e a linha de baixo', () => {
    const h = renderToStaticMarkup(
      <CartaoEntrada cabecalho={<TrioEntrada />} passo="entrar" fora="Senhas no cofre.">
        <h1>Entrar no broto.chat</h1>
      </CartaoEntrada>,
    )
    expect(h).toContain('entrada-cartao')
    expect(h).toContain('Entrar no broto.chat')
    expect(h).toContain('Senhas no cofre.')
    expect(h.match(/<broto-pet/g)?.length).toBe(TOTAL_JARDIM + 3)
  })
})

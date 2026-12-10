import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { Esqueleto, Falha } from './Estados'

describe('Esqueleto', () => {
  test('anuncia carregando e tem 3 linhas', () => {
    const h = renderToString(<Esqueleto />)
    expect(h).toContain('role="status"')
    expect(h).toContain('aria-busy="true"')
    expect(h.match(/esqueleto-linha/g)?.length).toBe(3)
  })
})

describe('Falha', () => {
  test('é alerta e tem o botão de tentar de novo', () => {
    const h = renderToString(<Falha aoTentar={() => {}} />)
    expect(h).toContain('role="alert"')
    expect(h).toContain('Tentar de novo')
  })

  test('usa classes próprias e deixa o nível do título ser escolhido', () => {
    const h = renderToString(<Falha aoTentar={() => {}} nivel="h3" />)
    expect(h).toContain('<h3 class="falha-titulo">')
    expect(h).toContain('class="falha-texto"')
  })
})

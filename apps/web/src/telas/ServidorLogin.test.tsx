import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { ServidorLogin } from './ServidorLogin'

describe('ServidorLogin', () => {
  test('começa verificando, sem inventar versão', () => {
    ;(globalThis as { location?: unknown }).location = { host: 'localhost:3000', hostname: 'localhost' }
    const html = renderToString(<ServidorLogin />)
    expect(html).toContain('Verificando o servidor')
    expect(html).toContain('Servidor neste computador')
    expect(html).not.toContain('versão')
  })
})

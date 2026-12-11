import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { PainelServidorVista } from './PainelServidor'

describe('painel do servidor no login', () => {
  test('online mostra versão e endereço público', () => {
    const h = renderToStaticMarkup(
      <PainelServidorVista
        estado={{
          tipo: 'ok',
          info: { ok: true, app: 'broto.chat', versao: '0.2.0', publico: 'https://x.dev' },
        }}
        endereco="localhost:3000"
        noApp={false}
      />,
    )
    expect(h).toContain('broto.chat 0.2.0')
    expect(h).toContain('Online')
    expect(h).toContain('https://x.dev')
    expect(h).toContain('Navegador')
  })
  test('sem resposta e no app', () => {
    const h = renderToStaticMarkup(
      <PainelServidorVista estado={{ tipo: 'fora' }} endereco="localhost:3000" noApp />,
    )
    expect(h).toContain('Sem resposta')
    expect(h).toContain('localhost:3000')
    expect(h).toContain('Este computador (app)')
  })
})

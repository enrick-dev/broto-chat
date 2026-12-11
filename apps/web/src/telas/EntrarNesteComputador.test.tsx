import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { BotaoEntrarNesteComputador, EntrarNesteComputador, pedeBilhete } from './EntrarNesteComputador'

describe('entrar neste computador', () => {
  test('botão com texto', () => {
    const h = renderToStaticMarkup(<BotaoEntrarNesteComputador ocupado={false} erro="" aoClicar={() => {}} />)
    expect(h).toContain('Entrar neste computador')
    expect(h).not.toContain('role="alert"')
  })
  test('ocupado desabilita e erro é anunciado', () => {
    const h = renderToStaticMarkup(
      <BotaoEntrarNesteComputador ocupado erro="Bilhete inválido ou vencido." aoClicar={() => {}} />,
    )
    expect(h).toContain('Entrando…')
    expect(h).toContain('disabled')
    expect(h).toContain('role="alert"')
  })
  test('sem a flag ou fora do app, nada aparece', () => {
    expect(pedeBilhete).toBeDefined()
    expect(renderToStaticMarkup(<EntrarNesteComputador aoEntrar={() => {}} />)).toBe('')
  })
})

import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { BotaoAprovar } from './BotaoAprovar'

describe('BotaoAprovar', () => {
  test('ação que volta: botão normal de Aprovar', () => {
    const h = renderToStaticMarkup(<BotaoAprovar onAprova={() => {}} />)
    expect(h).toContain('Aprovar')
    expect(h).not.toContain('Segurar')
  })
  test('ação que não volta: pede segurar e explica', () => {
    const h = renderToStaticMarkup(<BotaoAprovar irreversivel onAprova={() => {}} />)
    expect(h).toContain('Segurar para aprovar')
    expect(h).toContain('Esta ação não volta')
    expect(h).toContain('aria-describedby')
  })
})

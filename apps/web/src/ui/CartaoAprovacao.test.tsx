import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { VistaAprovacao } from './CartaoAprovacao'

const base = {
  id: 'a1',
  workspaceId: 'w',
  execucaoId: 'e',
  agenteId: 'g',
  conversaId: null,
  ferramenta: 'x',
  argumentos: {},
  titulo: 'Enviar o e-mail',
  resumo: 'SEGREDO-123',
  risco: 'baixo',
  motivo: '',
  liberavel: false,
  estado: 'aprovada',
  decididaPor: null,
  decididaEm: 1,
  criadoEm: 0,
} as never

describe('CartaoAprovacao', () => {
  test('mostra selo, título e rastro, sem o resumo', () => {
    const h = renderToStaticMarkup(<VistaAprovacao ap={base} />)
    expect(h).toContain('Aprovado')
    expect(h).toContain('Enviar o e-mail')
    expect(h).not.toContain('SEGREDO-123')
  })
  test('pendente não renderiza', () => {
    expect(
      renderToStaticMarkup(<VistaAprovacao ap={{ ...(base as object), estado: 'pendente' } as never} />),
    ).toBe('')
  })
})

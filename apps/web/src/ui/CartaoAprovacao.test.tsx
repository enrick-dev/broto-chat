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
  test('mostra selo, título, rastro e o detalhe recolhido', () => {
    const h = renderToStaticMarkup(<VistaAprovacao ap={base} />)
    expect(h).toContain('Aprovado')
    expect(h).toContain('Enviar o e-mail')
    expect(h).toContain('Ver o que foi feito')
  })
  test('pedido do cofre nunca mostra o resumo nem os argumentos', () => {
    const ap = {
      ...(base as object),
      ferramenta: 'cofre_pedir',
      argumentos: { nome: 'X', valor: 'SEGREDO-9' },
    }
    const h = renderToStaticMarkup(<VistaAprovacao ap={ap as never} />)
    expect(h).not.toContain('SEGREDO')
    expect(h).not.toContain('Ver o que')
  })
  test('pendente não renderiza', () => {
    expect(
      renderToStaticMarkup(<VistaAprovacao ap={{ ...(base as object), estado: 'pendente' } as never} />),
    ).toBe('')
  })
})

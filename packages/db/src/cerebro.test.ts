import { expect, test } from 'bun:test'
import { Banco } from './index'

test('cérebro: busca por relevância, sem acento e com qualquer palavra quando todas não acham', () => {
  const b = new Banco()
  const ws = b.criaWorkspace('T', b.criaPessoa('a@a.com', 'A', 'x').id)
  b.criaPagina({
    workspaceId: ws.id,
    slug: 'aprovacao-de-pedidos',
    titulo: 'Aprovação de pedidos',
    corpo: '## Regra\n\nTodo pedido acima de R$ 500 passa pelo financeiro.',
    autorTipo: 'pessoa',
    autorId: null,
    resumo: 'Quem aprova pedido caro',
    tipo: 'regra',
  })
  b.criaPagina({
    workspaceId: ws.id,
    slug: 'ferias',
    titulo: 'Férias',
    corpo: 'Peça com 30 dias.',
    autorTipo: 'pessoa',
    autorId: null,
  })
  const r = b.buscaCerebro(ws.id, 'aprovacao financeiro')
  expect(r[0]?.nota.slug).toBe('aprovacao-de-pedidos')
  expect(b.buscaCerebro(ws.id, 'ferias xyz').length).toBe(1)
})

import { describe, expect, test } from 'bun:test'
import type { ContaIa } from '@broto/tipos'
import { renderToStaticMarkup } from 'react-dom/server'
import { CartaoConta, SeloConta } from './ContasIaSecao'

const conta = (o: Partial<ContaIa> = {}): ContaIa => ({
  id: 'c1',
  workspaceId: 'w',
  provedor: 'anthropic',
  apelido: 'Pessoal',
  email: 'ana@b.c',
  plano: 'Max',
  ordem: 0,
  estado: 'ativa',
  limiteAte: null,
  ultimos4: 'wxyz',
  criadoPor: null,
  criadoEm: 0,
  atualizadoEm: 0,
  removidaEm: null,
  ...o,
})

describe('contas de IA', () => {
  test('selo diz o estado com texto', () => {
    expect(renderToStaticMarkup(<SeloConta conta={conta()} />)).toContain('Pronto')
    expect(renderToStaticMarkup(<SeloConta conta={conta({ estado: 'desativada' })} />)).toContain('Pausada')
    expect(renderToStaticMarkup(<SeloConta conta={conta({ estado: 'invalida' })} />)).toContain('recusado')
    expect(
      renderToStaticMarkup(
        <SeloConta conta={conta({ estado: 'limite', limiteAte: Date.now() + 3_600_000 })} />,
      ),
    ).toContain('Sem limite agora, volta')
  })
  test('cartão mostra nome e plano, e-mail mascarado, sem fim da credencial', () => {
    const h = renderToStaticMarkup(
      <CartaoConta
        conta={conta()}
        posicao={1}
        aoRenomear={async () => {}}
        aoAlternar={() => {}}
        aoRemover={() => {}}
      />,
    )
    expect(h).toContain('Pessoal')
    expect(h).toContain('Max')
    expect(h).toContain('an•••@b.c')
    expect(h).not.toContain('wxyz')
    expect(h).toContain('aria-label="Pessoal, pronta"')
  })
})

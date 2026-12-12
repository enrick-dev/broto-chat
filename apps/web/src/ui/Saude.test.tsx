import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { CartaoSaude, LinhaSaude, piorEstado } from './Saude'

describe('LinhaSaude', () => {
  test.each([
    ['ok', 'Tudo certo'],
    ['atencao', 'Atenção'],
    ['problema', 'Problema'],
  ] as const)('estado %s tem rótulo falado e classe', (estado, texto) => {
    const h = renderToString(<LinhaSaude titulo="Disco" estado={estado} />)
    expect(h).toContain(`saude-${estado}`)
    expect(h).toContain(`aria-label="${texto}"`)
  })

  test('mostra a ação ao lado e desabilita quando ocupada', () => {
    const h = renderToString(
      <LinhaSaude
        titulo="Cópia"
        estado="atencao"
        acao={{ rotulo: 'Fazer cópia agora', aoClicar: () => {}, ocupado: true }}
      />,
    )
    expect(h).toContain('Fazer cópia agora')
    expect(h).toContain('disabled')
    expect(h).toContain('aria-busy="true"')
  })
})

describe('CartaoSaude', () => {
  test('pior estado manda no resumo', () => {
    expect(piorEstado(['ok', 'atencao', 'problema'])).toBe('problema')
    expect(piorEstado(['ok', 'atencao'])).toBe('atencao')
    expect(piorEstado([])).toBe('ok')
  })

  test('resume quantos pontos pedem olhar', () => {
    const h = renderToString(
      <CartaoSaude titulo="Servidor" estados={['ok', 'atencao', 'problema']}>
        <LinhaSaude titulo="A" estado="ok" />
      </CartaoSaude>,
    )
    expect(h).toContain('2 pontos para ver')
    const ok = renderToString(
      <CartaoSaude titulo="Servidor" estados={['ok']}>
        {null}
      </CartaoSaude>,
    )
    expect(ok).toContain('Tudo certo')
  })
})

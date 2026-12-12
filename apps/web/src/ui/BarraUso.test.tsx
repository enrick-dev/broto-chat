import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { BarraUso, nivelDoUso } from './BarraUso'

describe('nivelDoUso', () => {
  test('separa livre, ok, perto e no teto', () => {
    expect(nivelDoUso(5, null)).toBe('livre')
    expect(nivelDoUso(5, 10)).toBe('ok')
    expect(nivelDoUso(8, 10)).toBe('perto')
    expect(nivelDoUso(10, 10)).toBe('no-teto')
    expect(nivelDoUso(12, 10)).toBe('no-teto')
    expect(nivelDoUso(0, 0)).toBe('no-teto')
    expect(nivelDoUso(5, 10, 0.5)).toBe('perto')
  })
})

describe('BarraUso', () => {
  test('é progressbar com valores e texto do estado', () => {
    const h = renderToString(<BarraUso rotulo="Execuções do dia" usado={9} teto={10} />)
    expect(h).toContain('role="progressbar"')
    expect(h).toContain('aria-valuenow="90"')
    expect(h).toContain('aria-valuemax="100"')
    expect(h).toContain('9 de 10')
    expect(h).toContain('Perto do teto')
    expect(h).toContain('nivel-perto')
  })

  test('no teto diz em texto, não só na cor', () => {
    const h = renderToString(<BarraUso rotulo="Gasto do mês" usado={30} teto={20} />)
    expect(h).toContain('Parado no teto')
    expect(h).toContain('aria-valuenow="100"')
  })

  test('teto 0 é barra cheia e mantém o "de 0"', () => {
    const h = renderToString(<BarraUso rotulo="Gasto do mês" usado={0} teto={0} />)
    expect(h).toContain('0 de 0')
    expect(h).toContain('Parado no teto')
    expect(h).toContain('aria-valuenow="100"')
    expect(h).toContain('width:100%')
  })

  test('sem teto não desenha trilho', () => {
    const h = renderToString(<BarraUso rotulo="Gasto do mês" usado={3} teto={null} />)
    expect(h).not.toContain('progressbar')
    expect(h).toContain('Sem teto')
  })

  test('erro é alerta com tentar de novo, sem puxar o foco', () => {
    const h = renderToString(<BarraUso rotulo="Gasto do mês" erro aoTentar={() => {}} />)
    expect(h).toContain('role="alert"')
    expect(h).toContain('Tentar de novo')
    expect(h).not.toContain('falha-titulo')
  })

  test('vazio, carregando e erro', () => {
    expect(renderToString(<BarraUso rotulo="Gasto do mês" />)).toContain('Nada usado ainda')
    expect(renderToString(<BarraUso rotulo="Gasto do mês" carregando />)).toContain('aria-busy="true"')
    expect(renderToString(<BarraUso rotulo="Gasto do mês" erro aoTentar={() => {}} />)).toContain(
      'role="alert"',
    )
  })
})

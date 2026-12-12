import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ItemResumo, ResumoDeVolta } from '../api'
import { destinoDe, dispositivo, ResumoDeVoltaVista, tempoFora } from './ResumoDeVoltaVista'

const item = (n: number, p: Partial<ItemResumo> = {}): ItemResumo => ({
  chave: `k${n}`,
  tipo: 'entrega',
  titulo: `Item ${n}`,
  autor: 'Davi',
  em: Date.now() - 60_000,
  ...p,
})
const resumo = (p: Partial<ResumoDeVolta> = {}): ResumoDeVolta => ({
  mostrar: true,
  fora: 3 * 3_600_000,
  grupos: { esperando: [], falhou: [], feito: [] },
  total: 0,
  ...p,
})
const vista = (r: ResumoDeVolta) =>
  renderToStaticMarkup(
    <ResumoDeVoltaVista resumo={r} aoAbrir={() => {}} aoVerCaixa={() => {}} aoDispensar={() => {}} />,
  )

describe('resumo de volta (#292)', () => {
  test('sem nada para mostrar, não aparece', () => {
    expect(vista(resumo({ mostrar: false }))).toBe('')
    expect(vista(resumo({ total: 0 }))).toBe('')
  })

  test('grupos com texto e ícone, só os que têm itens', () => {
    const h = vista(
      resumo({
        grupos: { esperando: [item(1, { tipo: 'aprovacao' })], falhou: [], feito: [item(2)] },
        total: 2,
      }),
    )
    expect(h).toContain('Enquanto você esteve fora')
    expect(h).toContain('3 h · 2 novidades')
    expect(h).toContain('Esperando você')
    expect(h).toContain('Feito')
    expect(h).not.toContain('Falhou')
    expect(h).toContain('aria-label="Dispensar o resumo"')
    expect(h).toContain('aria-expanded="true"')
  })

  test('muitos itens: três por grupo e o resto vai para a Caixa', () => {
    const feito = Array.from({ length: 5 }, (_, i) => item(i))
    const h = vista(resumo({ grupos: { esperando: [], falhou: [], feito }, total: 5 }))
    expect(h).toContain('Item 2')
    expect(h).not.toContain('Item 3')
    expect(h).toContain('Mais 2 na Caixa')
  })

  test('tempo fora sem segundos', () => {
    expect(tempoFora(40 * 60_000)).toBe('40 min')
    expect(tempoFora(5 * 3_600_000)).toBe('5 h')
    expect(tempoFora(3 * 86_400_000)).toBe('3 dias')
  })

  test('aprovação leva ao cartão no Início; conversa leva à conversa', () => {
    expect(destinoDe('w1', { tela: 'aprovar', aprovacaoId: 'a1' })).toBe('/w/w1')
    expect(destinoDe('w1', undefined)).toBe('/w/w1')
    expect(destinoDe('w1', { tela: 'conversa', conversaId: 'c1', threadId: 't1' })).toBe('/w/w1/c/c1/t/t1')
  })

  test('dispositivo: cria um id válido uma vez e reaproveita', () => {
    const m = new Map<string, string>()
    const g = {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
    }
    const a = dispositivo(g)
    expect(a).toMatch(/^[\w-]{8,64}$/)
    expect(dispositivo(g)).toBe(a)
    m.set('broto:dispositivo', '../x')
    expect(dispositivo(g)).not.toBe('../x')
  })
})

import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ItemResumo, ResumoDeVolta } from '../api'
import {
  anuncio,
  destinoDe,
  dispositivo,
  ResumoDeVoltaVista,
  rotuloCaixa,
  separa,
  tempoFora,
} from './ResumoDeVoltaVista'
import { cacheDeResumo } from './resumoCache'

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
        grupos: { esperando: [item(1, { tipo: 'mencao' })], falhou: [], feito: [item(2)] },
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
    const falhou = Array.from({ length: 5 }, (_, i) => item(i, { tipo: 'falha' }))
    const h = vista(resumo({ grupos: { esperando: [], falhou, feito }, total: 10 }))
    expect(h).toContain('Item 2')
    expect(h).not.toContain('Item 3')
    // Feito recolhido: a contagem enganaria
    expect(h).toContain('Ver tudo na Caixa')
    expect(h).not.toContain('Mais 4')
  })

  test('link da Caixa conta só o que sobra dos grupos à vista', () => {
    const cinco = (tipo?: Partial<ItemResumo>) => Array.from({ length: 5 }, (_, i) => item(i, tipo))
    const falhou = cinco({ tipo: 'falha' })
    expect(rotuloCaixa({ esperando: [], falhou, feito: cinco() }, false)).toBe('Ver tudo na Caixa')
    expect(rotuloCaixa({ esperando: [], falhou, feito: cinco() }, true)).toBe('Mais 4 na Caixa')
    expect(rotuloCaixa({ esperando: [], falhou, feito: [] }, false)).toBe('Mais 2 na Caixa')
    expect(rotuloCaixa({ esperando: [], falhou: [], feito: [] }, false)).toBe('Ver tudo na Caixa')
  })

  test('com pedido pendente, o resumo ganha com-pedido e cede espaço (#580)', () => {
    const sem = vista(resumo({ grupos: { esperando: [], falhou: [], feito: [item(1)] }, total: 1 }))
    expect(sem).toContain('resumo-volta"')
    expect(sem).not.toContain('com-pedido')
    const com = vista(
      resumo({
        grupos: { esperando: [item(1, { tipo: 'aprovacao' })], falhou: [], feito: [item(2)] },
        total: 2,
      }),
    )
    expect(com).toContain('resumo-volta com-pedido')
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

  test('Feito começa recolhido, com contagem; Esperando e Falhou abertos', () => {
    const h = vista(
      resumo({
        grupos: {
          esperando: [item(1, { tipo: 'mencao' })],
          falhou: [item(2, { tipo: 'falha' })],
          feito: [item(3)],
        },
        total: 3,
      }),
    )
    expect(h).toContain('Item 1')
    expect(h).toContain('Item 2')
    expect(h).not.toContain('Item 3')
    expect(h).toContain('aria-expanded="false"')
    expect(h).toContain('resumo-volta-icone esperando')
    expect(h).toContain('resumo-volta-icone falhou')
    expect(h).toContain('resumo-volta-icone feito')
  })

  test('aprovações não se repetem: ficam nos pedidos abaixo', () => {
    const r = resumo({
      grupos: {
        esperando: [
          item(1, { tipo: 'aprovacao', titulo: 'Pedido A' }),
          item(2, { tipo: 'aprovacao', titulo: 'Pedido B' }),
        ],
        falhou: [],
        feito: [],
      },
      total: 2,
    })
    expect(separa(r)).toEqual({ lista: { esperando: [], falhou: [], feito: [] }, aprovacoes: 2 })
    const h = vista(r)
    expect(h).not.toContain('Pedido A')
    expect(h).toContain('Esperando você')
    expect(h).toContain('nos pedidos abaixo')
  })

  test('anuncia só a contagem, sem mover o foco', () => {
    const r = resumo({ grupos: { esperando: [item(1), item(2)], falhou: [], feito: [item(3)] }, total: 3 })
    expect(anuncio(r)).toBe('3 novidades enquanto você esteve fora, 2 esperando você')
    expect(vista(r)).toContain('role="status"')
    expect(vista(r)).not.toContain('autofocus')
  })
})

describe('pedido do resumo por workspace', () => {
  const r = resumo({ total: 1, grupos: { esperando: [], falhou: [], feito: [item(1)] } })

  test('montar, desmontar antes da resposta e montar de novo: o resumo chega e a visita marca uma vez', async () => {
    const c = cacheDeResumo()
    let buscas = 0
    let marcas = 0
    let solta: (v: ResumoDeVolta) => void = () => {}
    const busca = () => {
      buscas++
      return new Promise<ResumoDeVolta>((ok) => {
        solta = ok
      })
    }
    const primeira = c.pega('w1', busca, () => marcas++)
    const segunda = c.pega('w1', busca, () => marcas++)
    expect(marcas).toBe(0)
    solta(r)
    expect(await segunda).toBe(r)
    expect(await primeira).toBe(r)
    expect(buscas).toBe(1)
    expect(marcas).toBe(1)
  })

  test('falhou: não marca a visita e tenta de novo na próxima montagem', async () => {
    const c = cacheDeResumo()
    let marcas = 0
    expect(
      await c.pega(
        'w1',
        () => Promise.reject(new Error('x')),
        () => marcas++,
      ),
    ).toBeNull()
    expect(marcas).toBe(0)
    expect(
      await c.pega(
        'w1',
        () => Promise.resolve(r),
        () => marcas++,
      ),
    ).toBe(r)
    expect(marcas).toBe(1)
  })

  test('dispensado não volta nesta página', async () => {
    const c = cacheDeResumo()
    await c.pega(
      'w1',
      () => Promise.resolve(r),
      () => {},
    )
    c.dispensa('w1')
    expect(
      await c.pega(
        'w1',
        () => Promise.resolve(r),
        () => {},
      ),
    ).toBeNull()
  })
})

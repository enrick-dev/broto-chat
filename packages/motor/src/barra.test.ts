import { describe, expect, test } from 'bun:test'
import { Barra, comandosDisponiveis, type GanchosBarra, type PedidoBarra } from './barra'

const base: PedidoBarra = {
  chave: 'k1',
  pessoa: 'ana',
  texto: '/pausar',
  tela: 'conversa',
  permissoes: ['ver', 'conversar'],
  origem: 'barra',
}

function monta() {
  const chamadas = { executa: 0, cartao: 0, seiva: 0, rastro: [] as string[] }
  const g: GanchosBarra = {
    executa: async () => (chamadas.executa++, { estado: 'feito' }),
    criaCartao: async () => (chamadas.cartao++, 'c1'),
    enviaASeiva: async () => (chamadas.seiva++, { estado: 'pedido' }),
    registra: (p, r) => chamadas.rastro.push(`${p.origem}:${p.texto}:${r.estado}`),
  }
  return { barra: new Barra(g), chamadas }
}

describe('barra', () => {
  test('filtra por tela e permissão', () => {
    expect(
      comandosDisponiveis('conversa', ['ver', 'conversar', 'maquinas']).map((c) => c.nome),
    ).not.toContain('assumir')
    expect(comandosDisponiveis('maquinas', ['maquinas']).map((c) => c.nome)).toEqual(['assumir'])
  })
  test('mesma chave não duplica efeito', async () => {
    const { barra, chamadas } = monta()
    await Promise.all([barra.executa(base), barra.executa(base)])
    await barra.executa(base)
    expect(chamadas.executa).toBe(1)
    expect(chamadas.rastro.length).toBe(1)
  })
  test('comando que pede ok gera cartão e não executa', async () => {
    const { barra, chamadas } = monta()
    const r = await barra.executa({ ...base, texto: '/assumir', tela: 'maquinas', permissoes: ['maquinas'] })
    expect(r).toEqual({ estado: 'pede_ok', cartaoId: 'c1' })
    expect(chamadas.executa).toBe(0)
  })
  test('sem permissão recusa e texto livre vai à Seiva', async () => {
    const { barra, chamadas } = monta()
    expect((await barra.executa({ ...base, chave: 'k2', permissoes: ['ver'] })).estado).toBe('recusado')
    expect((await barra.executa({ ...base, chave: 'k3', texto: 'oi Seiva' })).estado).toBe('pedido')
    expect(chamadas.seiva).toBe(1)
    expect(chamadas.rastro[0]).toContain('barra:')
  })
})

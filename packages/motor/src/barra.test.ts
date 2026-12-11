import { describe, expect, test } from 'bun:test'
import {
  Barra,
  COMANDOS_BARRA,
  comandosDisponiveis,
  executaAprovado,
  type GanchosBarra,
  leTexto,
  type PedidoBarra,
} from './barra'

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
  test('chave não colide quando a pessoa tem dois pontos', async () => {
    const { barra, chamadas } = monta()
    await barra.executa({ ...base, pessoa: 'a:b', chave: 'c' })
    await barra.executa({ ...base, pessoa: 'a', chave: 'b:c' })
    expect(chamadas.executa).toBe(2)
  })
  test('mesma chave com pedido diferente é recusada', async () => {
    const { barra, chamadas } = monta()
    await barra.executa(base)
    const r = await barra.executa({ ...base, texto: '/continuar' })
    expect(r.estado).toBe('recusado')
    expect(chamadas.executa).toBe(1)
  })
  test('erro do gancho não vaza e não fica guardado; registra que falha não rejeita', async () => {
    let falha = true
    const detalhes: unknown[] = []
    const barra = new Barra({
      executa: async () => {
        if (falha) throw new Error('segredo interno')
        return { estado: 'feito' }
      },
      criaCartao: async () => 'c',
      enviaASeiva: async () => ({ estado: 'pedido' }),
      registra: () => {
        throw new Error('rastro fora')
      },
      erro: (e) => detalhes.push(e),
    })
    const r = await barra.executa(base)
    expect(r).toEqual({ estado: 'recusado', motivo: 'Não deu certo. Tente de novo' })
    expect(detalhes.length).toBe(2)
    falha = false
    expect((await barra.executa(base)).estado).toBe('feito')
  })
  test('executaAprovado recusa comando que pede ok', async () => {
    const { chamadas } = monta()
    const assumir = COMANDOS_BARRA.find((c) => c.nome === 'assumir')
    if (!assumir) throw new Error('sem assumir')
    const g: GanchosBarra = {
      executa: async () => (chamadas.executa++, { estado: 'feito' }),
      criaCartao: async () => 'c',
      enviaASeiva: async () => ({ estado: 'pedido' }),
      registra: () => {},
    }
    expect((await executaAprovado(g, assumir, '', base)).estado).toBe('recusado')
    expect(chamadas.executa).toBe(0)
  })
  test('argumento mantém maiúsculas e segredo é filtrado no rastro', async () => {
    const l = leTexto('/ir Maquina-ABC', comandosDisponiveis('conversa', ['ver']))
    expect(l.tipo === 'comando' && l.argumento).toBe('Maquina-ABC')
    const { barra, chamadas } = monta()
    await barra.executa({ ...base, chave: 'k9', texto: 'use sk-abcdefghijklmnop123' })
    expect(chamadas.rastro[0]).toContain('[segredo]')
    expect(chamadas.rastro[0]).not.toContain('sk-abc')
  })
})

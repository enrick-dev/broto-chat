import { afterEach, describe, expect, test } from 'bun:test'
import { api, ErroApi, erroDaDecisao, FALHA_DECISAO } from './api'

const fetchOriginal = globalThis.fetch
afterEach(() => {
  globalThis.fetch = fetchOriginal
})

/** troca o fetch por um falso que guarda o corpo enviado (sem rede) */
function fetchFalso(status = 200, resposta: unknown = { id: 'ap1' }) {
  const corpos: unknown[] = []
  globalThis.fetch = (async (_url: string, init?: RequestInit) => {
    corpos.push(init?.body ? JSON.parse(String(init.body)) : undefined)
    return new Response(JSON.stringify(resposta), { status, headers: { 'content-type': 'application/json' } })
  }) as typeof fetch
  return corpos
}

describe('api.decide (#560)', () => {
  test('manda a versão do pedido que a pessoa viu', async () => {
    const corpos = fetchFalso()
    await api.decide('ws1', 'ap1', 'aprovada', false, { metodo: 'toque' }, 'abcdef0123456789')
    expect(corpos[0]).toEqual({
      decisao: 'aprovada',
      sempre: false,
      metodo: 'toque',
      versao: 'abcdef0123456789',
    })
  })

  test('sem versão, o corpo fica como antes', async () => {
    const corpos = fetchFalso()
    await api.decide('ws1', 'ap1', 'recusada')
    expect(corpos[0]).toEqual({ decisao: 'recusada', sempre: false })
  })

  test('pedido que mudou vira ErroApi 409 com o texto do servidor', async () => {
    fetchFalso(409, { erro: 'Esse pedido mudou. Abra de novo para decidir.' })
    const e = await api.decide('ws1', 'ap1', 'aprovada', false, undefined, '0000000000000000').catch((x) => x)
    expect(e).toBeInstanceOf(ErroApi)
    expect(e.status).toBe(409)
    expect(e.message).toBe('Esse pedido mudou. Abra de novo para decidir.')
  })
})

describe('api.guardaSegredo (#560)', () => {
  test('manda a versão do pedido junto com o valor', async () => {
    const corpos = fetchFalso()
    await api.guardaSegredo('ws1', 'ap1', 'segredo', 'ana', 'abcdef0123456789')
    expect(corpos[0]).toEqual({
      decisao: 'aprovada',
      valor: 'segredo',
      usuario: 'ana',
      versao: 'abcdef0123456789',
    })
  })

  test('sem versão, o corpo fica como antes', async () => {
    const corpos = fetchFalso()
    await api.guardaSegredo('ws1', 'ap1', 'segredo')
    expect(corpos[0]).toEqual({ decisao: 'aprovada', valor: 'segredo' })
  })
})

describe('erro ao decidir uma aprovação (#557)', () => {
  test('409: recarrega o cartão e mostra o texto do servidor', () => {
    let recarregou = 0
    const msg = erroDaDecisao(new ErroApi(409, 'Esse pedido mudou.'), () => recarregou++)
    expect(msg).toBe('Esse pedido mudou.')
    expect(recarregou).toBe(1)
  })

  test('outro erro: não recarrega e usa o texto padrão', () => {
    let recarregou = 0
    expect(erroDaDecisao(new ErroApi(500, 'x'), () => recarregou++)).toBe(FALHA_DECISAO)
    expect(erroDaDecisao(new Error('rede'), () => recarregou++, 'rede')).toBe('rede')
    expect(recarregou).toBe(0)
  })

  test('as telas de aprovação usam o mesmo tratamento', async () => {
    const { readFileSync } = await import('node:fs')
    for (const f of ['ui/Chat.tsx', 'ui/pecas.tsx', 'telas/Caixa.tsx']) {
      const src = readFileSync(new URL(f, import.meta.url), 'utf8')
      expect(src).toContain('erroDaDecisao(')
      expect(src).not.toContain('e.status === 409')
    }
  })
})

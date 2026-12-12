import { afterEach, describe, expect, test } from 'bun:test'
import { api, ErroApi } from './api'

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

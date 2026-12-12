import { describe, expect, test } from 'bun:test'
import {
  buscaSegura,
  conferirDestino,
  enderecoPrivado,
  fetchFixado,
  pedidoFixado,
  type Resolver,
} from './destinoSeguro'
import { type Contexto, FERRAMENTAS } from './ferramentas'

const dns =
  (mapa: Record<string, string[]>): Resolver =>
  async (host) => {
    const r = mapa[host]
    if (!r) throw new Error('nxdomain')
    return r
  }

describe('enderecoPrivado', () => {
  test.each([
    '127.0.0.1',
    '127.255.1.2',
    '10.0.0.1',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.1.1',
    '169.254.169.254',
    '100.64.0.1',
    '100.127.255.254',
    '0.0.0.0',
    '224.0.0.1',
    '255.255.255.255',
    '::1',
    '::',
    'fe80::1',
    'fc00::1',
    'fd12:3456::1',
    '::ffff:127.0.0.1',
    '::ffff:7f00:1',
    '::ffff:169.254.169.254',
    '::ffff:a9fe:a9fe',
    '64:ff9b::a00:1',
    '2002:7f00:1::',
    '[::1]',
    'não é ip',
  ])('bloqueia %s', (ip) => {
    expect(enderecoPrivado(ip)).toBe(true)
  })

  test.each([
    '8.8.8.8',
    '1.1.1.1',
    '172.32.0.1',
    '100.128.0.1',
    '169.255.0.1',
    '2606:4700:4700::1111',
    '::ffff:8.8.8.8',
  ])('libera %s', (ip) => {
    expect(enderecoPrivado(ip)).toBe(false)
  })
})

describe('conferirDestino', () => {
  const resolver = dns({
    'exemplo.com': ['93.184.216.34'],
    'rebind.exemplo.com': ['93.184.216.34', '127.0.0.1'],
    'interno.exemplo.com': ['10.1.2.3'],
    localhost: ['127.0.0.1', '::1'],
  })

  test('libera host público', async () => {
    expect(await conferirDestino('https://exemplo.com/a', resolver)).toEqual({
      ok: true,
      enderecos: ['93.184.216.34'],
    })
  })

  test('bloqueia DNS que resolve para loopback, mesmo misturado com público', async () => {
    expect((await conferirDestino('http://rebind.exemplo.com', resolver)).ok).toBe(false)
    expect((await conferirDestino('http://localhost:3000', resolver)).ok).toBe(false)
    expect((await conferirDestino('http://interno.exemplo.com', resolver)).ok).toBe(false)
  })

  test('bloqueia IP literal, inclusive nas formas que a URL normaliza', async () => {
    for (const url of [
      'http://169.254.169.254/latest/meta-data',
      'http://2130706433/',
      'http://0x7f.0.0.1/',
      'http://127.1/',
      'http://[::1]:8080/',
      'http://[::ffff:127.0.0.1]/',
    ]) {
      expect((await conferirDestino(url, resolver)).ok).toBe(false)
    }
  })

  test('recusa protocolo que não é http', async () => {
    expect((await conferirDestino('file:///etc/passwd', resolver)).ok).toBe(false)
    expect((await conferirDestino('gopher://exemplo.com', resolver)).ok).toBe(false)
  })

  test('DNS que falha ou volta vazio é bloqueado', async () => {
    expect((await conferirDestino('http://nao-existe.exemplo.com', resolver)).ok).toBe(false)
    expect((await conferirDestino('http://x.com', async () => [])).ok).toBe(false)
  })

  test('exceção explícita do workspace libera host e porta', async () => {
    expect((await conferirDestino('http://localhost:11434/api', resolver, ['localhost:11434'])).ok).toBe(true)
    expect((await conferirDestino('http://localhost:3000/', resolver, ['localhost:11434'])).ok).toBe(false)
  })

  test('redirecionamento: cada salto é conferido de novo', async () => {
    const saltos = ['https://exemplo.com/r', 'http://169.254.169.254/']
    const resultados = await Promise.all(saltos.map((s) => conferirDestino(s, resolver)))
    expect(resultados.map((r) => r.ok)).toEqual([true, false])
  })
})

describe('buscaSegura', () => {
  const dns: Record<string, string[]> = {
    'publico.exemplo': ['93.184.216.34'],
    'outro.exemplo': ['93.184.216.35'],
    'rebind.exemplo': ['127.0.0.1'],
  }
  const resolver: Resolver = async (h) => dns[h] ?? []
  const roteiro = (respostas: Record<string, () => Response>) => {
    const pedidos: Array<{ url: string; init: RequestInit }> = []
    const f = async (url: string, init: RequestInit) => {
      pedidos.push({ url, init })
      const r = respostas[url]
      if (!r) throw new Error(`sem resposta para ${url}`)
      return r()
    }
    return { f, pedidos }
  }
  const vai =
    (para: string, status = 302) =>
    () =>
      new Response(null, { status, headers: { location: para } })

  test('segue redirecionamento público e devolve a resposta final', async () => {
    const { f, pedidos } = roteiro({
      'http://publico.exemplo/a': vai('/b'),
      'http://publico.exemplo/b': () => new Response('ok'),
    })
    const r = await buscaSegura('http://publico.exemplo/a', {}, { resolver, fetch: f })
    expect(await r.text()).toBe('ok')
    expect(pedidos.map((p) => p.url)).toEqual(['http://publico.exemplo/a', 'http://publico.exemplo/b'])
    expect(pedidos.every((p) => p.init.redirect === 'manual')).toBe(true)
  })

  test('redirecionamento para metadados da nuvem é recusado antes do pedido', async () => {
    const { f, pedidos } = roteiro({
      'http://publico.exemplo/a': vai('http://169.254.169.254/latest/meta-data/'),
    })
    await expect(buscaSegura('http://publico.exemplo/a', {}, { resolver, fetch: f })).rejects.toThrow(
      'rede interna',
    )
    expect(pedidos).toHaveLength(1)
  })

  test('nome que resolve para loopback é recusado sem pedido nenhum', async () => {
    const { f, pedidos } = roteiro({})
    await expect(buscaSegura('http://rebind.exemplo/', {}, { resolver, fetch: f })).rejects.toThrow(
      'rede interna',
    )
    expect(pedidos).toHaveLength(0)
  })

  test('redirecionamento para nome que resolve para loopback também é recusado', async () => {
    const { f } = roteiro({ 'http://publico.exemplo/a': vai('http://rebind.exemplo:8080/api') })
    await expect(buscaSegura('http://publico.exemplo/a', {}, { resolver, fetch: f })).rejects.toThrow(
      'rede interna',
    )
  })

  test('exceção explícita libera o host interno', async () => {
    const { f } = roteiro({ 'http://localhost:11434/api/tags': () => new Response('modelos') })
    const r = await buscaSegura(
      'http://localhost:11434/api/tags',
      {},
      { resolver, fetch: f, excecoes: ['localhost:11434'] },
    )
    expect(await r.text()).toBe('modelos')
  })

  test('para depois de 5 saltos', async () => {
    const { f } = roteiro({ 'http://publico.exemplo/laco': vai('/laco') })
    await expect(buscaSegura('http://publico.exemplo/laco', {}, { resolver, fetch: f })).rejects.toThrow(
      'Redirecionamentos demais',
    )
  })

  test('303 vira GET sem corpo; credencial não segue para outra origem', async () => {
    const { f, pedidos } = roteiro({
      'http://publico.exemplo/a': vai('http://outro.exemplo/b', 303),
      'http://outro.exemplo/b': () => new Response('ok'),
    })
    await buscaSegura(
      'http://publico.exemplo/a',
      {
        method: 'POST',
        body: '{}',
        headers: { authorization: 'Bearer x', 'content-type': 'application/json' },
      },
      { resolver, fetch: f },
    )
    const segundo = pedidos[1]?.init
    expect(segundo?.method).toBe('GET')
    expect(segundo?.body).toBeUndefined()
    const h = new Headers(segundo?.headers)
    expect(h.get('authorization')).toBeNull()
    expect(h.get('content-type')).toBe('application/json')
  })

  test('confere de quem chama roda em cada salto', async () => {
    const vistos: string[] = []
    const { f } = roteiro({
      'http://publico.exemplo/a': vai('http://outro.exemplo/b'),
      'http://outro.exemplo/b': () => new Response('ok'),
    })
    await expect(
      buscaSegura(
        'http://publico.exemplo/a',
        {},
        {
          resolver,
          fetch: f,
          confere: (u) => {
            vistos.push(u)
            if (u.includes('outro.exemplo')) throw new Error('site fora da lista')
          },
        },
      ),
    ).rejects.toThrow('site fora da lista')
    expect(vistos).toEqual(['http://publico.exemplo/a', 'http://outro.exemplo/b'])
  })
})

describe('IP fixado contra DNS rebinding', () => {
  test('http: a URL leva o IP conferido e o Host leva o nome', () => {
    const p = pedidoFixado('http://publico.exemplo:8080/a?b=1', { headers: { 'x-a': '1' } }, '93.184.216.34')
    expect(p.url).toBe('http://93.184.216.34:8080/a?b=1')
    const h = new Headers(p.init.headers)
    expect(h.get('host')).toBe('publico.exemplo:8080')
    expect(h.get('x-a')).toBe('1')
    expect((p.init as { tls?: unknown }).tls).toBeUndefined()
  })

  test('https: certificado conferido contra o nome; IPv6 entre colchetes', () => {
    const p = pedidoFixado('https://publico.exemplo/x', {}, '2606:2800:220:1::1')
    expect(p.url).toBe('https://[2606:2800:220:1::1]/x')
    expect((p.init as { tls?: { servername: string } }).tls?.servername).toBe('publico.exemplo')
    expect(new Headers(p.init.headers).get('host')).toBe('publico.exemplo')
  })

  test('sem IP (exceção) ou com IP na URL o pedido segue como veio', () => {
    const init = { method: 'POST' }
    expect(pedidoFixado('http://localhost:11434/', init)).toEqual({ url: 'http://localhost:11434/', init })
    expect(pedidoFixado('http://93.184.216.34/', init, '93.184.216.34')).toEqual({
      url: 'http://93.184.216.34/',
      init,
    })
  })

  test('buscaSegura entrega ao fetch os IPs da conferência de cada salto', async () => {
    const vistos: string[][] = []
    const mapa: Record<string, string[]> = {
      'publico.exemplo': ['93.184.216.34'],
      'outro.exemplo': ['93.184.216.35', '2606:2800:220:1::35'],
    }
    await buscaSegura(
      'http://publico.exemplo/a',
      {},
      {
        resolver: async (h) => mapa[h] ?? [],
        fetch: async (u, _i, ips) => {
          vistos.push(ips)
          return u.includes('publico')
            ? new Response(null, { status: 302, headers: { location: 'http://outro.exemplo/b' } })
            : new Response('ok')
        },
      },
    )
    expect(vistos).toEqual([['93.184.216.34'], ['93.184.216.35', '2606:2800:220:1::35']])
  })

  test('fetchFixado conecta no IP dado sem resolver o nome de novo', async () => {
    const servidor = Bun.serve({
      port: 0,
      hostname: '127.0.0.1',
      fetch: (q) => new Response(`host=${q.headers.get('host')}`),
    })
    try {
      // .invalid nunca resolve: se o fetch consultasse o DNS, falharia
      const r = await fetchFixado(`http://nome.invalid:${servidor.port}/x`, {}, ['127.0.0.1'])
      expect(await r.text()).toBe(`host=nome.invalid:${servidor.port}`)
    } finally {
      servidor.stop(true)
    }
  })
})

describe('ferramentas de rede', () => {
  const ferramenta = (nome: string) => {
    const f = FERRAMENTAS.find((x) => x.nome === nome)
    if (!f) throw new Error(nome)
    return f
  }
  const ctx = (sitesLiberados: string[] | null, pedidos: string[]) =>
    ({
      agente: { sitesLiberados },
      rede: {
        resolver: async () => ['127.0.0.1'],
        fetch: async (u: string) => {
          pedidos.push(u)
          return new Response('<p>dentro</p>', { headers: { 'content-type': 'text/html' } })
        },
      },
    }) as unknown as Contexto

  test('abrir_pagina e chamar_api não alcançam a rede interna com a lista vazia', async () => {
    const pedidos: string[] = []
    await expect(
      ferramenta('abrir_pagina').executa(ctx(null, pedidos), { url: 'http://127.0.0.1:4310/api/conta' }),
    ).rejects.toThrow('rede interna')
    await expect(
      ferramenta('chamar_api').executa(ctx(null, pedidos), {
        url: 'http://169.254.169.254/latest/api/token',
        metodo: 'PUT',
      }),
    ).rejects.toThrow('rede interna')
    expect(pedidos).toHaveLength(0)
  })

  test('host interno escrito na lista de sites do agente vale como exceção', async () => {
    const pedidos: string[] = []
    const r = await ferramenta('abrir_pagina').executa(ctx(['http://localhost:11434'], pedidos), {
      url: 'http://localhost:11434/api/tags',
    })
    expect(String(r)).toContain('dentro')
    expect(pedidos).toEqual(['http://localhost:11434/api/tags'])
  })
})

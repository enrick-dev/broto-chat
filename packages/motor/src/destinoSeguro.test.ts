import { describe, expect, test } from 'bun:test'
import { conferirDestino, enderecoPrivado, type Resolver } from './destinoSeguro'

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

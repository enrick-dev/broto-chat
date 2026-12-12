import { isIP } from 'node:net'

// Proteção contra SSRF (#527): o agente não alcança a rede interna da máquina
// (a própria API, o Ollama, os metadados da nuvem) sem exceção explícita.

const faixasV4: Array<[number, number]> = [
  [0x00000000, 8], // 0.0.0.0/8
  [0x0a000000, 8], // 10/8
  [0x64400000, 10], // 100.64/10 (CGNAT)
  [0x7f000000, 8], // 127/8
  [0xa9fe0000, 16], // 169.254/16 (inclui metadados da nuvem)
  [0xac100000, 12], // 172.16/12
  [0xc0000000, 24], // 192.0.0/24
  [0xc0a80000, 16], // 192.168/16
  [0xc6120000, 15], // 198.18/15
  [0xe0000000, 4], // 224/4 multicast
  [0xf0000000, 4], // 240/4 reservado e broadcast
]

function v4ParaNumero(ip: string): number {
  return ip.split('.').reduce((n, p) => n * 256 + Number(p), 0)
}

function v4Privado(ip: string): boolean {
  const n = v4ParaNumero(ip)
  return faixasV4.some(([base, bits]) => {
    const mascara = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0
    return (n & mascara) >>> 0 === base
  })
}

function expandirV6(ip: string): number[] | null {
  let texto =
    ip
      .toLowerCase()
      .replace(/^\[|\]$/g, '')
      .split('%')[0] ?? ''
  const v4 = texto.match(/(\d+\.\d+\.\d+\.\d+)$/)
  if (v4?.[1]) {
    const n = v4ParaNumero(v4[1])
    texto = `${texto.slice(0, -v4[1].length)}${(n >>> 16).toString(16)}:${(n & 0xffff).toString(16)}`
  }
  const [cabeca = '', cauda] = texto.split('::')
  const a = cabeca ? cabeca.split(':') : []
  const b = cauda ? cauda.split(':') : []
  const faltam = 8 - a.length - b.length
  if (cauda === undefined && faltam !== 0) return null
  const partes = [...a, ...Array(Math.max(faltam, 0)).fill('0'), ...b]
  if (partes.length !== 8) return null
  return partes.map((p) => Number.parseInt(p || '0', 16))
}

function v6Privado(ip: string): boolean {
  const g = expandirV6(ip)
  if (!g) return true
  const [g0 = 0, g1 = 0, g2 = 0, g3 = 0, g4 = 0, g5 = 0, g6 = 0, g7 = 0] = g
  const zeros5 = g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0
  if (zeros5 && g5 === 0 && g6 === 0 && (g7 === 0 || g7 === 1)) return true // :: e ::1
  const comoV4 = () => `${g6 >> 8}.${g6 & 255}.${g7 >> 8}.${g7 & 255}`
  if (zeros5 && g5 === 0xffff) return v4Privado(comoV4()) // ::ffff:a.b.c.d
  if (zeros5 && g5 === 0) return v4Privado(comoV4()) // ::a.b.c.d (antigo)
  if (g0 === 0x64 && g1 === 0xff9b) return v4Privado(comoV4()) // NAT64
  if ((g0 & 0xffc0) === 0xfe80) return true // fe80::/10
  if ((g0 & 0xfe00) === 0xfc00) return true // fc00::/7
  if ((g0 & 0xff00) === 0xff00) return true // multicast
  if (g0 === 0x2002) return v4Privado(`${g1 >> 8}.${g1 & 255}.${g2 >> 8}.${g2 & 255}`) // 6to4
  return false
}

/** Verdadeiro quando o IP aponta para rede interna, loopback, link-local ou reservado. Texto que não é IP conta como privado. */
export function enderecoPrivado(ip: string): boolean {
  const limpo = ip.replace(/^\[|\]$/g, '')
  const tipo = isIP(limpo.split('%')[0] ?? '')
  if (tipo === 4) return v4Privado(limpo)
  if (tipo === 6) return v6Privado(limpo)
  return true
}

export type Resolver = (host: string) => Promise<string[]>

export type Destino = { ok: true; enderecos: string[] } | { ok: false; motivo: string }

/**
 * Confere uma URL depois da resolução DNS: todos os endereços precisam ser
 * públicos, a menos que o host esteja na lista de exceções do workspace.
 * Quem segue redirecionamento chama de novo a cada salto.
 */
export async function conferirDestino(
  url: string,
  resolver: Resolver,
  excecoes: readonly string[] = [],
): Promise<Destino> {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return { ok: false, motivo: 'Endereço inválido.' }
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    return { ok: false, motivo: 'Só http e https.' }
  }
  const host = u.hostname.replace(/^\[|\]$/g, '').toLowerCase()
  const comPorta = u.port ? `${host}:${u.port}` : host
  if (excecoes.some((e) => e.toLowerCase() === host || e.toLowerCase() === comPorta)) {
    return { ok: true, enderecos: [] }
  }
  let enderecos: string[]
  if (isIP(host)) {
    enderecos = [host]
  } else {
    try {
      enderecos = await resolver(host)
    } catch {
      return { ok: false, motivo: 'Não consegui resolver o endereço.' }
    }
  }
  if (enderecos.length === 0) return { ok: false, motivo: 'Não consegui resolver o endereço.' }
  if (enderecos.some(enderecoPrivado)) {
    return { ok: false, motivo: `${host} aponta para a rede interna. Peça uma exceção no workspace.` }
  }
  return { ok: true, enderecos }
}

/** Resolve pelo DNS do sistema, todos os endereços (v4 e v6). */
export const resolverDoSistema: Resolver = async (host) => {
  const { lookup } = await import('node:dns/promises')
  return (await lookup(host, { all: true, verbatim: true })).map((r) => r.address)
}

/**
 * Pedido que vai direto ao IP já conferido (contra DNS rebinding, #527): a URL leva o IP,
 * o Host leva o nome e, em https, o certificado é conferido contra o nome (tls.servername,
 * Bun 1.4.1 em diante). Sem IP (exceção do workspace), o pedido segue como veio.
 */
export function pedidoFixado(
  url: string,
  init: RequestInit,
  ip?: string,
): { url: string; init: RequestInit } {
  if (!ip) return { url, init }
  const u = new URL(url)
  const nome = u.hostname.replace(/^\[|\]$/g, '')
  if (isIP(nome)) return { url, init }
  const host = u.host
  u.hostname = isIP(ip) === 6 ? `[${ip}]` : ip
  const headers = new Headers(init.headers)
  headers.set('host', host)
  const fixado: RequestInit & { tls?: { servername: string } } = { ...init, headers }
  if (u.protocol === 'https:') fixado.tls = { servername: nome }
  return { url: u.toString(), init: fixado }
}

const ERROS_DE_CONEXAO = new Set([
  'ConnectionRefused',
  'ECONNREFUSED',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'ConnectionTimeout',
  'ETIMEDOUT',
])

/** IPv4 primeiro: máquina sem rota IPv6 não fica sem resposta. */
function emOrdem(enderecos: string[]): string[] {
  return [...enderecos.filter((e) => isIP(e) === 4), ...enderecos.filter((e) => isIP(e) !== 4)]
}

/**
 * fetch padrão de buscaSegura: tenta cada IP conferido, na ordem, e só passa ao próximo
 * quando a conexão nem abriu (nada foi enviado). Nunca resolve o nome de novo.
 */
export async function fetchFixado(url: string, init: RequestInit, enderecos: string[]): Promise<Response> {
  const ips = emOrdem(enderecos)
  if (ips.length === 0) return fetch(url, init)
  let ultimo: unknown
  for (const ip of ips) {
    const p = pedidoFixado(url, init, ip)
    try {
      return await fetch(p.url, p.init)
    } catch (e) {
      const codigo = (e as { code?: string }).code ?? ''
      if (!ERROS_DE_CONEXAO.has(codigo)) throw e
      ultimo = e
    }
  }
  throw ultimo
}

export interface OpcoesRede {
  resolver?: Resolver
  /** hosts (ou host:porta) da rede interna liberados de forma explícita */
  excecoes?: readonly string[]
  /** troca o fetch (testes); recebe os IPs conferidos, que o padrão usa para não resolver de novo */
  fetch?: (url: string, init: RequestInit, enderecos: string[]) => Promise<Response>
  /** confere cada salto além do destino (lista de sites do agente) */
  confere?: (url: string) => void
  maxSaltos?: number
}

const REDIRECIONA = new Set([301, 302, 303, 307, 308])

/**
 * fetch que confere o destino antes de cada salto (#527): segue o redirecionamento à mão e
 * recusa quem aponta para a rede interna. 301/302/303 viram GET sem corpo, como no navegador.
 * O pedido vai ao IP conferido (fetchFixado), então um rebinding entre a conferência e a
 * conexão não muda o destino.
 */
export async function buscaSegura(
  url: string,
  init: RequestInit = {},
  o: OpcoesRede = {},
): Promise<Response> {
  const busca = o.fetch ?? fetchFixado
  const resolver = o.resolver ?? resolverDoSistema
  let atual = url
  let pedido: RequestInit = { ...init, redirect: 'manual' }
  for (let salto = 0; ; salto++) {
    o.confere?.(atual)
    const d = await conferirDestino(atual, resolver, o.excecoes)
    if (!d.ok) throw new Error(d.motivo)
    const r = await busca(atual, pedido, d.enderecos)
    const destino = r.headers.get('location')
    if (!REDIRECIONA.has(r.status) || !destino) return r
    if (salto >= (o.maxSaltos ?? 5)) throw new Error('Redirecionamentos demais.')
    await r.body?.cancel().catch(() => {})
    const antes = new URL(atual)
    atual = new URL(destino, atual).toString()
    // credencial não segue para outra origem
    if (new URL(atual).origin !== antes.origin && pedido.headers) {
      const h = new Headers(pedido.headers)
      for (const n of ['authorization', 'cookie', 'proxy-authorization']) h.delete(n)
      pedido = { ...pedido, headers: h }
    }
    const metodo = (pedido.method ?? 'GET').toUpperCase()
    if (
      r.status === 303 ||
      ((r.status === 301 || r.status === 302) && metodo !== 'GET' && metodo !== 'HEAD')
    ) {
      const { body: _corpo, ...resto } = pedido
      pedido = { ...resto, method: 'GET' }
    }
  }
}

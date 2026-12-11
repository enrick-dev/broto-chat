/**
 * Confere o endereço de uma conta de IA local (SSRF). Por padrão só vale loopback. Rede privada só
 * com a opção do admin. Link-local (169.254/16, fe80::/10, metadados de nuvem) nunca vale.
 * Nomes de host (fora localhost) não são aceitos: sem resolver DNS não dá para saber para onde vão.
 */
export type RegraEndereco = { redePrivada: boolean }

const ipv4 = (h: string) => {
  const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
  if (!m) return null
  const p = m.slice(1).map(Number)
  return p.every((n) => n <= 255) ? p : null
}

const classe4 = (p: number[]): 'loopback' | 'privado' | 'linklocal' | 'outro' => {
  const [a = 0, b = 0] = p
  if (a === 127) return 'loopback'
  if (a === 169 && b === 254) return 'linklocal'
  if (a === 0) return 'linklocal'
  if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) return 'privado'
  return 'outro'
}

const classe = (hostBruto: string): 'loopback' | 'privado' | 'linklocal' | 'outro' => {
  const h = hostBruto.toLowerCase().replace(/^\[|\]$/g, '')
  if (h === 'localhost' || h.endsWith('.localhost')) return 'loopback'
  const v4 = ipv4(h)
  if (v4) return classe4(v4)
  if (!h.includes(':')) return 'outro'
  if (h === '::1') return 'loopback'
  if (h === '::') return 'linklocal'
  // IPv4 mapeado (::ffff:a.b.c.d ou ::ffff:aabb:ccdd, forma que o URL normaliza)
  const mapa = h.match(/^::ffff:(.+)$/)
  if (mapa?.[1]) {
    const resto = mapa[1]
    const d = ipv4(resto)
    if (d) return classe4(d)
    const hx = resto.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/)
    if (hx?.[1] && hx[2]) {
      const x = Number.parseInt(hx[1], 16)
      const y = Number.parseInt(hx[2], 16)
      return classe4([x >> 8, x & 255, y >> 8, y & 255])
    }
    return 'linklocal'
  }
  if (/^fe[89ab]/.test(h)) return 'linklocal'
  if (/^f[cd]/.test(h)) return 'privado'
  return 'outro'
}

/** http/https, sem usuário e senha, e host dentro da regra. Devolve o motivo da recusa, ou null. */
export function recusaEnderecoLocal(v: string, regra: RegraEndereco): string | null {
  let u: URL
  try {
    u = new URL(v)
  } catch {
    return 'O endereço precisa começar com http:// ou https:// e não ter usuário e senha.'
  }
  if ((u.protocol !== 'http:' && u.protocol !== 'https:') || u.username || u.password)
    return 'O endereço precisa começar com http:// ou https:// e não ter usuário e senha.'
  const c = classe(u.hostname)
  if (c === 'loopback') return null
  if (c === 'privado' && regra.redePrivada) return null
  if (c === 'privado')
    return 'O modelo local precisa estar nesta máquina (127.0.0.1). Rede privada só com a opção do administrador.'
  return 'O endereço do modelo local precisa ser desta máquina (127.0.0.1 ou localhost).'
}

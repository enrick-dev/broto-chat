/**
 * O token pessoal (brt_…) vai no cabeçalho ou no fim do endereço. Em HTTP ele trafega em claro,
 * então só é seguro em HTTPS, na própria máquina ou dentro da tailnet (WireGuard cifra o caminho).
 */
export const urlInsegura = (url: string): boolean => {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return true
  }
  if (u.protocol === 'https:') return false
  if (u.protocol !== 'http:') return true
  const h = u.hostname.replace(/^\[|\]$/g, '').toLowerCase()
  if (h === 'localhost' || h.endsWith('.localhost') || h === '::1' || h === '0.0.0.0') return false
  if (/^127\./.test(h)) return false
  if (h.endsWith('.ts.net')) return false
  // CGNAT 100.64.0.0/10, onde a tailscale entrega os endereços da tailnet
  const m = h.match(/^100\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/)
  if (m && Number(m[1]) >= 64 && Number(m[1]) <= 127) return false
  return true
}

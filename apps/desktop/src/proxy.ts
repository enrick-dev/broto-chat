/**
 * Com o Tailscale (serve ou funnel) o proxy fala com o servidor a partir de 127.0.0.1. Sem
 * TRUST_PROXY todo pedido de fora parece vir do mesmo IP, e o limite de tentativas travaria o
 * login de todo mundo. Nos outros alcances ninguém põe um proxy na frente: não confiar.
 */
export function confiaNoProxy(tipo: string): boolean {
  return tipo === 'tailscale' || tipo === 'funnel'
}

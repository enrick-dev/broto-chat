/**
 * Com o Tailscale (serve ou funnel) o proxy fala com o servidor a partir de 127.0.0.1. Sem
 * TRUST_PROXY todo pedido de fora parece vir do mesmo IP, e o limite de tentativas travaria o
 * login de todo mundo. Nos outros alcances ninguém põe um proxy na frente: não confiar.
 */
export function confiaNoProxy(tipo: string): boolean {
  return tipo === 'tailscale' || tipo === 'funnel'
}

/**
 * "Entrar neste computador" (ADR 0035) só vale quando o servidor é alcançado só daqui: escuta em
 * loopback e sem proxy na frente. Em qualquer outro alcance fica desligado.
 */
export function entradaLocalLigada(tipo: string): boolean {
  return tipo === 'local'
}

import { realpathSync } from 'node:fs'
import { resolve } from 'node:path'

// resolve ../, barras repetidas e links simbólicos antes de comparar
function normaliza(caminho: string): string {
  const absoluto = resolve(caminho)
  try {
    return realpathSync(absoluto)
  } catch {
    return absoluto
  }
}

/**
 * Devolve a pasta do app que bate exatamente com o caminho pedido, ou null.
 * Só aceita uma das pastas da lista, nunca um caminho dentro ou ao lado dela:
 * o pedido vem da página, e uma página comprometida não pode abrir outro arquivo ou app.
 */
export function pastaPermitida(caminho: unknown, permitidas: string[]): string | null {
  if (typeof caminho !== 'string' || !caminho || caminho.includes('\0')) return null
  const pedido = normaliza(caminho)
  for (const pasta of permitidas) if (normaliza(pasta) === pedido) return pasta
  return null
}

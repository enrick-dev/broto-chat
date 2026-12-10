import { createHash } from 'node:crypto'

/**
 * Confere o zip baixado contra o SHA256SUMS da release. Sem SHA256SUMS, sem a linha do
 * arquivo ou com a soma diferente, a atualização é recusada: nada é instalado sem conferir.
 */
export function confereSoma(bytes: Uint8Array, somas: string | null, nome: string) {
  if (!somas) throw new Error('a versão não traz o SHA256SUMS; atualização recusada')
  const esperado = somas
    .split('\n')
    .map((x) => x.trim().split(/\s+/))
    .find((p) => (p[1] ?? '').replace(/^\*/, '') === nome)?.[0]
    ?.toLowerCase()
  const recebido = createHash('sha256').update(bytes).digest('hex')
  if (!esperado || esperado !== recebido) throw new Error('o arquivo baixado não confere (SHA-256)')
}

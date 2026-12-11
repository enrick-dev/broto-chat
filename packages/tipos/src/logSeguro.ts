/**
 * Log sem segredo: tudo que vai para console.error passa por aqui. Troca por [oculto] o que
 * parece chave, token, senha ou endereço com usuário e senha (ADR 0011).
 * Função pura, sem Bun nem Node.
 */

const OCULTO = '[oculto]'

const PADROES: [RegExp, string][] = [
  // endereço com usuário:senha@ (postgres://, smtp://, https://)
  [/([a-z][a-z0-9+.-]*:\/\/)[^\s/@:]+:[^\s/@]+@/gi, `$1${OCULTO}@`],
  // cabeçalho Authorization com esquema
  [/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, `$1 ${OCULTO}`],
  // chave=valor ou "chave": "valor" com nome sensível
  [
    /((?:api[_-]?key|token|secret|segredo|senha|password|passwd|authorization|cookie)["']?\s*[:=]\s*["']?)[^\s"',;}]+/gi,
    `$1${OCULTO}`,
  ],
  // token pessoal do broto.chat (brt_...), onde quer que apareça
  [/brt_[A-Za-z0-9_-]+/g, OCULTO],
  // token de máquina (bm_...)
  [/\bbm_[A-Za-z0-9_-]+/g, OCULTO],
  // chaves de provedores (prefixo conhecido seguido de texto longo)
  [/\b(?:sk|pk|ghp|gho|ghs|xox[abprs]|AKIA)[-_]?[A-Za-z0-9_-]{16,}\b/g, OCULTO],
]

export function redige(texto: string): string {
  let saida = texto
  for (const [padrao, troca] of PADROES) saida = saida.replace(padrao, troca)
  return saida
}

/** Texto seguro de um erro qualquer: mensagem e pilha, já sem segredo. */
export function descreveErro(erro: unknown): string {
  if (erro instanceof Error) return redige(erro.stack ?? `${erro.name}: ${erro.message}`)
  if (typeof erro === 'string') return redige(erro)
  try {
    return redige(JSON.stringify(erro) ?? String(erro))
  } catch {
    return redige(String(erro))
  }
}

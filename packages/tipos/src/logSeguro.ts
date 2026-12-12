/**
 * Log sem segredo: tudo que vai para console.error passa por aqui. Troca por [oculto] o que
 * parece chave, token, senha ou endereço com usuário e senha (ADR 0011).
 * Função pura, sem Bun nem Node.
 */

const OCULTO = '[oculto]'

const PADROES: [RegExp, string][] = [
  // endereço com usuário:senha@ (postgres://, smtp://, https://)
  // (o esquema só começa no início de uma palavra: sem isso, texto longo sem "://" leva tempo quadrático)
  [/(?<![a-z0-9+.-])([a-z][a-z0-9+.-]*:\/\/)[^\s/@:]+:[^\s/@]+@/gi, `$1${OCULTO}@`],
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

/**
 * Endereço para a auditoria: sem usuário e senha, e com o valor de cada parâmetro trocado por
 * [oculto] (o nome fica). Endereço que não é URL passa por redige.
 */
export function urlSemSegredo(url: string): string {
  try {
    const u = new URL(url)
    u.username = ''
    u.password = ''
    // trecho do caminho com cara de token (longo, letras e números) também some
    const caminho = u.pathname
      .split('/')
      .map((t) => (t.length >= 20 && /[a-z]/i.test(t) && /\d/.test(t) ? OCULTO : t))
      .join('/')
    const base = redige(`${u.origin}${caminho}`)
    const nomes = [...u.searchParams.keys()]
    if (!nomes.length) return base
    // os nomes passam por redige um a um; o valor nunca entra
    return `${base}?${nomes.map((n) => `${redige(encodeURIComponent(n))}=${OCULTO}`).join('&')}`
  } catch {
    return redige(url)
  }
}

// Sem regex com quantificadores vizinhos: separa no primeiro "=" e testa o nome à parte, em
// tempo linear (o CodeQL acusou retrocesso quadrático na versão anterior).
const NOME_SIMPLES = /^[A-Za-z0-9_.-]+$/
const PARTE_SENSIVEL = /token|key|secret|segredo|senha|password|passwd|auth|bearer|credential/i
const nomeSensivel = (nome: string) => NOME_SIMPLES.test(nome) && PARTE_SENSIVEL.test(nome)

/**
 * Argumentos de comando para a auditoria: o valor depois de opção sensível (--token x,
 * --access-token=x) e de CHAVE=valor sensível vira [oculto]; o resto passa por redige.
 */
export function argsSemSegredo(args: readonly string[]): string[] {
  const saida: string[] = []
  let proximoOculto = false
  for (const arg of args) {
    if (proximoOculto) {
      saida.push(OCULTO)
      proximoOculto = false
      continue
    }
    const tracos = arg.startsWith('--') ? 2 : arg.startsWith('-') ? 1 : 0
    const resto = arg.slice(tracos)
    const igual = resto.indexOf('=')
    if (tracos && igual < 0 && nomeSensivel(resto)) {
      saida.push(arg)
      proximoOculto = true
      continue
    }
    const nome = igual > 0 ? resto.slice(0, igual) : ''
    if (nome && igual < resto.length - 1 && nomeSensivel(nome)) {
      saida.push(`${arg.slice(0, tracos)}${nome}=${OCULTO}`)
      continue
    }
    saida.push(redige(arg))
  }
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

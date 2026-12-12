// Textos da troca de senha e do desligar o 2FA (#597). Sem store nem window: dá para testar.

/** "3 min", "45 s": quanto falta para tentar de novo depois de um 429. */
export function tempoDeEspera(segundos: number) {
  const s = Math.max(1, Math.ceil(segundos))
  if (s < 60) return `${s} s`
  return `${Math.ceil(s / 60)} min`
}

/** "2:59": o que falta, no botão, enquanto o 429 segura a nova tentativa. */
export function relogio(segundos: number) {
  const s = Math.max(0, Math.ceil(segundos))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** Segundos que o servidor pediu para esperar (Retry-After de um 429); 0 se não pediu. */
export function esperaDoErro(x: unknown) {
  const e = (x ?? {}) as ErroLike
  return e.status === 429 && e.espera && e.espera > 0 ? e.espera : 0
}

interface ErroLike {
  status?: number
  message?: string
  espera?: number
  dados?: Record<string, unknown>
}

/** O que mostrar quando a senha ou o desligar falham. */
export function mensagemDeErro(x: unknown) {
  const e = (x ?? {}) as ErroLike
  if (e.status === 429)
    return e.espera
      ? `Muitas tentativas. Tente de novo em ${tempoDeEspera(e.espera)}.`
      : 'Muitas tentativas. Espere um pouco e tente de novo.'
  return e.message || 'Não deu certo. Tente de novo.'
}

/** O servidor recusou só por causa do código do autenticador (faltando, errado ou repetido). */
export const pedeCodigo = (x: unknown) =>
  Boolean((x as ErroLike | null)?.status === 401 && (x as ErroLike).dados?.precisaCodigo)

const tokens = (n: number) => (n === 1 ? '1 token pessoal' : `${n} tokens pessoais`)

/** Aviso dentro do formulário, antes de trocar. */
export function avisoTokens(n: number) {
  if (n <= 0) return ''
  return n === 1
    ? '1 token pessoal continua valendo depois da troca.'
    : `${n} tokens pessoais continuam valendo depois da troca.`
}

/** Rótulo da opção de apagar junto. */
export const rotuloApagar = (n: number) =>
  n === 1 ? 'Apagar o token também' : `Apagar os ${n} tokens também`

/** Mensagem depois de trocar, com o que a resposta diz sobre os tokens. */
export function senhaTrocada(r: { tokensApagados?: number; tokensMantidos?: number }) {
  const partes = ['Senha trocada.']
  if (r.tokensApagados)
    partes.push(r.tokensApagados === 1 ? '1 token pessoal apagado.' : `${tokens(r.tokensApagados)} apagados.`)
  if (r.tokensMantidos)
    partes.push(
      r.tokensMantidos === 1
        ? '1 token pessoal continua valendo.'
        : `${tokens(r.tokensMantidos)} continuam valendo.`,
    )
  return partes.join(' ')
}

/**
 * Reações do Broto às ações da pessoa no campo de mensagem (#420, briefing da #416).
 * O texto é lido só no navegador para escolher o gesto: nada vai para log nem para o servidor.
 */

const RISO = /(?:^|[^\p{L}])(?:k{3,}|(?:ha|he){2,}|(?:rs){2,}|hehe+)(?![\p{L}])|😂|🤣/iu
const ELOGIO = /obrigad|valeu|[oó]timo trabalho|👏/iu

export const LIMITE_LONGA = 400
export const REPETE_DIGITACAO_MS = 4000
export const PARA_DIGITACAO_MS = 1500

export const temRiso = (texto: string) => RISO.test(texto)
export const temElogio = (texto: string) => ELOGIO.test(texto)

/** Qual gesto o Broto faz quando a pessoa envia `texto` (riso e elogio antes de longa e leitura). */
export function reacaoDoEnvio(texto: string, expressao?: string): string {
  if (temRiso(texto)) return 'ri'
  if (temElogio(texto)) return expressao === 'fier' ? 'orgulhoso' : 'timido'
  if (texto.length > LIMITE_LONGA) return 'ouve-atento'
  return 'le-mensagem'
}

export interface OpcoesDigitacao {
  reage: (reacao: string) => void
  set?: (f: () => void, ms: number) => unknown
  clear?: (h: unknown) => void
}

/**
 * `acompanha-digitacao` na 1ª tecla e a cada 4 s enquanto a pessoa digita; para 1,5 s
 * depois da última tecla. 40 teclas em 5 s dão 2 reações.
 */
export function criarDigitacao(op: OpcoesDigitacao) {
  const set = op.set ?? ((f, ms) => setTimeout(f, ms))
  const clear = op.clear ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>))
  let repete: unknown
  let para: unknown
  let ativa = false
  const encerra = () => {
    ativa = false
    clear(repete)
    clear(para)
  }
  const agenda = () => {
    repete = set(() => {
      if (!ativa) return
      op.reage('acompanha-digitacao')
      agenda()
    }, REPETE_DIGITACAO_MS)
  }
  return {
    tecla() {
      if (!ativa) {
        ativa = true
        op.reage('acompanha-digitacao')
        agenda()
      }
      clear(para)
      para = set(encerra, PARA_DIGITACAO_MS)
    },
    para: encerra,
  }
}

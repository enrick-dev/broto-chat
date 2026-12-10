/**
 * Memória de conversa: o agente recebe um resumo do que veio antes e as mensagens recentes,
 * dentro de um orçamento. O que sai da janela é dobrado no resumo depois que ele responde
 * (fora do caminho da resposta), e o histórico inteiro continua buscável por ferramenta.
 */

export interface LinhaConversa {
  id: string
  em: number
  autor: string
  texto: string
}

/** Mensagens que ficam sempre no turno, mesmo com folga no orçamento. */
export const JANELA_MIN = 6
/** A partir de quantas mensagens fora da janela vale resumir. */
export const DOBRA_A_PARTIR = 20
/** Mensagens recentes que nunca entram no resumo (ficam inteiras no turno). */
export const JANELA = 20

const POR_MENSAGEM = 1500

/** As mensagens mais recentes que cabem no orçamento (em caracteres, ≈ 4 por token). */
export function janela(linhas: LinhaConversa[], orcamento = 12_000, max = 40) {
  const saida: LinhaConversa[] = []
  let usado = 0
  for (let i = linhas.length - 1; i >= 0 && saida.length < max; i--) {
    const l = linhas[i] as LinhaConversa
    const custo = Math.min(l.texto.length, POR_MENSAGEM) + l.autor.length + 4
    if (saida.length >= JANELA_MIN && usado + custo > orcamento) break
    usado += custo
    saida.unshift(l)
  }
  return { recentes: saida, deFora: linhas.length - saida.length }
}

/** As linhas depois da última que o resumo cobre (pelo id; o horário pode repetir). */
export function depoisDo(linhas: LinhaConversa[], resumo: { ateId: string; ateEm: number } | null) {
  if (!resumo) return linhas
  const i = linhas.findIndex((l) => l.id === resumo.ateId)
  return i >= 0 ? linhas.slice(i + 1) : linhas.filter((l) => l.em > resumo.ateEm)
}

export const formata = (l: LinhaConversa) =>
  `${l.autor}: ${l.texto.length > POR_MENSAGEM ? `${l.texto.slice(0, POR_MENSAGEM)}…` : l.texto}`

const IMPORTA =
  /\b(decid|combinad|ficou|vamos|fechad|aprovad|prazo|at[ée] (dia|amanh|segunda|sexta)|não pode|nunca|sempre|importante|valor|R\$|US\$|\d{1,2}\/\d{1,2})/i

/**
 * Resumo sem IA (demo, ou quando o modelo falha): uma linha por mensagem, mais longa nas que
 * trazem decisão, prazo ou valor, e o resumo anterior por cima. Corta pelo começo.
 */
export function resumoExtrativo(anterior: string, linhas: LinhaConversa[], max = 4000) {
  const novas = linhas.map((l) => {
    const limite = IMPORTA.test(l.texto) ? 320 : 140
    const t = l.texto.replace(/\s+/g, ' ').trim()
    return `- ${l.autor}: ${t.length > limite ? `${t.slice(0, limite)}…` : t}`
  })
  const tudo = [anterior.trim(), ...novas].filter(Boolean).join('\n')
  return tudo.length > max ? `…${tudo.slice(tudo.length - max)}` : tudo
}

export const SISTEMA_RESUMO = [
  'Você resume uma conversa de trabalho para um agente que vai continuar nela.',
  'Junte o resumo anterior com as mensagens novas num texto só, em português, em até 400 palavras.',
  'Guarde: decisões e quem decidiu, pedidos em aberto, prazos, valores, nomes, preferências ditas e o que já foi entregue.',
  'Corte: cumprimentos, repetições e conversa sem consequência. Não invente nada.',
].join('\n')

export const pedidoResumo = (anterior: string, linhas: LinhaConversa[]) =>
  `${anterior ? `Resumo anterior:\n${anterior}\n\n` : ''}Mensagens novas:\n${linhas.map(formata).join('\n')}`

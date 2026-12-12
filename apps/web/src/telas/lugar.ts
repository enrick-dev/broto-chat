import type { Mensagem } from '@broto/tipos'

/** Não perder o lugar na Conversa (#670, #671): lógica pura, sem DOM, para testar no bun test. */

export const minha = (m: Mensagem, eu: string) => m.autorTipo === 'pessoa' && m.autorId === eu

/**
 * A primeira mensagem que a pessoa não viu, para a linha "Novas": conta `naoLidas` de trás para
 * frente, sem contar as dela. Nada lido antes (todas novas) ou nada novo: sem linha.
 */
export function primeiraNova(mensagens: Mensagem[], naoLidas: number, eu: string): string | null {
  if (naoLidas <= 0) return null
  let falta = naoLidas
  for (let i = mensagens.length - 1; i >= 0; i--) {
    const m = mensagens[i] as Mensagem
    if (minha(m, eu)) continue
    falta--
    if (falta === 0) return i === 0 ? null : m.id
  }
  return null
}

/** Quem falou: "Davi", "Davi e Paula", "Davi e mais 2". */
export function quemFalou(nomes: string[]): string {
  const unicos = [...new Set(nomes.filter(Boolean))]
  if (unicos.length <= 2) return unicos.join(' e ')
  return `${unicos[0]} e mais ${unicos.length - 1}`
}

/** A mensagem cita a pessoa por @primeiro-nome ou @nome-inteiro (a mesma regra da Caixa). */
export function marcou(m: Mensagem, nomePessoa: string): boolean {
  const nomes = [nomePessoa, nomePessoa.split(' ')[0] ?? '']
    .filter(Boolean)
    .map((n) => n.toLowerCase().replace(/\s+/g, ''))
  if (!nomes.length) return false
  return [...m.texto.matchAll(/@([\p{L}\d_-]+)/gu)].some((x) => nomes.includes((x[1] ?? '').toLowerCase()))
}

export interface Chegadas {
  n: number
  quem: string
  marcaram: boolean
}

export function resumoChegadas(
  novas: Mensagem[],
  nomeDe: (m: Mensagem) => string,
  nomePessoa: string,
): Chegadas {
  return {
    n: novas.length,
    quem: quemFalou(novas.map(nomeDe)),
    marcaram: novas.some((m) => marcou(m, nomePessoa)),
  }
}

/** O que o botão diz e o nome dele para o leitor de tela. */
export function rotuloBotao(c: Chegadas, fimDaResposta: boolean): { texto: string; aria: string } {
  if (fimDaResposta) return { texto: 'Fim da resposta', aria: 'Ir para o fim da resposta' }
  if (!c.n) return { texto: '', aria: 'Ir para as mensagens mais recentes' }
  const conta = `${c.n} ${c.n === 1 ? 'nova' : 'novas'}`
  const detalhe = c.marcaram ? 'marcaram você' : c.quem
  return {
    texto: conta,
    aria: `Ir para as mensagens mais recentes: ${conta}${detalhe ? `, ${detalhe}` : ''}`,
  }
}

/** Texto da região de status: junta o que chegou desde o último anúncio. */
export function anuncio(n: number, quemMarcou: string | null): string {
  if (quemMarcou) return `${quemMarcou} marcou você`
  if (!n) return ''
  return n === 1 ? '1 mensagem nova' : `${n} mensagens novas`
}

/**
 * Para onde a lista vai quando a última mensagem muda:
 * - `fim`: gruda no fundo (estava no fim e cabe, ou é minha);
 * - `inicio`: resposta de agente mais alta que a área visível, com a pessoa no fim: para no começo dela;
 * - `fica`: a pessoa está lendo mais acima (ou já lendo a resposta longa): nada se move.
 * Uma resposta que já abriu no começo (`jaAbriu`) não abre de novo: quem chegou ao fim dela fica no fim.
 */
export function decideRolagem(p: {
  noFim: boolean
  lendoResposta: boolean
  minha: boolean
  deAgente: boolean
  alturaUltima: number
  visivel: number
  jaAbriu?: boolean
}): 'fim' | 'inicio' | 'fica' {
  if (p.minha) return 'fim'
  if (!p.noFim || p.lendoResposta) return 'fica'
  if (p.deAgente && !p.jaAbriu && p.alturaUltima > p.visivel - 24) return 'inicio'
  return 'fim'
}

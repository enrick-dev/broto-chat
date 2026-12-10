/**
 * Dois trabalhos de fundo que usam o modelo do próprio agente, sem ferramentas:
 *
 * - curadoria da memória ("sonhar"): junta lembranças repetidas e tira as que uma mais nova
 *   contradiz. Só mexe no que o agente aprendeu sozinho; o que uma pessoa escreveu fica.
 * - avaliação de tarefa longa: um olhar cético, de fora da sessão que fez o trabalho, antes de
 *   a tarefa ir para uma pessoa revisar. Quem faz não se avalia bem; um avaliador separado é
 *   mais fácil de tornar exigente.
 *
 * Aqui ficam os textos e a leitura das respostas (funções puras, testáveis sem modelo).
 */
import type { ItemPlano, RegistroProgresso } from '@broto/tipos'

/** A memória passa por curadoria quando chega a este tamanho, no máximo uma vez por dia. */
export const CURAR_A_PARTIR = 25
export const CURAR_A_CADA_MS = 24 * 60 * 60_000

export const SISTEMA_CURADORIA = [
  'Você organiza a memória de um agente de IA. Ela é uma lista numerada de lembranças curtas.',
  'Junte lembranças que dizem a mesma coisa ou se completam, numa frase só que não perca nada.',
  'Remova uma lembrança só quando outra, mais nova (número maior), a contradiz ou a substitui.',
  'Nunca invente informação. Na dúvida, deixe como está.',
  'Responda só com JSON, sem texto em volta: {"juntar":[{"de":[1,4],"texto":"..."}],"remover":[3]}.',
  'Listas vazias quando não houver nada a fazer.',
].join(' ')

export interface Curadoria {
  juntar: { de: number[]; texto: string }[]
  remover: number[]
}

/**
 * Lê a resposta da curadoria e descarta o que não faz sentido: números fora da lista, um
 * número em duas operações, junção de um item só, texto vazio.
 */
export function leCuradoria(resposta: string, total: number): Curadoria {
  const vazio: Curadoria = { juntar: [], remover: [] }
  const json = resposta.match(/\{[\s\S]*\}/)?.[0]
  if (!json) return vazio
  let bruto: { juntar?: unknown; remover?: unknown }
  try {
    bruto = JSON.parse(json)
  } catch {
    return vazio
  }
  const valido = (n: unknown): n is number =>
    Number.isInteger(n) && (n as number) >= 1 && (n as number) <= total
  const usados = new Set<number>()
  const juntar: Curadoria['juntar'] = []
  for (const j of Array.isArray(bruto.juntar) ? bruto.juntar : []) {
    const de = [...new Set((Array.isArray(j?.de) ? j.de : []).filter(valido))] as number[]
    const texto = typeof j?.texto === 'string' ? j.texto.trim().slice(0, 500) : ''
    if (de.length < 2 || !texto || de.some((n) => usados.has(n))) continue
    for (const n of de) usados.add(n)
    juntar.push({ de, texto })
  }
  const remover = [...new Set((Array.isArray(bruto.remover) ? bruto.remover : []).filter(valido))].filter(
    (n) => !usados.has(n as number),
  ) as number[]
  return { juntar, remover }
}

export const SISTEMA_AVALIADOR = [
  'Você avalia, com rigor e ceticismo, o trabalho de um agente de IA numa tarefa longa.',
  'Você vê o pedido, o plano com o que o agente diz ter conferido em cada item, o diário e a última resposta.',
  'Desconfie de verificações vagas ("testei", "ok", "funciona") e de itens marcados sem prova de que foram feitos.',
  'Aprove só se cada item tem uma conferência concreta e a resposta final cumpre o pedido.',
  'Responda numa linha: "APROVADO: motivo curto" ou "REFAZER: números dos itens separados por vírgula — o que falta".',
].join(' ')

export function pedidoAvaliacao(d: {
  titulo: string
  descricao: string
  plano: ItemPlano[]
  progresso: RegistroProgresso[]
  resposta: string
}) {
  return [
    `Tarefa: ${d.titulo}`,
    d.descricao ? `Pedido: ${d.descricao.slice(0, 3000)}` : '',
    `Plano:\n${d.plano
      .map(
        (i) =>
          `${i.id}. ${i.texto} — ${i.feito ? `feito; conferido assim: ${i.verificacao || '(nada dito)'}` : 'aberto'}`,
      )
      .join('\n')}`,
    d.progresso.length
      ? `Diário:\n${d.progresso
          .slice(-8)
          .map((r) => `- ${r.texto}`)
          .join('\n')}`
      : '',
    `Última resposta do agente:\n${d.resposta.slice(0, 4000)}`,
  ]
    .filter(Boolean)
    .join('\n\n')
}

export interface Avaliacao {
  aprovado: boolean
  refazer: string[]
  motivo: string
}

/** Lê a linha do avaliador. Fora do formato conta como aprovado: o avaliador não trava ninguém. */
export function leAvaliacao(resposta: string, ids: string[]): Avaliacao {
  const linha =
    resposta
      .trim()
      .split('\n')
      .find((l) => /^(APROVADO|REFAZER)/i.test(l.trim())) ?? ''
  const m = linha.trim().match(/^(APROVADO|REFAZER)\s*:?\s*(.*)$/i)
  if (!m) return { aprovado: true, refazer: [], motivo: 'o avaliador não respondeu no formato' }
  if (m[1]?.toUpperCase() === 'APROVADO') return { aprovado: true, refazer: [], motivo: (m[2] ?? '').trim() }
  const resto = m[2] ?? ''
  const [numeros, ...porque] = resto.split(/\s+[—-]\s+/)
  const refazer = [...new Set((numeros ?? '').match(/\d+/g) ?? [])].filter((n) => ids.includes(n))
  // pediu para refazer sem dizer o quê: não dá para agir, vai para a pessoa decidir
  if (!refazer.length) return { aprovado: true, refazer: [], motivo: `avaliador com dúvida: ${resto.trim()}` }
  return { aprovado: false, refazer, motivo: porque.join(' — ').trim() || resto.trim() }
}

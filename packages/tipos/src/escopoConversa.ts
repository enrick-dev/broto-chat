/**
 * Escopo visível da Conversa (#291, #294): o que o agente pode mexer nesta conversa e o que não
 * pode, com o motivo. A conversa só reduz o que o agente já tem; ampliar passa pelo cartão de
 * aprovação (#166) e nunca vai além do acesso do agente.
 */
import type { Acesso, Agente, Id } from './index'
import { acessoEfetivo, GRUPOS_FERRAMENTAS } from './index'

const ORDEM: Record<Acesso, number> = { nenhum: 0, ler: 1, escrever: 2 }

/** Por quanto tempo quem reduziu pode desfazer pela tela. */
export const DESFAZER_ESCOPO_MS = 10_000

/** É um acesso de verdade? Só chaves próprias de ORDEM (nada de toString, constructor, __proto__). */
export const ehAcesso = (x: unknown): x is Acesso => typeof x === 'string' && Object.hasOwn(ORDEM, x)

/** O menor dos dois acessos. */
export const menorAcesso = (a: Acesso, b: Acesso): Acesso => (ORDEM[a] <= ORDEM[b] ? a : b)

/** Reduções desta conversa, por grupo de ferramentas. Só valem para baixo. */
export type ReducoesConversa = Record<string, Acesso>

export type MotivoNaoPode = 'desligado-no-agente' | 'tirado-na-conversa' | 'escopo-ilegivel'

export interface ItemEscopo {
  grupo: string
  nome: string
  /** o acesso que vale nesta conversa */
  acesso: Acesso
  /** o acesso que o agente tem fora desta conversa */
  doAgente: Acesso
  /** só nos itens de não pode (acesso nenhum) */
  motivo: MotivoNaoPode | null
}

export interface EscopoConversa {
  pode: ItemEscopo[]
  naoPode: ItemEscopo[]
  /** true quando o escopo não pôde ser lido e vale o mais restrito */
  restrito: boolean
}

export const TEXTO_MOTIVO: Record<MotivoNaoPode, string> = {
  'desligado-no-agente': 'Desligado no agente',
  'tirado-na-conversa': 'Tirado nesta conversa',
  'escopo-ilegivel': 'Não deu para ler o escopo',
}

/** A conversa pode passar o grupo para este acesso? Só se for menor que o atual. */
export function podeReduzir(atual: Acesso, novo: Acesso): boolean {
  return ORDEM[novo] < ORDEM[atual]
}

/** Pode pedir para ampliar até este acesso? Só acima do atual e nunca acima do do agente. */
export function podeAmpliar(atual: Acesso, novo: Acesso, doAgente: Acesso): boolean {
  return ORDEM[novo] > ORDEM[atual] && ORDEM[novo] <= ORDEM[doAgente]
}

/**
 * Limpa reduções vindas do banco: só grupos conhecidos. Acesso inválido num grupo conhecido vira
 * nenhum (falha fechada), como a leitura que falha.
 */
export function reducoesValidas(bruto: unknown): ReducoesConversa {
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return {}
  const grupos = new Set(GRUPOS_FERRAMENTAS.map((g) => g.id))
  const out: ReducoesConversa = {}
  for (const [grupo, acesso] of Object.entries(bruto as Record<string, unknown>)) {
    if (!Object.hasOwn(bruto, grupo) || !grupos.has(grupo)) continue
    out[grupo] = ehAcesso(acesso) ? acesso : 'nenhum'
  }
  return out
}

/**
 * O escopo efetivo: o acesso do agente em cada grupo, cortado pelas reduções da conversa. Com
 * `reducoes` null (falha de leitura), vale o mais restrito: nenhum grupo.
 */
export function escopoConversa(
  agente: Pick<Agente, 'id' | 'acessos'>,
  principalId: Id | null,
  reducoes: ReducoesConversa | null,
): EscopoConversa {
  const pode: ItemEscopo[] = []
  const naoPode: ItemEscopo[] = []
  for (const g of GRUPOS_FERRAMENTAS) {
    const doAgente = acessoEfetivo(agente, g.id, principalId)
    if (reducoes === null) {
      naoPode.push({ grupo: g.id, nome: g.nome, acesso: 'nenhum', doAgente, motivo: 'escopo-ilegivel' })
      continue
    }
    // não confia em quem chamou: pedido inválido vale nenhum
    const pedido: unknown = Object.hasOwn(reducoes, g.id) ? reducoes[g.id] : undefined
    const acesso =
      pedido === undefined ? doAgente : menorAcesso(doAgente, ehAcesso(pedido) ? pedido : 'nenhum')
    if (acesso !== 'nenhum') {
      pode.push({ grupo: g.id, nome: g.nome, acesso, doAgente, motivo: null })
      continue
    }
    const motivo: MotivoNaoPode = doAgente === 'nenhum' ? 'desligado-no-agente' : 'tirado-na-conversa'
    naoPode.push({ grupo: g.id, nome: g.nome, acesso, doAgente, motivo })
  }
  return { pode, naoPode, restrito: reducoes === null }
}

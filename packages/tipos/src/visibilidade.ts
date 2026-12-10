/**
 * Visibilidade: o que cada pessoa vê num workspace grande. Três escopos:
 *
 * - tudo: todos os agentes e setores (dono, admin e quem tem "Ver todo o time");
 * - setores: os agentes dos setores de que a pessoa faz parte ou que lidera;
 * - proprio: só os agentes de que cuida ou que criou.
 *
 * Em qualquer escopo a pessoa vê o agente principal e os agentes das conversas em que está.
 * Ver não é poder: as permissões continuam decidindo o que ela faz com o que vê.
 */

import type { Permissao, Setor } from './equipe'
import type { Agente, Id } from './index'

export type Escopo = 'tudo' | 'setores' | 'proprio'

export const ESCOPOS: { id: Escopo; nome: string; descricao: string }[] = [
  { id: 'tudo', nome: 'Todo o time', descricao: 'Vê todos os setores e agentes' },
  { id: 'setores', nome: 'Os seus setores', descricao: 'Vê os setores de que faz parte ou que lidera' },
  { id: 'proprio', nome: 'Só os seus agentes', descricao: 'Vê os agentes de que cuida ou que criou' },
]

export interface QuemVe {
  pessoaId: Id
  /** o escopo escolhido para a pessoa; null: o padrão do workspace */
  escopo: Escopo | null
  /** setores de que a pessoa faz parte */
  setores: Id[]
  permissoes: Set<Permissao>
}

/** O escopo que vale: "Ver todo o time" vence; senão o da pessoa; senão o do workspace. */
export function escopoDe(q: QuemVe, padrao: Escopo): Escopo {
  if (q.permissoes.has('equipe.ver_tudo')) return 'tudo'
  return q.escopo ?? padrao
}

/** Setores que a pessoa vê: os que integra, lidera ou cobre. */
export function setoresVisiveis(q: QuemVe, padrao: Escopo, setores: Setor[]): Setor[] {
  const e = escopoDe(q, padrao)
  if (e === 'tudo') return setores
  if (e === 'proprio') return []
  return setores.filter(
    (s) => q.setores.includes(s.id) || s.responsavelId === q.pessoaId || s.substitutoId === q.pessoaId,
  )
}

/** Os agentes que a pessoa vê. `nasConversas`: agentes das conversas em que ela está. */
export function agentesVisiveis(
  q: QuemVe,
  padrao: Escopo,
  agentes: Agente[],
  setores: Setor[],
  extras: { principalId: Id | null; nasConversas: Iterable<Id> },
): Agente[] {
  const e = escopoDe(q, padrao)
  if (e === 'tudo') return agentes
  const sempre = new Set<Id>(extras.nasConversas)
  if (extras.principalId) sempre.add(extras.principalId)
  const meusSetores = new Set(setoresVisiveis(q, padrao, setores).map((s) => s.id))
  return agentes.filter(
    (a) =>
      sempre.has(a.id) ||
      a.responsavelId === q.pessoaId ||
      a.criadoPor === q.pessoaId ||
      (e === 'setores' && a.setorId !== null && meusSetores.has(a.setorId)),
  )
}

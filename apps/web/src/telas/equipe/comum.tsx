import {
  type Agente,
  type ContextoPermissao,
  gerenciaAgente,
  type Permissao,
  permissoesDe,
  podeAprovar,
  quemCuida,
} from '@broto/tipos'
import type { Painel } from '../../api'
import { api } from '../../api'
import { vai } from '../../rota'
import { pega } from '../../store'
import { avisa, avisaErro } from '../../ui/Avisos'

/** O que esta pessoa pode, montado do painel (o servidor confere de novo). */
export function meuContexto(p: Painel, eu: string): ContextoPermissao {
  const m = p.membros.find((x) => x.id === eu)
  return {
    cargo: p.cargo,
    cargos: m?.cargos ?? [],
    todos: p.workspace.ajustes.permissoesTodos,
    cargosTime: p.cargosTime,
  }
}

export const minhasPermissoes = (p: Painel): Set<Permissao> => new Set(p.permissoes)

/** Esta pessoa muda setor, responsável e hierarquia deste agente? */
export const gerencio = (p: Painel, eu: string, a: Agente) => gerenciaAgente(eu, a, minhasPermissoes(p))

/** Esta pessoa decide os pedidos de ok deste agente? */
export const aprovo = (p: Painel, eu: string, a: Agente) => podeAprovar(eu, a, p.setores, minhasPermissoes(p))

export const cuidaDe = (p: Painel, a: Agente) => quemCuida(a, p.setores)

export const nomePessoa = (p: Painel, id: string | null | undefined, eu?: string) => {
  if (!id) return null
  if (id === eu) return 'você'
  return p.membros.find((m) => m.id === id)?.nome ?? 'alguém que saiu'
}

export async function conversaCom(a: Agente) {
  const { ws, painel } = pega()
  if (!ws || !painel) return
  try {
    const c =
      painel.conversas.find((x) => x.tipo === 'direta' && x.agenteId === a.id) ??
      (await api.conversaCom(ws, a.id))
    vai(`/w/${ws}/c/${c.id}`)
  } catch (e) {
    avisaErro(e)
  }
}

/**
 * Mudança em lote com "Desfazer": guarda como cada agente estava e devolve se pedirem.
 * texto: o que aparece no aviso ("Bia foi para Produto").
 */
export async function mudaEmLote(
  agentes: Agente[],
  mudanca: Partial<
    Pick<Agente, 'setorId' | 'responsavelId' | 'respondeA' | 'provedor' | 'modelo' | 'pausado'>
  >,
  texto: (nomes: string) => string,
) {
  const ws = pega().ws
  if (!ws || !agentes.length) return
  const campos = Object.keys(mudanca) as (keyof typeof mudanca)[]
  const antes = agentes.map((a) => ({ id: a.id, ...Object.fromEntries(campos.map((k) => [k, a[k]])) }))
  try {
    const r = await api.lote(
      ws,
      agentes.map((a) => ({ id: a.id, ...mudanca })),
    )
    if (r.feitos.length) {
      const nomes = juntaNomes(r.feitos.map((a) => a.nome))
      const feitos = new Set(r.feitos.map((a) => a.id))
      avisa(texto(nomes), {
        desfazer: async () => {
          await api.lote(
            ws,
            antes.filter((x) => feitos.has(x.id)),
          )
        },
      })
    }
    if (r.recusados.length)
      avisa(
        `${juntaNomes(r.recusados.map((x) => x.nome))} ${r.recusados.length === 1 ? 'ficou' : 'ficaram'} como estava: ${r.recusados[0]?.motivo}.`,
        { erro: true },
      )
    return r
  } catch (e) {
    avisaErro(e)
  }
}

export function juntaNomes(nomes: string[]) {
  if (nomes.length <= 1) return nomes[0] ?? ''
  if (nomes.length > 3) return `${nomes.slice(0, 2).join(', ')} e mais ${nomes.length - 2}`
  return `${nomes.slice(0, -1).join(', ')} e ${nomes.at(-1)}`
}

/** Agentes em árvore pela hierarquia (a quem cada um responde), dentro de um grupo. */
export interface No {
  agente: Agente
  filhos: No[]
}
export function arvore(agentes: Agente[]): No[] {
  const ids = new Set(agentes.map((a) => a.id))
  const por = new Map<string, Agente[]>()
  for (const a of agentes) {
    const pai = a.respondeA && ids.has(a.respondeA) ? a.respondeA : ''
    por.set(pai, [...(por.get(pai) ?? []), a])
  }
  const monta = (pai: string, vistos: Set<string>): No[] =>
    (por.get(pai) ?? [])
      .filter((a) => !vistos.has(a.id))
      .map((a) => ({ agente: a, filhos: monta(a.id, new Set([...vistos, a.id])) }))
  return monta('', new Set())
}

export const estaTrabalhando = (a: Agente) => a.estado === 'trabalhando' || a.estado === 'pensando'

export { permissoesDe }

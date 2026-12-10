/**
 * Gestão pelo agente principal (o braço direito): ele lê o time inteiro, cria e altera agentes,
 * muda ajustes do workspace, agenda rotinas para outros agentes e manda trabalho. Tudo passa
 * pelas mesmas peças:
 *
 * - um item de gestão descreve uma mudança (criar agente, alterar agente, ajustes, rotina);
 * - cada item aplicado vira uma linha do histórico de mudanças, com antes e depois, quem fez
 *   (pessoa ou agente, e em nome de quem) e como desfazer;
 * - uma proposta junta vários itens com um porquê, para uma pessoa aplicar ou recusar de uma vez.
 *
 * O agente nunca pode mais do que a pessoa por quem trabalha: cada item exige a permissão que a
 * tela exigiria dela. Aqui ficam só as partes puras: tipos, limpeza dos dados e descrições.
 */

import type { ModoAutonomia, PoliticaAutonomia } from './autonomia'
import type { Permissao } from './equipe'
import { type Agente, CORES_BROTO, type Id, type Provedor } from './index'

export type AlvoMudanca = 'agente' | 'workspace' | 'rotina'

/** Uma mudança aplicada: o histórico que dá para ler e desfazer. */
export interface Mudanca {
  id: Id
  workspaceId: Id
  alvoTipo: AlvoMudanca
  alvoId: Id
  /** o nome do alvo quando mudou (o agente pode ter sido renomeado depois) */
  alvoNome: string
  acao: 'criar' | 'alterar' | 'desfazer'
  /** só os campos que mudaram; null ao criar */
  antes: Record<string, unknown> | null
  depois: Record<string, unknown>
  autorTipo: 'pessoa' | 'agente'
  autorId: Id | null
  /** quando um agente fez: a pessoa por quem ele trabalhava */
  emNomeDe: Id | null
  execucaoId: Id | null
  propostaId: Id | null
  motivo: string
  desfeitaEm: number | null
  desfeitaPor: Id | null
  criadoEm: number
}

/** Campos de um agente que a gestão altera (o resto fica na tela: máquina, cofre, organização). */
export const CAMPOS_AGENTE = [
  'nome',
  'funcao',
  'instrucoes',
  'cor',
  'provedor',
  'modelo',
  'esforco',
  'setorId',
  'responsavelId',
  'acessos',
  'autonomia',
  'pausado',
  'limiteMensal',
] as const satisfies readonly (keyof Agente)[]
export type CampoAgente = (typeof CAMPOS_AGENTE)[number]

/** Ajustes do workspace que a gestão altera. */
export const CAMPOS_AJUSTES = ['autonomia', 'linguagem', 'tetoMensal', 'visibilidade', 'fuso'] as const
export type CampoAjuste = (typeof CAMPOS_AJUSTES)[number]

/** Os campos de um agente numa mudança; a autonomia pode vir só em parte (só o modo, por exemplo). */
export type DadosAgente = Partial<Omit<Pick<Agente, CampoAgente>, 'autonomia'>> & {
  autonomia?: Partial<PoliticaAutonomia>
}

export type ItemGestao =
  | { tipo: 'criar_agente'; dados: DadosAgente & { nome: string } }
  | { tipo: 'alterar_agente'; agenteId: Id; dados: DadosAgente }
  | { tipo: 'alterar_ajustes'; dados: Record<string, unknown> }
  | {
      tipo: 'criar_rotina'
      agenteId: Id
      dados: { nome: string; quando: string; instrucao: string; conversaId?: Id | null }
    }

export type EstadoProposta = 'aberta' | 'aplicada' | 'recusada' | 'falhou'

/** Várias mudanças com um porquê, esperando uma pessoa aplicar ou recusar. */
export interface Proposta {
  id: Id
  workspaceId: Id
  agenteId: Id
  execucaoId: Id | null
  conversaId: Id | null
  titulo: string
  porque: string
  itens: ItemGestao[]
  estado: EstadoProposta
  decididaPor: Id | null
  decididaEm: number | null
  erro: string | null
  criadoEm: number
}

/** A permissão que uma pessoa precisa para cada item (a mesma que a tela pede). */
export function permissoesDoItem(item: ItemGestao): Permissao[] {
  if (item.tipo === 'criar_agente')
    return ['agentes.criar', ...(item.dados.autonomia ? (['autonomia.gerenciar'] as const) : [])]
  if (item.tipo === 'alterar_agente')
    return ['agentes.editar', ...(item.dados.autonomia ? (['autonomia.gerenciar'] as const) : [])]
  if (item.tipo === 'criar_rotina') return ['rotinas.criar']
  return ['workspace.ajustes', ...('autonomia' in item.dados ? (['autonomia.gerenciar'] as const) : [])]
}

const PROVEDORES_VALIDOS: Provedor[] = ['demo', 'anthropic', 'openai', 'ollama', 'claude-code']
const MODOS: ModoAutonomia[] = ['tudo', 'escrita', 'arriscado', 'automatico', 'autonomo']
const ACESSOS = ['nenhum', 'ler', 'escrever']

const texto = (v: unknown, max: number, campo: string) => {
  if (typeof v !== 'string') throw new Error(`${campo} precisa ser texto`)
  return v.trim().slice(0, max)
}

/**
 * Limpa os dados de um agente vindos do modelo: só os campos conhecidos, com tipo e tamanho
 * certos. O que não serve é recusado com uma mensagem que o agente entende e corrige.
 */
export function limpaDadosAgente(d: Record<string, unknown>): DadosAgente {
  const r: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(d)) {
    if (v === undefined) continue
    if (!(CAMPOS_AGENTE as readonly string[]).includes(k))
      throw new Error(`o campo ${k} não pode ser mudado por aqui`)
    if (k === 'nome') {
      const n = texto(v, 40, 'nome')
      if (!/^[\p{L}\d][\p{L}\d _-]*$/u.test(n)) throw new Error('nome: use letras, números, espaço, _ ou -')
      r.nome = n
    } else if (k === 'funcao') r.funcao = texto(v, 120, 'função')
    else if (k === 'instrucoes') r.instrucoes = texto(v, 40_000, 'instruções')
    else if (k === 'modelo') r.modelo = texto(v, 120, 'modelo')
    else if (k === 'cor') {
      if (!(CORES_BROTO as readonly string[]).includes(String(v)))
        throw new Error(`cor: uma de ${CORES_BROTO.join(', ')}`)
      r.cor = v
    } else if (k === 'provedor') {
      if (!PROVEDORES_VALIDOS.includes(v as Provedor))
        throw new Error(`provedor: um de ${PROVEDORES_VALIDOS.join(', ')}`)
      r.provedor = v
    } else if (k === 'esforco') {
      if (!['baixo', 'medio', 'alto'].includes(String(v))) throw new Error('esforço: baixo, medio ou alto')
      r.esforco = v
    } else if (k === 'setorId' || k === 'responsavelId')
      r[k] = v === null || v === '' ? null : texto(v, 60, k)
    else if (k === 'pausado') r.pausado = Boolean(v)
    else if (k === 'limiteMensal') {
      if (v !== null && (typeof v !== 'number' || v < 0))
        throw new Error('limite mensal: um número em US$ ou null')
      r.limiteMensal = v
    } else if (k === 'acessos') {
      if (!v || typeof v !== 'object') throw new Error('acessos: {grupo: nenhum|ler|escrever}')
      const a: Record<string, string> = {}
      for (const [g, n] of Object.entries(v as Record<string, unknown>)) {
        if (!ACESSOS.includes(String(n))) throw new Error(`acesso de ${g}: nenhum, ler ou escrever`)
        a[g] = String(n)
      }
      r.acessos = a
    } else if (k === 'autonomia') {
      const p = v as { modo?: unknown; regras?: unknown }
      if (!p || typeof p !== 'object') throw new Error('autonomia: {modo, regras}')
      if (p.modo !== null && p.modo !== undefined && !MODOS.includes(p.modo as ModoAutonomia))
        throw new Error(`modo: um de ${MODOS.join(', ')}, ou null para herdar`)
      // só o que veio: o que faltar continua como está (a gestão junta com a política atual)
      r.autonomia = {
        ...('modo' in p ? { modo: (p.modo as ModoAutonomia | null) ?? null } : {}),
        ...(Array.isArray(p.regras) ? { regras: p.regras } : {}),
      }
    }
  }
  return r as DadosAgente
}

/** Limpa os ajustes do workspace: só os campos conhecidos, com os valores aceitos. */
export function limpaAjustes(d: Record<string, unknown>): Record<string, unknown> {
  const r: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(d)) {
    if (v === undefined) continue
    if (!(CAMPOS_AJUSTES as readonly string[]).includes(k))
      throw new Error(`o ajuste ${k} não pode ser mudado por aqui`)
    if (k === 'linguagem') {
      if (v !== 'simples' && v !== 'tecnica') throw new Error('linguagem: simples ou tecnica')
      r.linguagem = v
    } else if (k === 'visibilidade') {
      if (!['tudo', 'setores', 'proprio'].includes(String(v)))
        throw new Error('visibilidade: tudo, setores ou proprio')
      r.visibilidade = v
    } else if (k === 'tetoMensal') {
      if (v !== null && (typeof v !== 'number' || v < 0))
        throw new Error('teto mensal: um número em US$ ou null')
      r.tetoMensal = v
    } else if (k === 'fuso') r.fuso = texto(v, 60, 'fuso')
    else if (k === 'autonomia') {
      const p = v as { modo?: unknown; teto?: unknown; regras?: unknown }
      if (!p || typeof p !== 'object') throw new Error('autonomia: {modo, teto, regras}')
      for (const m of [p.modo, p.teto])
        if (m !== undefined && !MODOS.includes(m as ModoAutonomia))
          throw new Error(`modo: um de ${MODOS.join(', ')}`)
      r.autonomia = Object.fromEntries(
        Object.entries(p).filter(([c]) => ['modo', 'teto', 'regras'].includes(c)),
      )
    }
  }
  return r
}

/** Uma linha legível de um item, para o pedido de ok, a proposta e o histórico. */
export function descreveItem(item: ItemGestao, nomeDoAgente: (id: Id) => string): string {
  const campos = (d: Record<string, unknown>) =>
    Object.keys(d)
      .map((k) => NOME_CAMPO[k] ?? k)
      .join(', ')
  if (item.tipo === 'criar_agente')
    return `Criar o agente ${item.dados.nome}${item.dados.funcao ? ` (${item.dados.funcao})` : ''}`
  if (item.tipo === 'alterar_agente') return `Mudar ${campos(item.dados)} de ${nomeDoAgente(item.agenteId)}`
  if (item.tipo === 'criar_rotina')
    return `Rotina "${item.dados.nome}" para ${nomeDoAgente(item.agenteId)} (${item.dados.quando})`
  return `Mudar ${campos(item.dados)} do workspace`
}

export const NOME_CAMPO: Record<string, string> = {
  nome: 'nome',
  funcao: 'função',
  instrucoes: 'instruções',
  cor: 'cor',
  provedor: 'provedor',
  modelo: 'modelo',
  esforco: 'esforço',
  setorId: 'setor',
  responsavelId: 'responsável',
  acessos: 'acessos',
  autonomia: 'autonomia',
  pausado: 'pausa',
  limiteMensal: 'limite do mês',
  linguagem: 'linguagem',
  tetoMensal: 'teto do mês',
  visibilidade: 'visibilidade',
  fuso: 'fuso',
  instrucao: 'instrução',
  quando: 'quando',
}

/** Valor de um campo em texto curto, para antes/depois. */
export function valorLegivel(v: unknown): string {
  if (v === null || v === undefined) return '—'
  if (typeof v === 'boolean') return v ? 'sim' : 'não'
  if (typeof v === 'string') return v.length > 240 ? `${v.slice(0, 240)}…` : v || '—'
  return JSON.stringify(v).slice(0, 240)
}

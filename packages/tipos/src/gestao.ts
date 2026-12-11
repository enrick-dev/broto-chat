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
import { type Permissao, TODAS_PERMISSOES } from './equipe'
import { type Agente, CORES_BROTO, type Id, type Provedor } from './index'
import type { Escopo } from './visibilidade'

export type AlvoMudanca =
  | 'agente'
  | 'workspace'
  | 'rotina'
  | 'pessoa'
  | 'convite'
  | 'cargo'
  | 'setor'
  | 'cofre'
  | 'conexao'
  | 'maquina'
  | 'canal'

/** Como cada alvo aparece numa frase ("criou o cargo Vendas"). */
export const NOME_ALVO: Record<AlvoMudanca, string> = {
  agente: 'o agente',
  workspace: 'o workspace',
  rotina: 'a rotina',
  pessoa: '',
  convite: 'o convite para',
  cargo: 'o cargo',
  setor: 'o setor',
  cofre: 'o item do cofre',
  conexao: 'a conexão',
  maquina: 'a máquina',
  canal: 'o canal',
}

/** Uma mudança aplicada: o histórico que dá para ler e desfazer. */
export interface Mudanca {
  id: Id
  workspaceId: Id
  alvoTipo: AlvoMudanca
  alvoId: Id
  /** o nome do alvo quando mudou (o agente pode ter sido renomeado depois) */
  alvoNome: string
  /** apagar guarda em antes o que existia (cargo e setor voltam; cofre, app e máquina não) */
  acao: 'criar' | 'alterar' | 'apagar' | 'desfazer'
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

/** Campos de um agente que a gestão altera (o cofre de cada item fica no próprio item). */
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
  'maquinaId',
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
  /** `setorNome`: um setor criado antes, no mesmo conjunto (ainda sem id quando a proposta é feita) */
  | { tipo: 'criar_agente'; dados: DadosAgente & { nome: string; setorNome?: string } }
  | { tipo: 'alterar_agente'; agenteId: Id; dados: DadosAgente }
  | { tipo: 'alterar_ajustes'; dados: Record<string, unknown> }
  | {
      tipo: 'criar_rotina'
      agenteId: Id
      dados: { nome: string; quando: string; instrucao: string; conversaId?: Id | null }
    }
  // os itens que apontam para algo levam o nome dele na hora (alvo), para a proposta se ler sozinha
  // pessoas: convite, cargos, setores e o que veem. Ninguém vira dono nem deixa de ser por aqui.
  | { tipo: 'convidar_pessoa'; dados: { email: string; cargo: CargoBase } }
  | { tipo: 'alterar_pessoa'; pessoaId: Id; alvo: string; dados: DadosPessoa }
  | { tipo: 'remover_pessoa'; pessoaId: Id; alvo: string }
  // cargos do time
  | { tipo: 'criar_cargo'; dados: DadosCargo & { nome: string } }
  | { tipo: 'alterar_cargo'; cargoId: Id; alvo: string; dados: DadosCargo }
  | { tipo: 'apagar_cargo'; cargoId: Id; alvo: string }
  // setores
  | { tipo: 'criar_setor'; dados: DadosSetor & { nome: string } }
  | { tipo: 'alterar_setor'; setorId: Id; alvo: string; dados: DadosSetor }
  | { tipo: 'apagar_setor'; setorId: Id; alvo: string }
  // cofre, apps e máquinas: nunca o valor, o token ou o endereço, só o que não é segredo
  | { tipo: 'alterar_cofre'; itemId: Id; alvo: string; dados: DadosCofre }
  | { tipo: 'apagar_cofre'; itemId: Id; alvo: string }
  | { tipo: 'alterar_conexao'; conexaoId: Id; alvo: string; dados: { nome?: string; ligada?: boolean } }
  | { tipo: 'apagar_conexao'; conexaoId: Id; alvo: string }
  | { tipo: 'alterar_maquina'; maquinaId: Id; alvo: string; dados: { nome: string } }
  | { tipo: 'apagar_maquina'; maquinaId: Id; alvo: string }
  // canais: quem entra e sai vem como participantes; apagar leva as mensagens junto (sem volta)
  | { tipo: 'criar_canal'; dados: DadosCanal & { nome: string } }
  | { tipo: 'alterar_canal'; conversaId: Id; alvo: string; dados: DadosCanal }
  | { tipo: 'apagar_canal'; conversaId: Id; alvo: string }

/** O cargo base que a gestão pode dar: dono só se passa pela tela, por quem é dono. */
export type CargoBase = 'admin' | 'membro'
export interface DadosPessoa {
  cargo?: CargoBase
  cargos?: Id[]
  setores?: Id[]
  escopo?: Escopo | null
}
export interface DadosCargo {
  nome?: string
  cor?: string
  descricao?: string
  permissoes?: Permissao[]
}
export interface DadosSetor {
  nome?: string
  cor?: string
  responsavelId?: Id | null
  substitutoId?: Id | null
  autonomia?: Partial<PoliticaAutonomia>
}
export interface DadosCanal {
  nome?: string
  /** o tema do canal */
  descricao?: string
  /** quem entra (ao criar: quem começa; sem pessoas, entram todas) */
  entram?: { tipo: 'pessoa' | 'agente'; id: Id }[]
  /** quem sai (só ao alterar) */
  saem?: { tipo: 'pessoa' | 'agente'; id: Id }[]
}
export interface DadosCofre {
  nome?: string
  descricao?: string
  /** quem pode usar; null: todos os agentes */
  agentes?: Id[] | null
  expiraEm?: number | null
}

/** Itens que apagam algo sem volta: o agente nunca aplica sozinho, sempre pede ok. */
export const ITENS_SEM_VOLTA: ItemGestao['tipo'][] = [
  'apagar_cofre',
  'apagar_conexao',
  'apagar_maquina',
  'apagar_canal',
]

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
  const autonomia = (d: object) => ('autonomia' in d && d.autonomia ? (['autonomia.gerenciar'] as const) : [])
  const maquina = (d: object) => ('maquinaId' in d ? (['maquinas.gerenciar'] as const) : [])
  switch (item.tipo) {
    case 'criar_agente':
      return ['agentes.criar', ...autonomia(item.dados), ...maquina(item.dados)]
    case 'alterar_agente':
      return ['agentes.editar', ...autonomia(item.dados), ...maquina(item.dados)]
    case 'criar_rotina':
      return ['rotinas.criar']
    case 'alterar_ajustes':
      return ['workspace.ajustes', ...autonomia(item.dados)]
    case 'convidar_pessoa':
      return ['pessoas.convidar']
    case 'alterar_pessoa':
    case 'remover_pessoa':
      return ['pessoas.gerenciar']
    case 'criar_cargo':
    case 'alterar_cargo':
    case 'apagar_cargo':
      return ['cargos.gerenciar']
    case 'criar_setor':
    case 'apagar_setor':
      return ['equipe.organizar']
    case 'alterar_setor':
      return ['equipe.organizar', ...autonomia(item.dados)]
    case 'alterar_cofre':
    case 'apagar_cofre':
      return ['cofre.gerenciar']
    case 'alterar_conexao':
    case 'apagar_conexao':
      return ['apps.conectar']
    case 'alterar_maquina':
    case 'apagar_maquina':
      return ['maquinas.gerenciar']
    case 'criar_canal':
      return ['canais.criar']
    case 'alterar_canal':
    case 'apagar_canal':
      return ['canais.gerenciar']
  }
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
      const problema = problemaDoNome(n)
      if (problema)
        throw new Error(
          `o nome "${n}" ${problema}. Use um nome curto de gente, como ${NOMES_DE_AGENTE.slice(0, 4).join(', ')}; o que ele faz vai em funcao`,
        )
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

/**
 * Nomes de agente são curtos e de gente, fáceis de chamar com @ e de lembrar (Seiva, Tutu, Max).
 * O que o agente faz vai na função, nunca no nome: "Dev SIM 1" é uma função com número.
 */
export const NOMES_DE_AGENTE = [
  'Seiva',
  'Tutu',
  'Max',
  'Nina',
  'Rui',
  'Bia',
  'Teo',
  'Lu',
  'Gabi',
  'Duda',
  'Caco',
  'Mel',
  'Juca',
  'Lara',
  'Otto',
  'Malu',
  'Iris',
  'Bento',
  'Zeca',
  'Pipo',
  'Cora',
  'Davi',
  'Nico',
  'Lola',
]

const PAPEIS =
  /\b(dev|devs|agente|bot|assistente|ia|ai|suporte|vendas|financeiro|marketing|backend|frontend|qa|helper|sim|projeto|time)\b/i

/** Por que um nome não serve para agente (ou null, se serve). */
export function problemaDoNome(nome: string): string | null {
  const n = nome.trim()
  if (/\d/.test(n)) return 'tem número'
  if (n.split(/\s+/).length > 2) return 'tem palavras demais'
  if (n.length > 14) return 'é comprido'
  if (PAPEIS.test(n)) return 'é uma função, não um nome'
  return null
}

/** Nomes livres para sugerir (os que o time ainda não usa). */
export function sugereNomes(usados: string[], quantos = 4): string[] {
  const ja = new Set(usados.map((u) => u.toLowerCase()))
  return NOMES_DE_AGENTE.filter((n) => !ja.has(n.toLowerCase())).slice(0, quantos)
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
  const campos = (d: object) =>
    Object.keys(d)
      .map((k) => NOME_CAMPO[k] ?? k)
      .join(', ')
  switch (item.tipo) {
    case 'criar_agente':
      return `Criar o agente ${item.dados.nome}${item.dados.funcao ? ` (${item.dados.funcao})` : ''}`
    case 'alterar_agente':
      return `Mudar ${campos(item.dados)} de ${nomeDoAgente(item.agenteId)}`
    case 'criar_rotina':
      return `Rotina "${item.dados.nome}" para ${nomeDoAgente(item.agenteId)} (${item.dados.quando})`
    case 'alterar_ajustes':
      return `Mudar ${campos(item.dados)} do workspace`
    case 'convidar_pessoa':
      return `Convidar ${item.dados.email} como ${item.dados.cargo}`
    case 'alterar_pessoa':
      return `Mudar ${campos(item.dados)} de ${item.alvo}`
    case 'remover_pessoa':
      return `Tirar ${item.alvo} do time`
    case 'criar_cargo':
      return `Criar o cargo ${item.dados.nome}`
    case 'alterar_cargo':
      return `Mudar ${campos(item.dados)} do cargo ${item.alvo}`
    case 'apagar_cargo':
      return `Apagar o cargo ${item.alvo}`
    case 'criar_setor':
      return `Criar o setor ${item.dados.nome}`
    case 'alterar_setor':
      return `Mudar ${campos(item.dados)} do setor ${item.alvo}`
    case 'apagar_setor':
      return `Apagar o setor ${item.alvo}`
    case 'alterar_cofre':
      return `Mudar ${campos(item.dados)} de ${item.alvo} no cofre`
    case 'apagar_cofre':
      return `Apagar ${item.alvo} do cofre (sem volta)`
    case 'alterar_conexao':
      return item.dados.ligada !== undefined && !item.dados.nome
        ? `${item.dados.ligada ? 'Ligar' : 'Desligar'} o app ${item.alvo}`
        : `Mudar ${campos(item.dados)} do app ${item.alvo}`
    case 'apagar_conexao':
      return `Desconectar o app ${item.alvo} (sem volta)`
    case 'alterar_maquina':
      return `Renomear a máquina ${item.alvo} para ${item.dados.nome}`
    case 'apagar_maquina':
      return `Apagar a máquina ${item.alvo} (sem volta)`
    case 'criar_canal':
      return `Criar o canal #${item.dados.nome}`
    case 'alterar_canal':
      return `Mudar ${campos(item.dados)} do canal #${item.alvo}`
    case 'apagar_canal':
      return `Apagar o canal #${item.alvo} e as mensagens dele (sem volta)`
  }
}

/** Uma linha do histórico, em minúsculas ("criou o cargo Vendas"). */
export function resumoDaMudanca(m: Pick<Mudanca, 'acao' | 'alvoTipo' | 'alvoNome' | 'depois'>): string {
  const campos = Object.keys(m.depois)
    .map((k) => NOME_CAMPO[k] ?? k)
    .join(', ')
  const alvo = `${NOME_ALVO[m.alvoTipo] ?? ''} ${m.alvoNome}`.trim()
  if (m.acao === 'criar') {
    if (m.alvoTipo === 'convite') return `convidou ${m.alvoNome}`
    return `criou ${alvo}`
  }
  if (m.acao === 'apagar') return m.alvoTipo === 'pessoa' ? `tirou ${m.alvoNome} do time` : `apagou ${alvo}`
  if (m.acao === 'desfazer') return `desfez ${campos} de ${m.alvoNome}`
  if (m.alvoTipo === 'workspace') return `mudou ${campos} do workspace`
  return `mudou ${campos} de ${m.alvoNome}`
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
  maquinaId: 'máquina',
  cargo: 'papel',
  cargos: 'cargos',
  setores: 'setores',
  escopo: 'o que vê',
  permissoes: 'permissões',
  descricao: 'descrição',
  substitutoId: 'substituto',
  agentes: 'quem pode usar',
  expiraEm: 'validade',
  entram: 'quem entra',
  saem: 'quem sai',
  ligada: 'ligada',
  email: 'e-mail',
}

const ids = (v: unknown, campo: string): Id[] => {
  if (!Array.isArray(v)) throw new Error(`${campo}: uma lista`)
  return [...new Set(v.map((x) => texto(x, 60, campo)))].slice(0, 200)
}

/** Limpa o que muda numa pessoa: cargo base (admin ou membro), cargos do time, setores e escopo. */
export function limpaDadosPessoa(d: Record<string, unknown>): DadosPessoa {
  const r: DadosPessoa = {}
  for (const [k, v] of Object.entries(d)) {
    if (v === undefined) continue
    if (k === 'cargo') {
      if (v !== 'admin' && v !== 'membro')
        throw new Error('papel: admin ou membro (dono só muda pela tela, por quem é dono)')
      r.cargo = v
    } else if (k === 'cargos') r.cargos = ids(v, 'cargos')
    else if (k === 'setores') r.setores = ids(v, 'setores')
    else if (k === 'escopo') {
      if (v !== null && !['tudo', 'setores', 'proprio'].includes(String(v)))
        throw new Error('o que vê: tudo, setores, proprio ou null (o padrão do workspace)')
      r.escopo = v as Escopo | null
    } else throw new Error(`o campo ${k} de uma pessoa não muda por aqui`)
  }
  return r
}

export function limpaDadosCargo(d: Record<string, unknown>): DadosCargo {
  const r: DadosCargo = {}
  for (const [k, v] of Object.entries(d)) {
    if (v === undefined) continue
    if (k === 'nome') {
      const n = texto(v, 40, 'nome')
      if (!n) throw new Error('nome vazio')
      if (['dono', 'admin', 'membro', 'todos'].includes(n.toLowerCase()))
        throw new Error(`${n} é um papel do sistema; escolha outro nome`)
      r.nome = n
    } else if (k === 'cor') {
      if (!(CORES_BROTO as readonly string[]).includes(String(v)))
        throw new Error(`cor: uma de ${CORES_BROTO.join(', ')}`)
      r.cor = String(v)
    } else if (k === 'descricao') r.descricao = texto(v, 200, 'descrição')
    else if (k === 'permissoes') {
      const lista = ids(v, 'permissões')
      const erradas = lista.filter((x) => !(TODAS_PERMISSOES as string[]).includes(x))
      if (erradas.length)
        throw new Error(
          `permissões desconhecidas: ${erradas.join(', ')}. Válidas: ${TODAS_PERMISSOES.join(', ')}`,
        )
      r.permissoes = lista as Permissao[]
    } else throw new Error(`o campo ${k} de um cargo não muda por aqui`)
  }
  return r
}

export function limpaDadosSetor(d: Record<string, unknown>): DadosSetor {
  const r: DadosSetor = {}
  for (const [k, v] of Object.entries(d)) {
    if (v === undefined) continue
    if (k === 'nome') {
      const n = texto(v, 40, 'nome')
      if (!n) throw new Error('nome vazio')
      r.nome = n
    } else if (k === 'cor') {
      if (!(CORES_BROTO as readonly string[]).includes(String(v)))
        throw new Error(`cor: uma de ${CORES_BROTO.join(', ')}`)
      r.cor = String(v)
    } else if (k === 'responsavelId' || k === 'substitutoId')
      r[k] = v === null || v === '' ? null : texto(v, 60, k)
    else if (k === 'autonomia') {
      const p = v as { modo?: unknown; regras?: unknown }
      if (!p || typeof p !== 'object') throw new Error('autonomia: {modo, regras}')
      if (p.modo !== null && p.modo !== undefined && !MODOS.includes(p.modo as ModoAutonomia))
        throw new Error(`modo: um de ${MODOS.join(', ')}, ou null para herdar`)
      r.autonomia = {
        ...('modo' in p ? { modo: (p.modo as ModoAutonomia | null) ?? null } : {}),
        ...(Array.isArray(p.regras) ? { regras: p.regras } : {}),
      } as Partial<PoliticaAutonomia>
    } else throw new Error(`o campo ${k} de um setor não muda por aqui`)
  }
  return r
}

/** Do cofre só muda o que não é segredo: o valor nunca passa pelo agente. */
export function limpaDadosCofre(d: Record<string, unknown>): DadosCofre {
  const r: DadosCofre = {}
  for (const [k, v] of Object.entries(d)) {
    if (v === undefined) continue
    if (k === 'nome') {
      const n = texto(v, 80, 'nome')
      if (!n) throw new Error('nome vazio')
      r.nome = n
    } else if (k === 'descricao') r.descricao = texto(v, 500, 'descrição')
    else if (k === 'agentes') r.agentes = v === null ? null : ids(v, 'agentes')
    else if (k === 'expiraEm') {
      if (v !== null && (typeof v !== 'number' || v < 0)) throw new Error('validade: data em ms ou null')
      r.expiraEm = v as number | null
    } else if (['valor', 'senha', 'token', 'usuario', 'site'].includes(k))
      throw new Error('o valor, o login e o site do cofre só mudam pela tela, por uma pessoa')
    else throw new Error(`o campo ${k} do cofre não muda por aqui`)
  }
  return r
}

/** Valor de um campo em texto curto, para antes/depois. */
export function valorLegivel(v: unknown): string {
  if (v === null || v === undefined) return '—'
  if (typeof v === 'boolean') return v ? 'sim' : 'não'
  if (typeof v === 'string') return v.length > 240 ? `${v.slice(0, 240)}…` : v || '—'
  return JSON.stringify(v).slice(0, 240)
}

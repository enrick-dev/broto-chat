/**
 * Equipe e governança: setores, hierarquia, cargos próprios, permissões, exceções por canal e
 * limites de gasto por pessoa. Só tipos e regras puras: o servidor e a demo usam as mesmas.
 */
import type { PoliticaAutonomia } from './autonomia'
import type { Agente, Cargo, Execucao, Id } from './index'
import type { Escopo } from './visibilidade'

// ---- permissões

export type Permissao =
  | 'conversas.enviar'
  | 'canais.criar'
  | 'canais.gerenciar'
  | 'agentes.conversar'
  | 'agentes.criar'
  | 'agentes.editar'
  | 'agentes.aprovar'
  | 'autonomia.gerenciar'
  | 'rotinas.criar'
  | 'equipe.organizar'
  | 'equipe.ver_tudo'
  | 'apps.conectar'
  | 'maquinas.gerenciar'
  | 'cofre.gerenciar'
  | 'chaves.ia'
  | 'wiki.editar'
  | 'memoria.revisar'
  | 'pessoas.convidar'
  | 'pessoas.gerenciar'
  | 'cargos.gerenciar'
  | 'custos.ver'
  | 'auditoria.ver'
  | 'workspace.ajustes'

export interface InfoPermissao {
  id: Permissao
  titulo: string
  descricao: string
}

export const GRUPOS_PERMISSOES: { titulo: string; itens: InfoPermissao[] }[] = [
  {
    titulo: 'Conversas',
    itens: [
      { id: 'conversas.enviar', titulo: 'Mandar mensagens', descricao: 'Escrever e responder nas conversas' },
      { id: 'canais.criar', titulo: 'Criar canais', descricao: 'Abrir canais novos para o time' },
      {
        id: 'canais.gerenciar',
        titulo: 'Organizar canais',
        descricao: 'Renomear, apagar e mudar quem pode o quê em qualquer canal',
      },
    ],
  },
  {
    titulo: 'Agentes',
    itens: [
      {
        id: 'agentes.conversar',
        titulo: 'Conversar com agentes',
        descricao: 'Pedir coisas e chamar agentes',
      },
      { id: 'agentes.criar', titulo: 'Criar agentes', descricao: 'Quem cria vira o responsável' },
      {
        id: 'autonomia.gerenciar',
        titulo: 'Mudar a autonomia',
        descricao: 'Quanto cada setor e agente age sem pedir ok (dentro do teto do workspace)',
      },
      {
        id: 'agentes.editar',
        titulo: 'Editar qualquer agente',
        descricao: 'O responsável sempre edita os dele; isto vale para todos',
      },
      {
        id: 'agentes.aprovar',
        titulo: 'Aprovar ações de qualquer agente',
        descricao: 'O responsável sempre aprova as dos dele',
      },
      {
        id: 'rotinas.criar',
        titulo: 'Criar tarefas e rotinas',
        descricao: 'Dar trabalho e agendar os agentes',
      },
      {
        id: 'equipe.organizar',
        titulo: 'Organizar a equipe',
        descricao: 'Setores, responsáveis e a quem cada agente responde',
      },
      {
        id: 'equipe.ver_tudo',
        titulo: 'Ver todo o time',
        descricao: 'Todos os setores e agentes, mesmo com o escopo restrito',
      },
    ],
  },
  {
    titulo: 'Apps e máquinas',
    itens: [
      { id: 'apps.conectar', titulo: 'Conectar apps', descricao: 'Ligar e desligar apps e servidores MCP' },
      {
        id: 'maquinas.gerenciar',
        titulo: 'Máquinas',
        descricao: 'Criar, ligar e apagar as máquinas dos agentes',
      },
      { id: 'cofre.gerenciar', titulo: 'Cofre', descricao: 'Guardar e trocar logins e chaves' },
      { id: 'chaves.ia', titulo: 'Chaves de IA', descricao: 'Trocar as chaves dos provedores de IA' },
    ],
  },
  {
    titulo: 'Wiki e memória',
    itens: [
      { id: 'wiki.editar', titulo: 'Editar a wiki', descricao: 'Criar e mudar páginas do time' },
      {
        id: 'memoria.revisar',
        titulo: 'Revisar o que os agentes aprendem',
        descricao: 'Aceitar, editar e apagar memórias',
      },
    ],
  },
  {
    titulo: 'Workspace',
    itens: [
      { id: 'pessoas.convidar', titulo: 'Convidar pessoas', descricao: 'Mandar e cancelar convites' },
      {
        id: 'pessoas.gerenciar',
        titulo: 'Gerenciar pessoas',
        descricao: 'Tirar pessoas do time e dar cargos',
      },
      {
        id: 'cargos.gerenciar',
        titulo: 'Criar e editar cargos',
        descricao: 'Só dá o que a própria pessoa tem',
      },
      { id: 'custos.ver', titulo: 'Ver gastos de todos', descricao: 'Uso e custo por pessoa e por agente' },
      { id: 'auditoria.ver', titulo: 'Ver a auditoria', descricao: 'Tudo o que pessoas e agentes fizeram' },
      {
        id: 'workspace.ajustes',
        titulo: 'Ajustes do workspace',
        descricao: 'Nome, autonomia do workspace, SSO, limites e exportação',
      },
    ],
  },
]

export const PERMISSOES: InfoPermissao[] = GRUPOS_PERMISSOES.flatMap((g) => g.itens)
export const TODAS_PERMISSOES = PERMISSOES.map((p) => p.id)

/** O que todo membro pode, até alguém mudar (o cargo base "Todos"). */
export const PERMISSOES_TODOS_PADRAO: Permissao[] = [
  'conversas.enviar',
  'canais.criar',
  'agentes.conversar',
  'agentes.criar',
  'rotinas.criar',
  'wiki.editar',
  'memoria.revisar',
]

/** Um cargo criado pelo time (Vendas, Financeiro…): soma permissões ao cargo base. */
export interface CargoTime {
  id: Id
  workspaceId: Id
  nome: string
  cor: string
  descricao: string
  permissoes: Permissao[]
  criadoEm: number
}

export interface MembroEquipe {
  id: Id
  nome: string
  email: string
  cargo: Cargo
  /** cargos próprios do time */
  cargos: Id[]
  /** setores de que a pessoa faz parte (vê o que é deles no escopo "setores") */
  setores: Id[]
  /** o que a pessoa vê; null: o padrão do workspace */
  escopo: Escopo | null
}

/** Contexto para decidir o que alguém pode. */
export interface ContextoPermissao {
  cargo: Cargo
  cargos: Id[]
  todos: Permissao[]
  cargosTime: CargoTime[]
}

/** Tudo o que a pessoa pode, somando o cargo base e os cargos do time. */
export function permissoesDe(c: ContextoPermissao): Set<Permissao> {
  if (c.cargo === 'dono' || c.cargo === 'admin') return new Set(TODAS_PERMISSOES)
  const s = new Set<Permissao>(c.todos)
  for (const id of c.cargos) for (const p of c.cargosTime.find((x) => x.id === id)?.permissoes ?? []) s.add(p)
  return s
}

// ---- exceções por canal

export type AcaoCanal = 'enviar' | 'chamar' | 'gerenciar'
export type ValorExcecao = 'permitir' | 'negar'

/** alvo: "todos", "cargo:<id>" (cargo do time ou admin/membro) ou "pessoa:<id>" */
export interface ExcecaoCanal {
  alvo: string
  enviar?: ValorExcecao
  chamar?: ValorExcecao
  gerenciar?: ValorExcecao
}

export const ACOES_CANAL: { id: AcaoCanal; titulo: string; descricao: string; padrao: Permissao }[] = [
  {
    id: 'enviar',
    titulo: 'Mandar mensagens',
    descricao: 'Escrever e responder aqui',
    padrao: 'conversas.enviar',
  },
  {
    id: 'chamar',
    titulo: 'Chamar agentes',
    descricao: 'Pedir algo aos agentes deste canal',
    padrao: 'agentes.conversar',
  },
  {
    id: 'gerenciar',
    titulo: 'Gerenciar o canal',
    descricao: 'Nome, membros, apagar e estas permissões',
    padrao: 'canais.gerenciar',
  },
]

/**
 * Decide uma ação num canal: exceção da pessoa > exceções dos cargos dela (permitir ganha) >
 * exceção de "todos" > o que os cargos dizem. Dono sempre pode.
 */
export function podeNoCanal(
  acao: AcaoCanal,
  pessoaId: Id,
  c: ContextoPermissao,
  excecoes: ExcecaoCanal[],
): { pode: boolean; por: 'dono' | 'pessoa' | 'cargo' | 'todos' | 'padrao' } {
  if (c.cargo === 'dono') return { pode: true, por: 'dono' }
  const da = (alvo: string) => excecoes.find((e) => e.alvo === alvo)?.[acao]
  const pessoa = da(`pessoa:${pessoaId}`)
  if (pessoa) return { pode: pessoa === 'permitir', por: 'pessoa' }
  const dosCargos = [`cargo:${c.cargo}`, ...c.cargos.map((id) => `cargo:${id}`)].map(da).filter(Boolean)
  if (dosCargos.length) return { pode: dosCargos.includes('permitir'), por: 'cargo' }
  const todos = da('todos')
  if (todos) return { pode: todos === 'permitir', por: 'todos' }
  const padrao = ACOES_CANAL.find((a) => a.id === acao)?.padrao as Permissao
  return { pode: permissoesDe(c).has(padrao), por: 'padrao' }
}

// ---- setores e hierarquia

export interface Setor {
  id: Id
  workspaceId: Id
  nome: string
  /** cor do Broto (ouro, violet…) */
  cor: string
  /** pessoa que cuida do setor */
  responsavelId: Id | null
  /** pessoa que cobre quando o responsável sai */
  substitutoId: Id | null
  /** agente a quem os agentes do setor respondem */
  supervisorId: Id | null
  /** modo e regras de autonomia do setor; o que não define, herda do workspace */
  autonomia: PoliticaAutonomia
  ordem: number
  criadoEm: number
}

/** Quem cuida do agente: o responsável dele, senão quem lidera o setor, senão ninguém. */
export function quemCuida(a: Pick<Agente, 'responsavelId' | 'setorId'>, setores: Setor[]): Id | null {
  if (a.responsavelId) return a.responsavelId
  return setores.find((s) => s.id === a.setorId)?.responsavelId ?? null
}

/**
 * Quem pode decidir os pedidos de ok de um agente: o responsável, quem lidera ou cobre o setor
 * e quem tem "aprovar ações de qualquer agente".
 */
export function podeAprovar(
  pessoaId: Id,
  a: Pick<Agente, 'responsavelId' | 'setorId'>,
  setores: Setor[],
  perms: Set<Permissao>,
): boolean {
  if (perms.has('agentes.aprovar')) return true
  if (a.responsavelId === pessoaId) return true
  const s = setores.find((x) => x.id === a.setorId)
  return !!s && (s.responsavelId === pessoaId || s.substitutoId === pessoaId)
}

/** Para quem vai o aviso de um pedido de ok: os responsáveis do agente; sem nenhum, null (todos). */
export function destinoDoPedido(a: Pick<Agente, 'responsavelId' | 'setorId'>, setores: Setor[]): Id[] | null {
  const s = setores.find((x) => x.id === a.setorId)
  const ids = [a.responsavelId, s?.responsavelId, s?.substitutoId].filter((x): x is Id => !!x)
  return ids.length ? [...new Set(ids)] : null
}

/** Quem gerencia o agente (muda setor, responsável, a quem responde): responsável ou permissão. */
export const gerenciaAgente = (pessoaId: Id, a: Pick<Agente, 'responsavelId'>, perms: Set<Permissao>) =>
  a.responsavelId === pessoaId || perms.has('agentes.editar') || perms.has('equipe.organizar')

/** Ninguém pode responder a si mesmo nem fechar um ciclo (A → B → A). */
export function criaCiclo(agenteId: Id, respondeA: Id | null, agentes: Pick<Agente, 'id' | 'respondeA'>[]) {
  let atual = respondeA
  const vistos = new Set<Id>()
  while (atual) {
    if (atual === agenteId) return true
    if (vistos.has(atual)) return false
    vistos.add(atual)
    atual = agentes.find((x) => x.id === atual)?.respondeA ?? null
  }
  return false
}

/** Quem pode falar com o agente: todo o time, ou só cargos e pessoas escolhidos. */
export interface QuemFala {
  todos: boolean
  cargos: string[]
  pessoas: Id[]
}

export const QUEM_FALA_PADRAO: QuemFala = { todos: true, cargos: [], pessoas: [] }

export function podeFalar(
  pessoaId: Id,
  a: Pick<Agente, 'responsavelId' | 'quemFala'>,
  c: ContextoPermissao,
): boolean {
  if (c.cargo === 'dono' || c.cargo === 'admin') return true
  if (!permissoesDe(c).has('agentes.conversar')) return false
  if (a.responsavelId === pessoaId) return true
  const q = a.quemFala ?? QUEM_FALA_PADRAO
  if (q.todos) return true
  if (q.pessoas.includes(pessoaId)) return true
  return [c.cargo, ...c.cargos].some((x) => q.cargos.includes(x))
}

// ---- limites por pessoa

export interface LimitesPessoa {
  /** US$ por pessoa no mês; null: sem limite */
  padrao: number | null
  /** por cargo (admin, membro ou id de cargo do time); ausente: usa o padrão */
  porCargo: Record<string, number | null>
  /** por pessoa; ausente: usa o cargo ou o padrão */
  porPessoa: Record<Id, number | null>
  /** ao chegar no limite: parar trabalho novo ou só avisar */
  noLimite: 'parar' | 'avisar'
  /** avisar a pessoa (e quem cuida dos custos) aos 80% */
  aviso80: boolean
}

export const LIMITES_PADRAO: LimitesPessoa = {
  padrao: null,
  porCargo: {},
  porPessoa: {},
  noLimite: 'parar',
  aviso80: true,
}

/** O limite que vale para a pessoa e de onde vem. Entre cargos, o mais generoso. */
export function limiteDe(
  m: Pick<MembroEquipe, 'id' | 'cargo' | 'cargos'>,
  l: LimitesPessoa,
): { valor: number | null; origem: 'pessoa' | 'cargo' | 'padrao' | 'dono' } {
  if (m.cargo === 'dono') return { valor: null, origem: 'dono' }
  if (m.id in l.porPessoa) return { valor: l.porPessoa[m.id] ?? null, origem: 'pessoa' }
  const chaves = [m.cargo, ...m.cargos].filter((k) => k in l.porCargo)
  if (chaves.length) {
    const vals = chaves.map((k) => l.porCargo[k] ?? null)
    return { valor: vals.includes(null) ? null : Math.max(...(vals as number[])), origem: 'cargo' }
  }
  return { valor: l.padrao, origem: 'padrao' }
}

// ---- uso por pessoa

export interface UsoPessoa {
  pessoaId: Id
  pedidos: number
  gasto: number
  /** agentes mais usados, do mais para o menos */
  agentes: { agenteId: Id; pedidos: number }[]
}

/** Soma pedidos e gasto por pessoa. Pedidos de rotinas contam para quem cuida do agente. */
export function somaUsoPorPessoa(
  execs: Pick<Execucao, 'agenteId' | 'pessoaId' | 'tokensEntrada' | 'tokensSaida'>[],
  preco: (agenteId: Id, entrada: number, saida: number) => number,
  dono: (agenteId: Id) => Id | null,
): UsoPessoa[] {
  const por = new Map<Id, UsoPessoa & { conta: Map<Id, number> }>()
  for (const e of execs) {
    const p = e.pessoaId ?? dono(e.agenteId)
    if (!p) continue
    let u = por.get(p)
    if (!u) {
      u = { pessoaId: p, pedidos: 0, gasto: 0, agentes: [], conta: new Map() }
      por.set(p, u)
    }
    u.pedidos++
    u.gasto += preco(e.agenteId, e.tokensEntrada, e.tokensSaida)
    u.conta.set(e.agenteId, (u.conta.get(e.agenteId) ?? 0) + 1)
  }
  return [...por.values()].map(({ conta, ...u }) => ({
    ...u,
    agentes: [...conta.entries()]
      .map(([agenteId, pedidos]) => ({ agenteId, pedidos }))
      .sort((a, b) => b.pedidos - a.pedidos),
  }))
}

/** Começo do mês atual (horário local do servidor). */
export function inicioDoMes(t = Date.now()) {
  const d = new Date(t)
  d.setDate(1)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

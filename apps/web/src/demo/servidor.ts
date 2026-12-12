import {
  ACESSOS_PADRAO,
  type Acesso,
  type Agente,
  AJUSTES_PADRAO,
  type Aprovacao,
  type Aviso,
  aplicaModelo,
  CATALOGO_APPS,
  type CargoTime,
  type Conexao,
  type Conversa,
  type Convite,
  categoriaDe,
  confereSensivel,
  criaCiclo,
  custo,
  DELEGACAO_ABERTA,
  type Delegacao,
  decide as decideAutonomia,
  deMarkdown,
  deSkillMd,
  type Entrega,
  type Escopo,
  type EstadoTela,
  type Evento,
  type Execucao,
  type FerramentaApp,
  GRUPOS_FERRAMENTAS,
  HABILIDADES_PRONTAS,
  type Habilidade,
  type ItemCofre,
  type ItemGestao,
  inicioDoMes,
  limiteDe,
  type Maquina,
  type Memoria,
  type Mensagem,
  type Mudanca,
  mesmaLembranca,
  montaCaixa,
  type Ordem,
  type PaginaWiki,
  type Parte,
  type Participante,
  type Passo,
  POLITICA_VAZIA,
  PREFERENCIAS_PADRAO,
  PROVEDORES,
  type Preferencias,
  type Proposta,
  paraMarkdown,
  pontuaNota,
  QUEM_FALA_PADRAO,
  REGRAS_CEREBRO_PADRAO,
  type Risco,
  type Rotina,
  type Sessao,
  type Setor,
  SSO_PADRAO,
  saudeDo,
  somaUsoPorPessoa,
  type Tarefa,
  TODAS_PERMISSOES,
  trechoDe,
  verificaPorRegras,
  type Workspace,
} from '@broto/tipos'
import { descreve, proxima, valida } from '@broto/tipos/cron'

/**
 * Servidor de demonstração: a mesma API do apps/server, em memória, dentro do navegador.
 * Os agentes seguem roteiros por palavra-chave (com passos, aprovações, entregas, tarefas e
 * retornos), para a página funcionar inteira sem rede.
 */

// ---- tempo e ids

const MIN = 60_000
const HORA = 60 * MIN
const DIA = 24 * HORA
const agora = () => Date.now()
const espera = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
let seq = 0
const novoId = (p: string) => `${p}${(++seq).toString(36)}${Math.random().toString(36).slice(2, 6)}`

class ErroPedido extends Error {
  constructor(
    readonly status: number,
    msg: string,
    /** campos a mais no corpo do erro (ex.: precisaCodigo) */
    readonly extra: Record<string, unknown> = {},
  ) {
    super(msg)
  }
}

/** Na demonstração qualquer código de 6 números serve; sem código, pede como o servidor (#597). */
function codigoDemo(codigo: unknown) {
  const c = String(codigo ?? '').replace(/\s/g, '')
  if (!c) throw new ErroPedido(401, 'Digite o código do seu app autenticador.', { precisaCodigo: true })
  if (!/^\d{6}$/.test(c))
    throw new ErroPedido(401, 'Esse código não confere. Use o mais recente.', { precisaCodigo: true })
}

// ---- estado

interface PessoaD {
  id: string
  nome: string
  email: string
  cargo: 'dono' | 'admin' | 'membro'
  /** cargos do time */
  cargos: string[]
  /** setores de que faz parte e o que vê (null: o padrão do workspace) */
  setores?: string[]
  escopo?: Escopo | null
  foto?: string | null
  idioma?: 'pt-BR' | 'en' | 'es'
  doisFatores?: boolean
  criadoEm: number
}

const eu: PessoaD = {
  id: 'p-enrick',
  nome: 'Enrick Santos',
  email: 'enrick@broto.chat',
  cargo: 'dono',
  cargos: [],
  criadoEm: agora() - 40 * DIA,
}
const pessoas: PessoaD[] = [
  eu,
  {
    id: 'p-marina',
    nome: 'Marina Costa',
    email: 'marina@broto.chat',
    cargo: 'admin',
    cargos: [],
    criadoEm: agora() - 30 * DIA,
  },
  {
    id: 'p-caio',
    nome: 'Caio Lima',
    email: 'caio@broto.chat',
    cargo: 'membro',
    cargos: ['ct-lider'],
    criadoEm: agora() - 12 * DIA,
  },
  {
    id: 'p-julia',
    nome: 'Júseiva Reis',
    email: 'julia@broto.chat',
    cargo: 'membro',
    cargos: ['ct-vendas'],
    criadoEm: agora() - 8 * DIA,
  },
]
const membrosDemo = () =>
  pessoas.map(({ id, nome, email, cargo, cargos, setores: s, escopo }) => ({
    id,
    nome,
    email,
    cargo,
    cargos,
    setores: s ?? [],
    escopo: escopo ?? null,
  }))
let scimToken: { criadoEm: number; usadoEm: number | null } | null = null
let ssoSegredo = false
let logado = true
let preferencias: Preferencias = structuredClone(PREFERENCIAS_PADRAO)
const convites: Convite[] = []
const sessoesDemo: Sessao[] = [
  {
    id: 's-este',
    tipo: 'navegador',
    nome: 'Este navegador',
    criadoEm: agora() - 3 * DIA,
    usadoEm: agora(),
    expiraEm: agora() + 27 * DIA,
    atual: true,
  },
  {
    id: 's-celular',
    tipo: 'navegador',
    nome: 'Safari no iOS',
    criadoEm: agora() - 9 * DIA,
    usadoEm: agora() - 20 * HORA,
    expiraEm: agora() + 21 * DIA,
    atual: false,
  },
]

const ws: Workspace = {
  id: 'broto',
  nome: 'Time Broto',
  criadoEm: agora() - 40 * DIA,
  ajustes: { ...AJUSTES_PADRAO },
}

const agentes: Agente[] = []
const setores: Setor[] = []
const cargosTime: CargoTime[] = [
  {
    id: 'ct-lider',
    workspaceId: 'broto',
    nome: 'Líder de área',
    cor: 'violet',
    descricao: 'Organiza a equipe e aprova o trabalho dos agentes da área',
    permissoes: ['equipe.organizar', 'agentes.aprovar', 'custos.ver'],
    criadoEm: agora() - 20 * DIA,
  },
  {
    id: 'ct-vendas',
    workspaceId: 'broto',
    nome: 'Vendas',
    cor: 'orange',
    descricao: 'Fala com os agentes de vendas e conecta o CRM',
    permissoes: ['apps.conectar'],
    criadoEm: agora() - 8 * DIA,
  },
]
const conversas: (Conversa & { lidaEm: number })[] = []
const participantes = new Map<string, Participante[]>()
const mensagens: Mensagem[] = []
const execucoes: Execucao[] = []
const delegacoes: Delegacao[] = []
const aprovacoes: Aprovacao[] = []
const mudancasDemo: Mudanca[] = []
const propostasDemo: Proposta[] = []

/** A mesma gestão do motor, em memória: aplica um item e guarda antes e depois no histórico. */
function aplicaDemo(
  item: ItemGestao,
  autor: { tipo: 'pessoa' | 'agente'; id: string },
  propostaId: string | null,
  motivo = '',
) {
  const base = {
    id: novoId('mu'),
    workspaceId: ws.id,
    autorTipo: autor.tipo,
    autorId: autor.id,
    emNomeDe: eu.id,
    execucaoId: null,
    propostaId,
    motivo,
    desfeitaEm: null,
    desfeitaPor: null,
    criadoEm: agora(),
  }
  let m: Mudanca
  if (item.tipo === 'criar_agente') {
    const { autonomia, ...resto } = item.dados
    const a = criaAgente({ ...resto, responsavelId: eu.id })
    if (autonomia) a.autonomia = { ...a.autonomia, ...autonomia }
    avisa({ tipo: 'agente', agente: a })
    m = {
      ...base,
      alvoTipo: 'agente',
      alvoId: a.id,
      alvoNome: a.nome,
      acao: 'criar',
      antes: null,
      depois: item.dados,
    }
  } else if (item.tipo === 'alterar_agente') {
    const a = agente(item.agenteId)
    if (!a) throw new ErroPedido(404, 'Agente não encontrado.')
    const d: Record<string, unknown> = { ...item.dados }
    if (item.dados.autonomia) d.autonomia = { ...a.autonomia, ...item.dados.autonomia }
    const antes = Object.fromEntries(Object.keys(d).map((k) => [k, a[k as keyof Agente]]))
    Object.assign(a, d)
    avisa({ tipo: 'agente', agente: a })
    m = { ...base, alvoTipo: 'agente', alvoId: a.id, alvoNome: a.nome, acao: 'alterar', antes, depois: d }
  } else if (item.tipo === 'alterar_ajustes') {
    const antes = Object.fromEntries(
      Object.keys(item.dados).map((k) => [k, ws.ajustes[k as keyof typeof ws.ajustes]]),
    )
    Object.assign(ws.ajustes, item.dados)
    m = {
      ...base,
      alvoTipo: 'workspace',
      alvoId: ws.id,
      alvoNome: ws.nome,
      acao: 'alterar',
      antes,
      depois: item.dados,
    }
  } else if (item.tipo === 'criar_rotina') {
    const r = criaRotina({ agenteId: item.agenteId, ...item.dados })
    avisa({ tipo: 'rotina', rotina: r })
    m = {
      ...base,
      alvoTipo: 'rotina',
      alvoId: r.id,
      alvoNome: r.nome,
      acao: 'criar',
      antes: null,
      depois: item.dados,
    }
  } else m = aplicaEquipeDemo(item, base)
  mudancasDemo.unshift(m)
  avisa({ tipo: 'mudanca', mudanca: m })
  return m
}

/** Desfaz uma mudança de pessoas, cargos, setores ou apps na demonstração. */
function desfazEquipeDemo(mu: Mudanca) {
  const tira = <T extends { id: string }>(l: T[]) => {
    const i = l.findIndex((x) => x.id === mu.alvoId)
    if (i >= 0) l.splice(i, 1)
  }
  if (mu.alvoTipo === 'convite') tira(convites)
  else if (mu.alvoTipo === 'pessoa') Object.assign(pessoas.find((x) => x.id === mu.alvoId) ?? {}, mu.antes)
  else if (mu.alvoTipo === 'cargo') {
    if (mu.acao === 'criar') tira(cargosTime)
    else Object.assign(cargosTime.find((x) => x.id === mu.alvoId) ?? {}, mu.antes)
  } else if (mu.alvoTipo === 'setor') {
    if (mu.acao === 'criar') tira(setores)
    else Object.assign(setores.find((x) => x.id === mu.alvoId) ?? {}, mu.antes)
  } else if (mu.alvoTipo === 'conexao') {
    const cx = conexoes.find((x) => x.id === mu.alvoId)
    if (cx && mu.antes) {
      if (typeof mu.antes.nome === 'string') cx.nome = mu.antes.nome
      if (typeof mu.antes.ligada === 'boolean') cx.estado = mu.antes.ligada ? 'ligada' : 'desligada'
      avisa({ tipo: 'conexao', conexao: cx })
    }
  } else throw new ErroPedido(409, 'Na demonstração isto só vale na versão instalada.')
  avisa({ tipo: 'membros' })
}

/** Pessoas, cargos, setores e apps na demonstração (o resto só na versão instalada). */
function aplicaEquipeDemo(
  item: ItemGestao,
  base: Omit<Mudanca, 'alvoTipo' | 'alvoId' | 'alvoNome' | 'acao' | 'antes' | 'depois'>,
): Mudanca {
  const so = (o: object, ks: string[]) =>
    Object.fromEntries(ks.map((k) => [k, (o as Record<string, unknown>)[k]]))
  if (item.tipo === 'convidar_pessoa') {
    const cv: Convite = {
      id: novoId('cv'),
      workspaceId: ws.id,
      email: item.dados.email,
      cargo: item.dados.cargo,
      token: novoId('t'),
      criadoPor: eu.id,
      criadoEm: agora(),
      aceitoEm: null,
    }
    convites.unshift(cv)
    avisa({ tipo: 'membros' })
    return {
      ...base,
      alvoTipo: 'convite',
      alvoId: cv.id,
      alvoNome: cv.email,
      acao: 'criar',
      antes: null,
      depois: { ...item.dados },
    }
  }
  if (item.tipo === 'alterar_pessoa') {
    const pe = pessoas.find((x) => x.id === item.pessoaId)
    if (!pe) throw new ErroPedido(404, 'Pessoa não encontrada.')
    const antes = so({ ...pe, setores: pe.setores ?? [], escopo: pe.escopo ?? null }, Object.keys(item.dados))
    Object.assign(pe, item.dados)
    avisa({ tipo: 'membros' })
    return {
      ...base,
      alvoTipo: 'pessoa',
      alvoId: pe.id,
      alvoNome: pe.nome,
      acao: 'alterar',
      antes,
      depois: { ...item.dados },
    }
  }
  if (item.tipo === 'criar_cargo') {
    const ct: CargoTime = {
      id: novoId('ct'),
      workspaceId: ws.id,
      nome: item.dados.nome,
      cor: item.dados.cor ?? 'bleu',
      descricao: item.dados.descricao ?? '',
      permissoes: item.dados.permissoes ?? [],
      criadoEm: agora(),
    }
    cargosTime.push(ct)
    avisa({ tipo: 'cargoTime', cargo: ct })
    return {
      ...base,
      alvoTipo: 'cargo',
      alvoId: ct.id,
      alvoNome: ct.nome,
      acao: 'criar',
      antes: null,
      depois: { ...item.dados },
    }
  }
  if (item.tipo === 'alterar_cargo') {
    const ct = cargosTime.find((x) => x.id === item.cargoId)
    if (!ct) throw new ErroPedido(404, 'Cargo não encontrado.')
    const antes = so(ct, Object.keys(item.dados))
    Object.assign(ct, item.dados)
    avisa({ tipo: 'cargoTime', cargo: ct })
    return {
      ...base,
      alvoTipo: 'cargo',
      alvoId: ct.id,
      alvoNome: ct.nome,
      acao: 'alterar',
      antes,
      depois: { ...item.dados },
    }
  }
  if (item.tipo === 'criar_setor') {
    const st: Setor = {
      id: novoId('se'),
      workspaceId: ws.id,
      nome: item.dados.nome,
      cor: item.dados.cor ?? 'ouro',
      responsavelId: item.dados.responsavelId ?? eu.id,
      substitutoId: item.dados.substitutoId ?? null,
      supervisorId: null,
      autonomia: { modo: null, regras: [], temporario: null },
      ordem: setores.length,
      criadoEm: agora(),
    }
    setores.push(st)
    avisa({ tipo: 'setor', setor: st })
    return {
      ...base,
      alvoTipo: 'setor',
      alvoId: st.id,
      alvoNome: st.nome,
      acao: 'criar',
      antes: null,
      depois: { ...item.dados },
    }
  }
  if (item.tipo === 'alterar_conexao') {
    const cx = conexoes.find((x) => x.id === item.conexaoId)
    if (!cx) throw new ErroPedido(404, 'App não encontrado.')
    const antes = {
      ...(item.dados.nome ? { nome: cx.nome } : {}),
      ...(item.dados.ligada !== undefined ? { ligada: cx.estado !== 'desligada' } : {}),
    }
    if (item.dados.nome) cx.nome = item.dados.nome
    if (item.dados.ligada !== undefined) cx.estado = item.dados.ligada ? 'ligada' : 'desligada'
    avisa({ tipo: 'conexao', conexao: cx })
    return {
      ...base,
      alvoTipo: 'conexao',
      alvoId: cx.id,
      alvoNome: cx.nome,
      acao: 'alterar',
      antes,
      depois: { ...item.dados },
    }
  }
  throw new ErroPedido(409, 'Na demonstração isto só vale na versão instalada.')
}
const tarefas: Tarefa[] = []
const rotinas: Rotina[] = []
const entregas: Entrega[] = []
const eventos: Evento[] = []
/** o "computador" de cada agente: caminho → conteúdo */
const discos = new Map<string, Map<string, string>>()
const memorias: Memoria[] = []
const habilidades: Habilidade[] = []
const segredos = new Set(['ANTHROPIC_API_KEY'])
const conexoes: Conexao[] = []
const caixaEstado = { vistaEm: agora() - 5 * HORA, arquivadas: [] as string[] }

/** Ferramentas de exemplo de cada app (na demonstração não há servidor MCP de verdade). */
const f = (nome: string, titulo: string, soLeitura: boolean, destrutiva = false): FerramentaApp => ({
  nome,
  titulo,
  descricao: titulo,
  parametros: { type: 'object', properties: {} },
  soLeitura,
  destrutiva,
})
const FERRAMENTAS_DEMO: Record<string, FerramentaApp[]> = {
  github: [
    f('search_issues', 'Buscar issues', true),
    f('get_pull_request', 'Ler pull request', true),
    f('list_commits', 'Listar commits', true),
    f('create_issue', 'Criar issue', false),
    f('add_issue_comment', 'Comentar na issue', false),
    f('merge_pull_request', 'Fazer merge do pull request', false, true),
  ],
  slack: [
    f('slack_search_public', 'Buscar mensagens', true),
    f('slack_read_channel', 'Ler canal', true),
    f('slack_read_thread', 'Ler thread', true),
    f('slack_send_message', 'Mandar mensagem', false),
    f('slack_add_reaction', 'Reagir', false),
  ],
  notion: [
    f('notion-search', 'Buscar no Notion', true),
    f('notion-fetch', 'Ler página', true),
    f('notion-create-pages', 'Criar página', false),
    f('notion-update-page', 'Editar página', false),
  ],
  linear: [f('list_issues', 'Listar issues', true), f('create_issue', 'Criar issue', false)],
  atlassian: [
    f('searchJiraIssuesUsingJql', 'Buscar no Jira', true),
    f('createJiraIssue', 'Criar issue', false),
  ],
  asana: [f('asana_search_tasks', 'Buscar tarefas', true), f('asana_create_task', 'Criar tarefa', false)],
  sentry: [f('search_issues', 'Buscar erros', true), f('get_issue_details', 'Ler erro', true)],
  context7: [
    f('resolve-library-id', 'Achar biblioteca', true),
    f('get-library-docs', 'Ler documentação', true),
  ],
  playwright: [
    f('browser_navigate', 'Abrir página', false),
    f('browser_snapshot', 'Ler a página', true),
    f('browser_click', 'Clicar', false),
    f('browser_type', 'Digitar', false),
  ],
  arquivos: [
    f('list_directory', 'Listar pasta', true),
    f('read_text_file', 'Ler arquivo', true),
    f('write_file', 'Escrever arquivo', false),
  ],
  mcp: [f('consultar', 'Consultar', true), f('registrar', 'Registrar', false)],
}

function criaConexao(app: string, d: Partial<Conexao> = {}): Conexao {
  const m = CATALOGO_APPS.find((x) => x.id === app)
  const nome = d.nome ?? m?.nome ?? 'App'
  const base = (app === 'mcp' ? nome : app)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 24)
  let slug = base || 'app'
  for (let i = 2; conexoes.some((c) => c.slug === slug); i++) slug = `${base}${i}`
  const c: Conexao = {
    id: novoId('cx'),
    workspaceId: ws.id,
    app,
    nome,
    slug,
    transporte: m?.transporte ?? 'http',
    url: m?.url ?? '',
    args: m?.args ?? [],
    autenticacao: m?.autenticacao ?? 'nenhuma',
    estado: 'ligada',
    erro: null,
    ferramentas: FERRAMENTAS_DEMO[app] ?? FERRAMENTAS_DEMO.mcp ?? [],
    criadoEm: agora(),
    atualizadoEm: agora(),
    ...d,
  }
  conexoes.push(c)
  return c
}

const conexaoDoApp = (a: Agente, app: string) =>
  conexoes.find(
    (c) => c.app === app && c.estado === 'ligada' && (a.acessos[`app:${c.id}`] ?? 'nenhum') !== 'nenhum',
  )

// ---- tempo real

const ouvintes = new Set<(a: Aviso) => void>()
const avisa = (a: Aviso) => {
  for (const o of ouvintes) o(structuredClone(a))
}

/** EventSource de mentira: entrega os avisos do servidor em memória. */
export class FonteDemo {
  onerror: ((e: Event) => void) | null = null
  private ls = new Map<string, Set<(e: MessageEvent) => void>>()
  private ouvinte = (a: Aviso) => this.dispara('aviso', a)
  constructor(_url: string) {
    ouvintes.add(this.ouvinte)
    setTimeout(() => this.dispara('pronto', {}), 30)
  }
  addEventListener(tipo: string, f: (e: MessageEvent) => void) {
    if (!this.ls.has(tipo)) this.ls.set(tipo, new Set())
    this.ls.get(tipo)?.add(f)
  }
  removeEventListener(tipo: string, f: (e: MessageEvent) => void) {
    this.ls.get(tipo)?.delete(f)
  }
  close() {
    ouvintes.delete(this.ouvinte)
  }
  private dispara(tipo: string, dados: unknown) {
    const ev = new MessageEvent(tipo, { data: JSON.stringify(dados) })
    for (const f of this.ls.get(tipo) ?? []) f(ev)
  }
}

// ---- repositórios

function registra(
  tipo: string,
  resumo: string,
  ator: { tipo: Evento['atorTipo']; id: string | null },
  dados: Record<string, unknown> = {},
) {
  eventos.unshift({
    id: novoId('ev'),
    workspaceId: ws.id,
    tipo,
    atorTipo: ator.tipo,
    atorId: ator.id,
    iniciador: ator.tipo === 'pessoa' ? 'pessoa' : 'nao_registrado',
    iniciadorId: ator.tipo === 'pessoa' ? ator.id : null,
    resumo,
    dados,
    criadoEm: agora(),
  })
}

const disco = (agenteId: string) => {
  let d = discos.get(agenteId)
  if (!d) {
    d = new Map()
    discos.set(agenteId, d)
  }
  return d
}

function criaAgente(d: Partial<Agente> & { nome: string }, criadoEm = agora()): Agente {
  const a: Agente = {
    id: novoId('ag'),
    workspaceId: ws.id,
    nome: d.nome,
    funcao: d.funcao ?? '',
    cor: d.cor ?? 'ouro',
    expressao: d.expressao ?? 'neutre',
    instrucoes: d.instrucoes ?? '',
    provedor: d.provedor ?? 'anthropic',
    modelo: d.modelo ?? 'claude-sonnet-5-5',
    esforco: d.esforco ?? 'medio',
    reserva: d.reserva ?? null,
    acessos: { ...ACESSOS_PADRAO, ...(d.acessos ?? {}) },
    sempreAprovado: d.sempreAprovado ?? [],
    autonomia: d.autonomia ?? { ...POLITICA_VAZIA },
    estado: d.estado ?? 'parado',
    estadoDesde: criadoEm,
    atividade: d.atividade ?? '',
    responsavelId: d.responsavelId === undefined ? eu.id : d.responsavelId,
    setorId: d.setorId ?? null,
    respondeA: d.respondeA ?? null,
    quemFala: d.quemFala ?? QUEM_FALA_PADRAO,
    criadoPor: d.responsavelId ?? eu.id,
    maquinaId: d.maquinaId ?? null,
    pausado: d.pausado ?? false,
    somenteLocal: false,
    modeloReserva: [],
    politicaTroca: 'perguntar',
    limiteMensal: d.limiteMensal ?? null,
    limiteExecucoes: d.limiteExecucoes ?? null,
    sitesLiberados: d.sitesLiberados ?? null,
    arquivado: false,
    criadoEm,
  }
  agentes.push(a)
  return a
}

const agente = (id: string) => agentes.find((a) => a.id === id) ?? null
const agentePorNome = (nome: string) =>
  agentes.find((a) => !a.arquivado && a.nome.toLowerCase() === nome.toLowerCase()) ?? null

function defineEstado(a: Agente, estado: Agente['estado'], atividade = '') {
  a.estado = estado
  a.estadoDesde = agora()
  a.atividade = atividade
  avisa({ tipo: 'agente', agente: a })
  if (estado === 'respondeu' || estado === 'falhou') {
    setTimeout(() => {
      if (a.estado === estado) defineEstado(a, 'parado')
    }, 8000)
  }
}

function criaConversa(
  tipo: Conversa['tipo'],
  nome: string,
  parts: Participante[],
  extra: { descricao?: string; agenteId?: string | null; criadoEm?: number } = {},
) {
  const c = {
    id: novoId('cv'),
    workspaceId: ws.id,
    tipo,
    nome,
    descricao: extra.descricao ?? '',
    agenteId: extra.agenteId ?? null,
    criadoEm: extra.criadoEm ?? agora(),
    lidaEm: agora(),
  }
  conversas.push(c)
  participantes.set(c.id, parts)
  return c
}

function direta(a: Agente) {
  const c = conversas.find((x) => x.tipo === 'direta' && x.agenteId === a.id)
  if (c) return c
  return criaConversa(
    'direta',
    a.nome,
    [
      { tipo: 'pessoa', id: eu.id },
      { tipo: 'agente', id: a.id },
    ],
    { agenteId: a.id },
  )
}

const adicionaParticipante = (conversaId: string, p: Participante) => {
  const l = participantes.get(conversaId) ?? []
  if (!l.some((x) => x.tipo === p.tipo && x.id === p.id)) l.push(p)
  participantes.set(conversaId, l)
}

function criaMensagem(
  d: Pick<Mensagem, 'conversaId' | 'autorTipo' | 'autorId' | 'texto'> &
    Partial<Pick<Mensagem, 'threadId' | 'partes' | 'execucaoId' | 'criadoEm'>>,
): Mensagem {
  const m: Mensagem = {
    id: novoId('m'),
    threadId: null,
    partes: [],
    execucaoId: null,
    criadoEm: agora(),
    ...d,
  }
  mensagens.push(m)
  return m
}

const comRespostas = (m: Mensagem): Mensagem => ({
  ...m,
  respostas: mensagens.filter((r) => r.threadId === m.id).length,
})

function conversaParaLista(c: (typeof conversas)[number]): Conversa {
  const { lidaEm, ...resto } = c
  const topo = mensagens.filter((m) => m.conversaId === c.id && !m.threadId)
  return {
    ...resto,
    ultimaEm: topo.reduce((x, m) => Math.max(x, m.criadoEm), 0) || c.criadoEm,
    naoLidas: topo.filter((m) => m.criadoEm > lidaEm && !(m.autorTipo === 'pessoa' && m.autorId === eu.id))
      .length,
    previa: (() => {
      const u = topo.reduce<Mensagem | null>((x, m) => (!x || m.criadoEm > x.criadoEm ? m : x), null)
      return u ? { texto: u.texto.slice(0, 160), autorTipo: u.autorTipo, autorId: u.autorId } : null
    })(),
  }
}

function criaExecucao(
  d: Pick<Execucao, 'agenteId' | 'pedido'> &
    Partial<
      Pick<Execucao, 'conversaId' | 'threadId' | 'tarefaId' | 'rotinaId' | 'titulo' | 'criadoEm' | 'pessoaId'>
    >,
): Execucao {
  const e: Execucao = {
    id: novoId('ex'),
    workspaceId: ws.id,
    conversaId: null,
    threadId: null,
    tarefaId: null,
    rotinaId: null,
    titulo: d.titulo ?? resumoDe(d.pedido),
    estado: 'na_fila',
    passos: [],
    tokensEntrada: 0,
    tokensSaida: 0,
    erro: null,
    delegacaoId: null,
    tentativas: 0,
    tentarEm: null,
    provedor: null,
    modelo: null,
    contaId: null,
    criadoEm: agora(),
    atualizadoEm: agora(),
    pessoaId: agente(d.agenteId)?.responsavelId ?? null,
    ...d,
  }
  execucoes.unshift(e)
  return e
}

const resumoDe = (t: string) => {
  const s = t
    .replace(/@[\p{L}\d_-]+/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
  return s.length > 60 ? `${s.slice(0, 57)}…` : s || 'Pedido'
}

function criaTarefa(d: Partial<Tarefa> & { titulo: string }): Tarefa {
  const t: Tarefa = {
    id: novoId('tf'),
    workspaceId: ws.id,
    numero: tarefas.reduce((x, y) => Math.max(x, y.numero), 0) + 1,
    descricao: '',
    estado: 'a_fazer',
    agenteId: null,
    criadaPor: eu.id,
    conversaId: null,
    prioridade: 'normal',
    arquivada: false,
    comentarios: [],
    plano: [],
    progresso: [],
    continuar: true,
    voltas: 0,
    criadoEm: agora(),
    atualizadoEm: agora(),
    ...d,
    prazo: d.prazo ?? null,
  }
  tarefas.push(t)
  return t
}

function criaRotina(d: Partial<Rotina> & Pick<Rotina, 'agenteId' | 'nome' | 'quando' | 'instrucao'>): Rotina {
  const r: Rotina = {
    id: novoId('rt'),
    workspaceId: ws.id,
    conversaId: null,
    ativa: true,
    proximaEm:
      d.proximaEm !== undefined || d.quando === 'uma vez' || d.gatilho === 'webhook'
        ? (d.proximaEm ?? null)
        : proxima(d.quando, agora(), ws.ajustes.fuso),
    ultimaEm: null,
    ultimoEstado: null,
    gatilho: 'agenda',
    token: null,
    criadoEm: agora(),
    ...d,
  }
  rotinas.push(r)
  return r
}

const comDescricao = (r: Rotina) => ({
  ...r,
  descricao:
    r.gatilho === 'webhook'
      ? 'quando chamarem o endereço'
      : r.quando === 'uma vez'
        ? 'uma vez'
        : descreve(r.quando),
})

function criaMemoria(a: Agente, texto: string, origem: Memoria['origem'], criadoEm = agora()) {
  const m: Memoria = {
    id: novoId('me'),
    workspaceId: ws.id,
    agenteId: a.id,
    texto,
    origem,
    estado: 'ativa',
    criadoEm,
  }
  memorias.push(m)
  return m
}

const paginas: PaginaWiki[] = []

// ---- máquinas e cofre

const maquinas: Maquina[] = []
const cofre: ItemCofre[] = []
const assumidas = new Map<string, string>()

function criaMaquinaDemo(nome: string, tipo: Maquina['tipo'], ligada: boolean, criadoEm = agora()): Maquina {
  const mq: Maquina = {
    id: novoId('mq'),
    workspaceId: ws.id,
    nome,
    tipo,
    estado: ligada ? 'ligada' : 'nova',
    sistema: ligada
      ? {
          so: 'Linux',
          host: tipo === 'servidor' ? 'broto-servidor' : 'notebook-enrick',
          cpus: tipo === 'servidor' ? 4 : 8,
          memoriaMb: tipo === 'servidor' ? 8192 : 16384,
          tela: true,
          navegador: true,
          versao: '0.1.0',
        }
      : null,
    ultimoSinal: ligada ? agora() : null,
    erro: null,
    nuvem: null,
    criadoEm,
  }
  maquinas.push(mq)
  return mq
}

function criaItemCofreDemo(
  d: Partial<ItemCofre> & Pick<ItemCofre, 'tipo' | 'nome'>,
  criadoEm = agora(),
): ItemCofre {
  const it: ItemCofre = {
    id: novoId('cf'),
    workspaceId: ws.id,
    tipo: d.tipo,
    nome: d.nome,
    site: d.site ?? '',
    usuario: d.usuario ?? '',
    descricao: d.descricao ?? '',
    agentes: d.agentes ?? null,
    expiraEm: d.expiraEm ?? null,
    criadoPor: eu.id,
    criadoEm,
    atualizadoEm: criadoEm,
    usadoEm: d.usadoEm ?? null,
  }
  cofre.push(it)
  return it
}

const estadoTelaDemo = (maquinaId: string, agenteId: string): EstadoTela => ({
  maquinaId,
  agenteId,
  assumidaPor: assumidas.get(`${maquinaId}:${agenteId}`) ?? null,
  assistindo: 0,
})

const comandoMaquina = (token: string) =>
  `curl -fsSL http://localhost:3000/api/maquina/instalar.sh | sh -s -- --token ${token}`

const NUVENS_DEMO = [
  {
    id: 'digitalocean' as const,
    nome: 'DigitalOcean',
    chave: 'DIGITALOCEAN_TOKEN',
    regioes: [
      { id: 'nyc3', nome: 'Nova York' },
      { id: 'sfo3', nome: 'São Francisco' },
      { id: 'fra1', nome: 'Frankfurt' },
    ],
    tamanhos: [
      { id: 's-2vcpu-4gb', nome: '2 CPUs · 4 GB' },
      { id: 's-4vcpu-8gb', nome: '4 CPUs · 8 GB' },
    ],
  },
  {
    id: 'hetzner' as const,
    nome: 'Hetzner',
    chave: 'HCLOUD_TOKEN',
    regioes: [
      { id: 'ash', nome: 'Ashburn (EUA)' },
      { id: 'nbg1', nome: 'Nuremberg' },
    ],
    tamanhos: [
      { id: 'cpx21', nome: '3 CPUs · 4 GB' },
      { id: 'cpx31', nome: '4 CPUs · 8 GB' },
    ],
  },
]

const nomeDeSlug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60)

function slugLivre(base: string) {
  let s = base || 'pagina'
  for (let i = 2; paginas.some((p) => p.slug === s); i++) s = `${base}-${i}`
  return s
}

const ordenaPaginas = () =>
  paginas.sort((x, y) => Number(y.fixada) - Number(x.fixada) || y.atualizadoEm - x.atualizadoEm)

/** Nota escrita por uma pessoa também não leva segredo. */
function confereDemo(b: Record<string, unknown>) {
  const motivos = confereSensivel(
    [b.titulo, b.resumo, b.corpo].filter((x) => typeof x === 'string').join('\n'),
    ws.ajustes.cerebro.nuncaGuardar,
  )
  if (motivos.length) throw new ErroPedido(400, `Não dá para guardar: ${motivos.join('; ')}.`)
}

function criaPagina(
  titulo: string,
  corpo: string,
  autor: { tipo: PaginaWiki['autorTipo']; id: string },
  d: Partial<PaginaWiki> = {},
) {
  const p: PaginaWiki = {
    id: novoId('wk'),
    workspaceId: ws.id,
    slug: slugLivre(nomeDeSlug(titulo)),
    titulo,
    corpo,
    autorTipo: autor.tipo,
    autorId: autor.id,
    editorTipo: autor.tipo,
    editorId: autor.id,
    fixada: false,
    tipo: 'nota',
    resumo: '',
    tags: [],
    setorId: null,
    estado: 'ativa',
    proposta: null,
    criadoEm: agora(),
    atualizadoEm: agora(),
    revisadaEm: d.atualizadoEm ?? agora(),
    ...d,
  }
  paginas.push(p)
  ordenaPaginas()
  return p
}

const nomeDeHabilidade = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/^\/+/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40)

function criaHabilidade(d: Partial<Habilidade> & Pick<Habilidade, 'nome' | 'titulo' | 'instrucao'>) {
  const h: Habilidade = {
    id: novoId('hb'),
    workspaceId: ws.id,
    agenteId: null,
    descricao: '',
    usos: 0,
    criadoEm: agora(),
    atualizadoEm: agora(),
    ...d,
  }
  habilidades.push(h)
  return h
}

function criaEntrega(
  a: Agente,
  caminho: string,
  titulo: string,
  conteudo: string,
  execucaoId: string | null,
) {
  disco(a.id).set(caminho, conteudo)
  const e: Entrega = {
    id: novoId('en'),
    workspaceId: ws.id,
    agenteId: a.id,
    execucaoId,
    titulo,
    formato: caminho.split('.').pop() ?? 'md',
    caminho,
    tamanho: new Blob([conteudo]).size,
    fixada: false,
    criadoEm: agora(),
  }
  entregas.unshift(e)
  avisa({ tipo: 'entrega', entrega: e })
  return e
}

// ---- conteúdo dos arquivos

export function arquivoDeEntrega(id: string) {
  const e = entregas.find((x) => x.id === id)
  if (!e) return null
  return { titulo: e.titulo, caminho: e.caminho, conteudo: disco(e.agenteId).get(e.caminho) ?? '' }
}
export function arquivoDeAgente(agenteId: string, caminho: string) {
  const c = disco(agenteId).get(caminho)
  return c === undefined ? null : { titulo: caminho.split('/').pop() ?? caminho, caminho, conteudo: c }
}

// ---- os agentes trabalhando

interface Plano {
  passos: string[]
  /** pede a outro agente e espera a resposta (como o motor de verdade) */
  delega?: { para: Agente; pedido: string }
  /** ação que pede aprovação antes de seguir */
  aprova?: {
    ferramenta: string
    titulo: string
    resumo: string
    risco: Risco
    argumentos: Record<string, unknown>
    nivel?: 'ler' | 'escrever'
  }
  /** o que a ação faz e o texto final */
  conclui: (e: Execucao, a: Agente) => { texto: string; partes?: Parte[] }
  textoAntes?: string
}

const continuacoes = new Map<string, () => void>()
const paradas = new Set<string>()
const filas = new Map<string, Promise<void>>()

function enfileira(e: Execucao) {
  const antes = filas.get(e.agenteId) ?? Promise.resolve()
  const proxima = antes.then(() => roda(e)).catch(() => {})
  filas.set(e.agenteId, proxima)
}

function salva(e: Execucao, d: Partial<Execucao>) {
  Object.assign(e, d, { atualizadoEm: agora() })
  avisa({ tipo: 'execucao', execucao: e })
}

function posta(e: Execucao, a: Agente, texto: string, partes: Parte[]) {
  if (!e.conversaId) return
  const m = criaMensagem({
    conversaId: e.conversaId,
    threadId: e.threadId,
    autorTipo: 'agente',
    autorId: a.id,
    texto,
    partes,
    execucaoId: e.id,
  })
  avisa({ tipo: 'mensagem', conversaId: e.conversaId, mensagem: m })
}

async function anda(e: Execucao, a: Agente, textos: string[]) {
  for (const t of textos) {
    if (paradas.has(e.id)) return false
    const p: Passo = { texto: t, estado: 'rodando', em: agora() }
    salva(e, { passos: [...e.passos, p] })
    defineEstado(a, 'trabalhando', t)
    await espera(700 + Math.random() * 700)
    if (paradas.has(e.id)) return false
    salva(e, { passos: e.passos.map((x) => (x === p ? { ...x, estado: 'feito' } : x)) })
  }
  return true
}

async function roda(e: Execucao) {
  const a = agente(e.agenteId)
  if (!a || paradas.has(e.id)) return
  if (a.pausado) {
    const erro = `${a.nome} está pausado. Volte a ligar no perfil dele para continuar.`
    salva(e, { estado: 'falhou', erro })
    posta(e, a, '', [{ tipo: 'erro', texto: erro }])
    return
  }
  salva(e, { estado: 'rodando' })
  marcaDelegacaoDemo(e, 'trabalhando')
  defineEstado(a, 'pensando', e.titulo)
  await espera(900 + Math.random() * 600)
  if (paradas.has(e.id)) return

  const plano = planeja(e, a)
  if (!(await anda(e, a, plano.passos))) return

  if (plano.delega) {
    await delegaDemo(e, a, plano.delega.para, plano.delega.pedido)
    return
  }
  const veredito = plano.aprova ? vereditoDemo(a, plano.aprova) : null
  if (plano.aprova && veredito?.decisao === 'negar') {
    salva(e, {
      passos: [...e.passos, { texto: `${plano.aprova.titulo} (bloqueado)`, estado: 'falhou', em: agora() }],
    })
    termina(
      e,
      a,
      `Não fiz: ${veredito.motivo}. Se precisar, peça a quem cuida da autonomia para mudar a regra.`,
      [],
    )
    return
  }
  // modo automático: o mesmo verificador por regras do motor; barrado, o agente não insiste
  const verificado =
    plano.aprova && veredito?.verificar
      ? verificaPorRegras(
          {
            ferramenta: plano.aprova.ferramenta,
            categoria: categoriaDe({
              nome: plano.aprova.ferramenta,
              grupo: GRUPO_DEMO[plano.aprova.ferramenta] ?? '',
            }),
            risco: plano.aprova.risco,
            nivel: plano.aprova.nivel ?? 'escrever',
          },
          `${plano.aprova.ferramenta} ${plano.aprova.resumo}`,
          e.pedido,
        )
      : null
  if (plano.aprova && verificado && !verificado.permitir) {
    salva(e, {
      passos: [
        ...e.passos,
        { texto: `${plano.aprova.titulo} (barrado pelo verificador)`, estado: 'falhou', em: agora() },
      ],
    })
    termina(
      e,
      a,
      `O verificador do modo automático barrou "${plano.aprova.titulo}": ${verificado.motivo}. Não achei outro caminho seguro; se essa ação é mesmo o que você quer, me diga com essas palavras.`,
      [],
    )
    return
  }
  if (plano.aprova && veredito?.decisao === 'perguntar') {
    const ap: Aprovacao = {
      id: novoId('ap'),
      workspaceId: ws.id,
      execucaoId: e.id,
      agenteId: a.id,
      conversaId: e.conversaId,
      ferramenta: plano.aprova.ferramenta,
      argumentos: plano.aprova.argumentos,
      titulo: plano.aprova.titulo,
      resumo: plano.aprova.resumo,
      risco: plano.aprova.risco,
      motivo: veredito.motivo,
      liberavel: veredito.liberavel,
      estado: 'pendente',
      decididaPor: null,
      decididaEm: null,
      criadoEm: agora(),
    }
    aprovacoes.unshift(ap)
    marcaDelegacaoDemo(e, 'precisa_info')
    avisa({ tipo: 'aprovacao', aprovacao: ap })
    salva(e, {
      estado: 'esperando',
      passos: [...e.passos, { texto: ap.titulo, estado: 'esperando', em: agora() }],
    })
    posta(e, a, plano.textoAntes ?? 'Preciso do seu ok para continuar.', [
      { tipo: 'aprovacao', aprovacaoId: ap.id },
    ])
    defineEstado(a, 'esperando', ap.titulo)
    const decisao = await new Promise<'aprovada' | 'recusada'>((r) => {
      continuacoes.set(e.id, () => r(ap.estado === 'aprovada' ? 'aprovada' : 'recusada'))
    })
    continuacoes.delete(e.id)
    if (paradas.has(e.id)) return
    salva(e, {
      estado: 'rodando',
      passos: e.passos.map((x) =>
        x.estado === 'esperando' ? { ...x, estado: decisao === 'aprovada' ? 'feito' : 'falhou' } : x,
      ),
    })
    if (decisao === 'recusada') {
      defineEstado(a, 'pensando', e.titulo)
      await espera(800)
      termina(e, a, 'Tudo bem, não fiz. Se quiser outro caminho, é só pedir.', [])
      return
    }
    defineEstado(a, 'trabalhando', plano.aprova.titulo)
    await espera(1400)
  }
  if (paradas.has(e.id)) return
  const r = plano.conclui(e, a)
  termina(e, a, r.texto, r.partes ?? [])
}

function termina(e: Execucao, a: Agente, texto: string, partes: Parte[]) {
  const entrada = 1800 + Math.round(Math.random() * 5000)
  const saida = 300 + Math.round(Math.random() * 1500)
  const comPassos: Parte[] = e.passos.length
    ? [
        {
          tipo: 'passos',
          itens: e.passos.map((p) => ({ ...p, estado: p.estado === 'rodando' ? 'feito' : p.estado })),
        },
        ...partes,
      ]
    : partes
  posta(e, a, texto, comPassos)
  salva(e, { estado: 'pronta', tokensEntrada: entrada, tokensSaida: saida })
  defineEstado(a, 'respondeu')
  fechaDelegacaoDemo(e, 'concluida', texto)
  if (e.tarefaId) {
    const t = tarefas.find((x) => x.id === e.tarefaId)
    if (t) {
      Object.assign(t, { estado: 'revisao', atualizadoEm: agora() })
      avisa({ tipo: 'tarefa', tarefa: t })
    }
  }
  if (e.rotinaId) {
    const r = rotinas.find((x) => x.id === e.rotinaId)
    if (r) {
      r.ultimoEstado = 'pronta'
      avisa({ tipo: 'rotina', rotina: r })
    }
  }
}

/** A mesma política do motor: workspace, setor do agente e o próprio agente. */
function vereditoDemo(a: Agente, x: NonNullable<Plano['aprova']>) {
  const s = setores.find((st) => st.id === a.setorId)
  return decideAutonomia(
    {
      ferramenta: x.ferramenta,
      categoria: categoriaDe({ nome: x.ferramenta, grupo: GRUPO_DEMO[x.ferramenta] ?? '' }),
      risco: x.risco,
      nivel: x.nivel ?? 'escrever',
      ...(x.ferramenta === 'cofre_pedir' ? { pedePessoa: true } : {}),
    },
    {
      workspace: ws.ajustes.autonomia,
      setor: s ? { nome: s.nome, politica: s.autonomia } : null,
      agente: { nome: a.nome, politica: a.autonomia, sempreAprovado: a.sempreAprovado },
    },
  )
}

const GRUPO_DEMO: Record<string, string> = {
  rodar_comando: 'comandos',
  escrever_arquivo: 'arquivos',
  chamar_api: 'web',
  cofre_pedir: 'cofre',
  navegador_preencher: 'computador',
}

// ---- pedidos entre agentes (a mesma vida do motor: enviada, trabalhando, precisa_info, fim)

async function delegaDemo(e: Execucao, de: Agente, para: Agente, pedido: string) {
  const d: Delegacao = {
    id: novoId('dl'),
    workspaceId: ws.id,
    deAgenteId: de.id,
    paraAgenteId: para.id,
    origemExecucaoId: e.id,
    chamadaId: novoId('ch'),
    execucaoId: null,
    conversaId: e.conversaId,
    pedido,
    contexto: `A pessoa pediu: ${e.pedido.slice(0, 200)}`,
    espera: true,
    estado: 'enviada',
    resultado: '',
    erro: null,
    profundidade: 0,
    cadeia: [de.id],
    prazoEm: agora() + 30 * MIN,
    criadoEm: agora(),
    atualizadoEm: agora(),
  }
  delegacoes.unshift(d)
  avisa({ tipo: 'delegacao', delegacao: d })
  salva(e, {
    estado: 'esperando',
    passos: [...e.passos, { texto: `Pedir a ${para.nome}`, estado: 'esperando', em: agora() }],
  })
  posta(e, de, `Vou pedir a ${para.nome}, que cuida disso, e sigo com a resposta.`, [
    { tipo: 'delegacao', delegacaoId: d.id },
  ])
  defineEstado(de, 'trabalhando', `Esperando ${para.nome}`)
  const x = criaExecucao({
    agenteId: para.id,
    conversaId: e.conversaId,
    pedido: `${de.nome} pediu: ${pedido}`,
    titulo: `Pedido de ${de.nome}`,
  })
  x.delegacaoId = d.id
  Object.assign(d, { execucaoId: x.id })
  avisa({ tipo: 'execucao', execucao: x })
  const fim = await new Promise<Delegacao>((r) => {
    esperasDelegacao.set(d.id, r)
    roda(x)
  })
  esperasDelegacao.delete(d.id)
  if (paradas.has(e.id)) return
  salva(e, {
    estado: 'rodando',
    passos: e.passos.map((p) =>
      p.estado === 'esperando' ? { ...p, estado: fim.estado === 'concluida' ? 'feito' : 'falhou' } : p,
    ),
  })
  defineEstado(de, 'pensando', e.titulo)
  await espera(900)
  termina(
    e,
    de,
    fim.estado === 'concluida'
      ? `${para.nome} respondeu. Em resumo: ${fim.resultado.split('\n')[0]?.slice(0, 240) ?? ''}`
      : `${para.nome} não conseguiu (${fim.erro ?? fim.estado}). Quer que eu tente de outro jeito?`,
    [],
  )
}

const esperasDelegacao = new Map<string, (d: Delegacao) => void>()

function marcaDelegacaoDemo(e: Execucao, estado: 'trabalhando' | 'precisa_info') {
  const d = delegacoes.find((x) => x.id === e.delegacaoId)
  if (!d || !DELEGACAO_ABERTA.includes(d.estado)) return
  Object.assign(d, { estado, atualizadoEm: agora() })
  avisa({ tipo: 'delegacao', delegacao: d })
}

function fechaDelegacaoDemo(e: Execucao, estado: 'concluida' | 'falhou' | 'cancelada', texto: string) {
  const d = delegacoes.find((x) => x.id === e.delegacaoId)
  if (!d || !DELEGACAO_ABERTA.includes(d.estado)) return
  Object.assign(d, estado === 'concluida' ? { estado, resultado: texto } : { estado, erro: texto }, {
    atualizadoEm: agora(),
  })
  avisa({ tipo: 'delegacao', delegacao: d })
  esperasDelegacao.get(d.id)?.(d)
}

const hora = (t: number) => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })

function planeja(e: Execucao, a: Agente): Plano {
  const pedido = (e.pedido.split(/(?:^|\n)(?:Pedido|Tarefa #\d+|Rotina agendada): /).pop() ?? e.pedido).trim()
  const baixo = pedido.toLowerCase()
  const acesso = (g: string): Acesso => a.acessos[g] ?? 'nenhum'
  // "peça ao Rui para ...": pede a outro agente e espera a resposta
  const pedeA = pedido.match(
    /^(?:@\w+\s+)?(?:peça|pede|pedir|pergunte|pergunta)\s+(?:ao|à|a|para o|para a)\s+([A-ZÀ-Ú][\wÀ-ú]+)\s+(?:para |que |se )?(.+)$/is,
  )
  const alvoPedido = pedeA?.[1] ? agentes.find((x) => x.nome.toLowerCase() === pedeA[1]?.toLowerCase()) : null
  if (pedeA?.[2] && alvoPedido && alvoPedido.id !== a.id && acesso('conversas') !== 'nenhum')
    return {
      passos: [`Entendi que é com ${alvoPedido.nome}`],
      delega: { para: alvoPedido, pedido: pedeA[2].trim() },
      conclui: () => ({ texto: '' }),
    }
  const sem = (grupo: string, nome: string): Plano => ({
    passos: [],
    conclui: () => ({
      texto: `Não tenho acesso a ${nome}. Se quiser que eu faça isso, libere em **${a.nome} › Acesso › ${GRUPOS_FERRAMENTAS.find((g) => g.id === grupo)?.nome}**.`,
    }),
  })

  if (e.rotinaId) {
    return {
      passos: ['Li as instruções da rotina', 'Juntei o que mudou desde a última vez', 'Escrevi o resumo'],
      conclui: () => ({
        texto: `Rotina feita às ${hora(agora())}.\n\n- 3 tarefas andaram desde ontem (#2 foi para revisão)\n- 1 aprovação ainda espera você\n- Nenhum erro nas rotinas da noite\n\nSe quiser o detalhe de algum item, me chame na thread.`,
      }),
    }
  }

  if (/\b(peça|pede|pedir|precisa d[ae])\b.*\b(chave|senha|login|token)\b/.test(baixo)) {
    if (acesso('cofre') === 'nenhum') return sem('cofre', 'o cofre')
    const login = /\b(senha|login)\b/.test(baixo)
    const endereco = pedido.match(/https?:\/\/[^\s)]+/)?.[0]
    const nome = login
      ? endereco
        ? new URL(endereco).host
        : 'Login do site'
      : (pedido.match(/\b[A-Z][A-Z0-9_]{2,}\b/)?.[0] ?? 'CHAVE_API')
    return {
      passos: ['Olhei o cofre', `Não achei ${nome}`],
      textoAntes: `Não tenho ${login ? 'esse login' : 'essa chave'} no cofre. Pode guardar para mim? Vai direto para o cofre; eu não vejo o valor.`,
      aprova: {
        ferramenta: 'cofre_pedir',
        titulo: `Pedir ${login ? 'o login' : 'a chave'} "${nome}"`,
        resumo: '',
        risco: 'medio',
        argumentos: {
          tipo: login ? 'login' : 'chave',
          nome,
          ...(endereco ? { site: endereco } : {}),
          motivo: 'para fazer o que você pediu',
        },
      },
      conclui: () => ({
        texto: `Obrigada! ${nome} está no cofre e eu já posso usar ${login ? 'para entrar no site, digitando na minha tela' : 'nos meus comandos'}, sem ver o valor.`,
      }),
    }
  }

  // o braço direito também cuida de pessoas e cargos: convidar e organizar acessos viram proposta
  if (a.id === ws.ajustes.principalId && /\b(convid|cargo|acesso)/.test(baixo)) {
    const email = pedido.match(/[\w.+-]+@[\w-]+\.[\w.]+/)?.[0] ?? 'marina@broto.chat'
    const julia = pessoas.find((x) => x.id === 'p-julia')
    return {
      passos: ['Vi quem pode o quê (ver_acessos)', 'Montei a proposta'],
      conclui: () => {
        const pr: Proposta = {
          id: novoId('pr'),
          workspaceId: ws.id,
          agenteId: a.id,
          execucaoId: e.id,
          conversaId: e.conversaId,
          titulo: 'Organizar o acesso do financeiro',
          porque: `Ninguém além de você vê os gastos. Um cargo Financeiro resolve; convido ${email} e dou o cargo de líder à Júseiva, que já aprova o trabalho de vendas.`,
          itens: [
            {
              tipo: 'criar_cargo',
              dados: {
                nome: 'Financeiro',
                cor: 'vert',
                descricao: 'Vê os gastos de todos e a auditoria',
                permissoes: ['custos.ver', 'auditoria.ver'],
              },
            },
            { tipo: 'convidar_pessoa', dados: { email, cargo: 'membro' } },
            ...(julia
              ? [
                  {
                    tipo: 'alterar_pessoa' as const,
                    pessoaId: julia.id,
                    alvo: julia.nome,
                    dados: { cargos: [...julia.cargos, 'ct-lider'] },
                  },
                ]
              : []),
          ],
          estado: 'aberta',
          decididaPor: null,
          decididaEm: null,
          erro: null,
          criadoEm: agora(),
        }
        propostasDemo.unshift(pr)
        avisa({ tipo: 'proposta', proposta: pr })
        return {
          texto:
            'Montei uma proposta: um cargo Financeiro, o convite e mais acesso para a Júseiva. Nada muda até você aplicar, e tudo fica no histórico para desfazer.',
          partes: [{ tipo: 'proposta', propostaId: pr.id }],
        }
      },
    }
  }

  // o braço direito: mudanças no time viram uma proposta para você aplicar
  if (a.id === ws.ajustes.principalId && /\b(crie|cria|criar|monte|contrate)\b.*\bagente/.test(baixo)) {
    const nome =
      pedido.match(/chamad[oa]\s+([A-ZÀ-Ú][\wÀ-ú]+)/)?.[1] ??
      pedido.match(/agente\s+([A-ZÀ-Ú][\wÀ-ú]+)/)?.[1] ??
      'Nina'
    const funcao = pedido.match(/\b(?:de|para)\s+([\wÀ-ú ]{3,30})$/i)?.[1]?.trim() ?? 'Atendimento'
    return {
      passos: ['Vi como o time está (ver_time)', 'Montei a proposta'],
      conclui: () => {
        const pr: Proposta = {
          id: novoId('pr'),
          workspaceId: ws.id,
          agenteId: a.id,
          execucaoId: e.id,
          conversaId: e.conversaId,
          titulo: `Criar ${nome} (${funcao})`,
          porque: `Hoje ninguém cuida de ${funcao.toLowerCase()}. ${nome} começa no modo automático.`,
          itens: [
            {
              tipo: 'criar_agente',
              dados: {
                nome,
                funcao,
                cor: 'turquoise',
                instrucoes: `Você é ${nome}, de ${funcao.toLowerCase()}. Responda curto e resolva sozinho o que der; o que envolver dinheiro, passe para uma pessoa.`,
                autonomia: { modo: 'automatico' },
              },
            },
            {
              tipo: 'alterar_agente',
              agenteId: a.id,
              dados: {
                instrucoes:
                  `${a.instrucoes}\n\n${nome} cuida de ${funcao.toLowerCase()}: mande para ele.`.trim(),
              },
            },
          ],
          estado: 'aberta',
          decididaPor: null,
          decididaEm: null,
          erro: null,
          criadoEm: agora(),
        }
        propostasDemo.unshift(pr)
        avisa({ tipo: 'proposta', proposta: pr })
        return {
          texto: `Montei uma proposta: criar ${nome} para ${funcao.toLowerCase()} e me avisar de mandar esses pedidos para ele. Nada muda até você aplicar.`,
          partes: [{ tipo: 'proposta', propostaId: pr.id }],
        }
      },
    }
  }

  const skill = pedido.match(/^Habilidade \/([a-z0-9-]+)/)?.[1]
  if (skill === 'o-que-ha-de-novo' || /o que h[aá] de novo|novidades|como est[aã]o as coisas/.test(baixo)) {
    return {
      passos: skill
        ? ['Segui /o-que-ha-de-novo', 'Li o que o time fez nas últimas 24 horas']
        : ['Li o que o time fez nas últimas 24 horas'],
      conclui: () => ({ texto: novidades(a) }),
    }
  }

  if (/\b(documente|registre|coloque|escreva|anote|atualize)\b.*\b(wiki|c[ée]rebro)\b/.test(baixo)) {
    if (acesso('wiki') !== 'escrever') return sem('wiki', 'escrever no cérebro')
    const assunto =
      pedido
        .replace(
          /^.*?\b(documente|registre|coloque|escreva|anote|atualize)( n[oa] (wiki|c[ée]rebro))?( que| sobre| o| a)?\s*/i,
          '',
        )
        .replace(/\s*(n[oa]|d[oa]) (wiki|c[ée]rebro).*$/i, '')
        .replace(/[.!]+$/, '') || 'Notas do time'
    const titulo = assunto.charAt(0).toUpperCase() + assunto.slice(1, 60)
    return {
      passos: [`Buscar "${titulo}" no cérebro`, `Registrar "${titulo}" como lição`],
      conclui: () => {
        const existe = paginas.find((p) => p.slug === nomeDeSlug(titulo))
        const corpo = `## O que aconteceu\n\n${pedido}\n\n## Causa\n\n## O que mudou\n\nRegistrado por ${a.nome} em ${new Date().toLocaleDateString('pt-BR')}. Ver [[como-o-time-trabalha]].`
        const p = existe
          ? Object.assign(existe, {
              corpo,
              editorTipo: 'agente' as const,
              editorId: a.id,
              atualizadoEm: agora(),
              revisadaEm: agora(),
            })
          : criaPagina(titulo, corpo, { tipo: 'agente', id: a.id }, { tipo: 'licao', resumo: titulo })
        ordenaPaginas()
        avisa({ tipo: 'pagina', pagina: p })
        registra('wiki.escrita', `${a.nome} escreveu ${p.titulo} na wiki`, { tipo: 'agente', id: a.id })
        return {
          texto: existe
            ? `Atualizei **${p.titulo}** no cérebro. Todo o time (e os outros agentes) já vê.`
            : `Registrei **${p.titulo}** no cérebro, como lição aprendida. Todo o time (e os outros agentes) já vê.`,
          partes: [{ tipo: 'pagina', paginaId: p.id, titulo: p.titulo, nova: !existe }],
        }
      },
    }
  }

  if (/\b(wiki|c[ée]rebro)\b/.test(baixo) || /\b(deploy|guia de estilo|clientes?)\b.*\?/.test(baixo)) {
    if (acesso('wiki') === 'nenhum') return sem('wiki', 'ler o cérebro')
    const termo = (
      pedido.match(/sobre ([^?.!]+)/i)?.[1] ??
      pedido.match(/\b(deploy|estilo|clientes?)\b/i)?.[1] ??
      ''
    )
      .trim()
      .toLowerCase()
    const achadas = termo
      ? paginas
          .filter((p) => p.estado === 'ativa')
          .map((p) => ({ p, n: pontuaNota(p, termo) }))
          .filter((x) => x.n > 0)
          .sort((x, y) => y.n - x.n)
          .map((x) => x.p)
      : paginas
    const p = achadas[0]
    return {
      passos: [
        termo ? `Buscar "${termo}" no cérebro` : 'Ler o índice do cérebro',
        ...(p ? [`Ler ${p.slug}`] : []),
      ],
      conclui: () => ({
        texto: p
          ? `Segundo **${p.titulo}**, no cérebro do time:\n\n${p.corpo
              .split('\n')
              .filter((l) => /^(\s*[-*]|\s*\d+\.)\s/.test(l))
              .slice(0, 5)
              .join('\n')}\n\nQuer que eu atualize alguma coisa nela?`
          : 'Não achei nada sobre isso no cérebro. Quer que eu registre?',
      }),
    }
  }

  if (/\b(lembre que|lembra que|guarde que|memorize|anote que|prefiro|sempre que)\b/.test(baixo)) {
    if (acesso('memoria') === 'nenhum') return sem('memoria', 'memória')
    const fato = pedido
      .replace(/^.*?\b(lembre que|lembra que|guarde que|memorize( que)?|anote que)\s*/i, '')
      .replace(/[.!]+$/, '')
    return {
      passos: ['Guardar na memória'],
      conclui: () => {
        const m = criaMemoria(a, fato.charAt(0).toUpperCase() + fato.slice(1), 'agente')
        avisa({ tipo: 'memoria', memoria: m })
        return {
          texto: 'Anotado. Vou lembrar disso nas próximas conversas.',
          partes: [{ tipo: 'memoria', memoriaId: m.id, texto: m.texto }],
        }
      },
    }
  }

  if (/salv[ae] (isso |isto )?como habilidade|vira(r)? (uma )?habilidade/.test(baixo)) {
    if (acesso('memoria') !== 'escrever') return sem('memoria', 'memória')
    const nome = nomeDeHabilidade(pedido.match(/\/([a-z0-9-]+)/i)?.[1] ?? `jeito-da-${a.nome}`)
    return {
      passos: [`Salvar a habilidade /${nome}`],
      conclui: () => {
        const anterior = mensagens
          .filter((m) => m.conversaId === e.conversaId && m.autorTipo === 'pessoa' && m.texto !== e.pedido)
          .at(-1)
        const h = criaHabilidade({
          nome,
          titulo: nome.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase()),
          descricao: `Ensinada a ${a.nome}`,
          instrucao: anterior?.texto ?? pedido,
        })
        avisa({ tipo: 'habilidade', habilidade: h })
        return {
          texto: `Pronto: salvei como **/${h.nome}**. Chame com /${h.nome} em qualquer conversa ou use numa rotina.`,
        }
      },
    }
  }

  const gh = /\b(github|issues?|pull request|pr|commits?)\b/.test(baixo)
    ? conexaoDoApp(a, 'github')
    : undefined
  if (gh) {
    const criar = /\b(crie|criar|abra|abrir|nova)\b/.test(baixo)
    if (criar) {
      const titulo =
        resumoDe(pedido.replace(/^.*?(issue|tarefa)( no github)?( para| sobre)?:?\s*/i, '')) || 'Nova issue'
      return {
        passos: [`${gh.nome}: Buscar issues`],
        textoAntes: `Vou abrir uma issue no ${gh.nome}. Como cria algo lá, preciso do seu ok.`,
        aprova: {
          ferramenta: `${gh.slug}__create_issue`,
          titulo: `${gh.nome}: Criar issue`,
          resumo: `repo: enrick-dev/broto-chat\ntítulo: ${titulo}`,
          risco: 'medio',
          argumentos: { repo: 'enrick-dev/broto-chat', title: titulo },
        },
        conclui: () => ({
          texto: `Abri a issue **#58 ${titulo}** no enrick-dev/broto-chat e marquei com o rótulo \`beta\`.`,
        }),
      }
    }
    return {
      passos: [`${gh.nome}: Buscar issues`, `${gh.nome}: Ler pull request`],
      conclui: () => ({
        texto:
          'No **enrick-dev/broto-chat** agora:\n\n- **#57** Composer some atrás do teclado no iPhone · fechada ontem pelo PR #61\n- **#55** Arrastar e soltar no quadro · PR #63 aberto, testes passando\n- **#52** Convites por e-mail · sem dono\n\nO PR #63 está pronto para revisão. Quer que eu comente nele?',
      }),
    }
  }

  const sl = /\bslack\b/.test(baixo) ? conexaoDoApp(a, 'slack') : undefined
  if (sl) {
    if (/\b(mande|mandar|poste|postar|avise|avisar|escreva)\b/.test(baixo)) {
      const texto = pedido.replace(/^.*?(slack)[^:]*:?\s*/i, '').slice(0, 200) || 'Atualização do time'
      return {
        passos: [`${sl.nome}: Ler canal`],
        textoAntes: `Vou mandar no #produto do ${sl.nome}. Como sai em nome do time, preciso do seu ok.`,
        aprova: {
          ferramenta: `${sl.slug}__slack_send_message`,
          titulo: `${sl.nome}: Mandar mensagem`,
          resumo: `canal: #produto\n${texto}`,
          risco: 'medio',
          argumentos: { channel: '#produto', text: texto },
        },
        conclui: () => ({ texto: 'Mandei no #produto do Slack. Duas pessoas já reagiram com 👍.' }),
      }
    }
    return {
      passos: [`${sl.nome}: Buscar mensagens`, `${sl.nome}: Ler thread`],
      conclui: () => ({
        texto:
          'No Slack, desde ontem:\n\n- **#produto**: Marina aprovou as cores novas; falta o ícone do app\n- **#suporte**: 3 clientes pediram convite para o beta\n- **DM do Caio**: ainda sem resposta sobre o contrato',
      }),
    }
  }

  const no = /\bnotion\b/.test(baixo) ? conexaoDoApp(a, 'notion') : undefined
  if (no) {
    return {
      passos: [`${no.nome}: Buscar no Notion`, `${no.nome}: Ler página`],
      conclui: () => ({
        texto:
          'Achei no Notion a página **Roadmap do beta** (editada ontem pela Marina). Os três marcos: aprovações no celular, convites por e-mail e conexões com apps. Quer que eu atualize o status lá?',
      }),
    }
  }

  if (skill === 'ata' || skill === 'plano-da-semana') {
    const titulo = skill === 'ata' ? 'Ata da reunião' : 'Plano da semana'
    const caminho = `${skill}.md`
    const conteudo =
      skill === 'ata'
        ? `# Ata da reunião\n\n${a.nome} · ${new Date().toLocaleDateString('pt-BR')}\n\n## Decisões\n\n- Beta fecha na sexta\n- Ouro só para "precisa de você"\n\n## Responsáveis\n\n| Quem | O quê | Até |\n|---|---|---|\n| Teo | Arrastar e soltar | quinta |\n| Bia | Teste no celular | sexta |\n\n## Pendências\n\n- Convites por e-mail\n`
        : documento(titulo, 'Organize a semana', a)
    return {
      passos: [`Segui /${skill}`, 'Li as tarefas e as conversas', `Escrevi ${caminho}`],
      conclui: (ex) => {
        const en = criaEntrega(a, caminho, titulo, conteudo, ex.id)
        return {
          texto: `Feito, seguindo /${skill}.`,
          partes: [
            {
              tipo: 'entrega',
              entregaId: en.id,
              titulo: en.titulo,
              formato: 'md',
              resumo: 'Pronto para revisar.',
            },
          ],
        }
      },
    }
  }

  if (skill) {
    const h = habilidades.find((x) => x.nome === skill)
    return {
      passos: [
        `Segui /${skill}`,
        ...(h?.instrucao
          .split('\n')
          .filter(Boolean)
          .slice(0, 3)
          .map((l) => l.replace(/^\d+\.\s*/, '')) ?? []),
      ],
      conclui: () => ({
        texto: `Segui **${h?.titulo ?? skill}** passo a passo. ${h?.descricao ? `${h.descricao}.` : ''}\n\n_Na demonstração o resultado é ilustrativo; com um provedor de IA ligado, o agente faz de verdade._`,
      }),
    }
  }

  if (/\b(rode|roda|rodar|execute|executar|comando|instale|instalar|deploy|build|testes?)\b/.test(baixo)) {
    if (acesso('comandos') === 'nenhum') return sem('comandos', 'o terminal')
    const comando =
      pedido.match(/`([^`]+)`/)?.[1] ??
      (/\btestes?\b/.test(baixo) ? 'bun test' : /deploy/.test(baixo) ? 'bun run deploy' : 'bun run build')
    return {
      passos: ['Abri a pasta do projeto', `Preparei o comando ${comando}`],
      textoAntes: `Vou rodar \`${comando}\` no meu computador. Como roda programas, preciso do seu ok.`,
      aprova: {
        ferramenta: 'rodar_comando',
        titulo: `Rodar ${comando}`,
        resumo: `${comando}\n(na pasta do agente)`,
        risco: 'alto',
        argumentos: { comando },
      },
      conclui: () => ({
        texto: /test/.test(comando)
          ? `Rodei \`${comando}\`. Tudo passou:\n\n\`\`\`\n 36 pass\n 0 fail\n 102 expect() calls\nRan 36 tests across 5 files. [612ms]\n\`\`\``
          : `Rodei \`${comando}\` sem erro:\n\n\`\`\`\n$ ${comando}\nvite v7.2.6 building for production...\n✓ 214 modules transformed.\ndist/index.html   0.62 kB\ndist/assets/index.js  241.18 kB │ gzip: 74.02 kB\n✓ built in 1.84s\n\`\`\``,
      }),
    }
  }

  if (
    /\b(relat[oó]rio|documento|escreva|escrever|resumo|plano|proposta|ata|briefing|roteiro|arquivo)\b/.test(
      baixo,
    )
  ) {
    if (acesso('arquivos') !== 'escrever') return sem('arquivos', 'escrita de arquivos')
    const assunto =
      resumoDe(pedido)
        .replace(
          /^(por favor,?\s*)?(me\s+)?(escreva|escrever|escreve|faça|faz|crie|cria|monte|monta|prepare|prepara|mande|manda)\s+(um|uma|o|a)?\s*/i,
          '',
        )
        .replace(/[.?!…]+$/, '') || 'documento'
    const titulo = assunto.charAt(0).toUpperCase() + assunto.slice(1)
    const slug = assunto
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40)
    const caminho = `${slug || 'documento'}.md`
    const conteudo = documento(titulo, pedido, a)
    return {
      passos: ['Entendi o pedido', 'Juntei o contexto da conversa e das tarefas', `Escrevi ${caminho}`],
      aprova: {
        ferramenta: 'escrever_arquivo',
        titulo: `Escrever ${caminho}`,
        resumo: `${conteudo.slice(0, 160)}…`,
        risco: 'baixo' as Risco,
        argumentos: { caminho },
      },
      conclui: (ex) => {
        const en = criaEntrega(a, caminho, titulo, conteudo, ex.id)
        return {
          texto: 'Pronto. Deixei o documento como entrega aqui embaixo; ele também fica no meu computador.',
          partes: [
            {
              tipo: 'entrega',
              entregaId: en.id,
              titulo: en.titulo,
              formato: en.formato,
              resumo: 'Resumo, o que mudou e os próximos passos.',
            },
          ],
        }
      },
    }
  }

  if (/\b(pesquis\w*|concorrent\w*|mercado|compare|comparar|benchmark)\b/.test(baixo)) {
    if (acesso('web') === 'nenhum') return sem('web', 'internet')
    return {
      passos: [
        'Busquei fontes recentes',
        'Abri nimbo.dev/precos',
        'Abri orbita.dev/docs',
        'Cruzei o que cada um oferece',
      ],
      conclui: () => ({
        texto:
          'Resumo do que encontrei:\n\n- **Nimbo** cobra por assento e por agente ativo; forte em canais e aprovações.\n- **Orbita** roda local primeiro, com computador por agente; fraco em trabalho em equipe.\n- **Construct** foca em automações agendadas; a conversa é secundária.\n\nO espaço livre é juntar as três coisas: conversa de time, computador local e rotinas. Quer que eu transforme isso num documento?',
      }),
    }
  }

  if (/\btarefa\b/.test(baixo)) {
    if (acesso('tarefas') !== 'escrever') return sem('tarefas', 'tarefas')
    const titulo = pedido.replace(/^.*?tarefa( para)?:?\s*/i, '').slice(0, 80) || pedido
    return {
      passos: ['Criei a tarefa no quadro'],
      conclui: (ex) => {
        const t = criaTarefa({
          titulo: titulo.charAt(0).toUpperCase() + titulo.slice(1),
          agenteId: a.id,
          conversaId: ex.conversaId,
        })
        avisa({ tipo: 'tarefa', tarefa: t })
        return { texto: `Criei a tarefa **#${t.numero}** e deixei comigo. Está em Trabalho › Tarefas.` }
      },
    }
  }

  if (/\b(lembr\w*|retorno|volte|depois|amanh[ãa])\b/.test(baixo)) {
    if (acesso('tarefas') !== 'escrever') return sem('tarefas', 'rotinas')
    const em = /amanh/.test(baixo)
      ? new Date(new Date().setHours(9, 0, 0, 0) + DIA).getTime()
      : agora() + HORA
    return {
      passos: ['Marquei um retorno'],
      conclui: (ex) => {
        const r = criaRotina({
          agenteId: a.id,
          nome: `Retorno: ${resumoDe(pedido)}`,
          quando: 'uma vez',
          instrucao: pedido,
          conversaId: ex.conversaId,
          proximaEm: em,
        })
        avisa({ tipo: 'rotina', rotina: r })
        return { texto: `Combinado. Volto ${/amanh/.test(baixo) ? 'amanhã às 09:00' : `às ${hora(em)}`}.` }
      },
    }
  }

  if (/\b(pasta|arquivos|computador)\b/.test(baixo)) {
    const lista = [...disco(a.id).keys()].sort()
    return {
      passos: ['Listei minha pasta'],
      conclui: () => ({
        texto: lista.length
          ? `Isto é o que tenho no meu computador:\n\n${lista.map((l) => `- \`${l}\``).join('\n')}`
          : 'Minha pasta ainda está vazia.',
      }),
    }
  }

  const outro = [...pedido.matchAll(/@([\p{L}\d_-]+)/gu)]
    .map((m) => agentePorNome(m[1] ?? ''))
    .find((x) => x && x.id !== a.id)
  if (outro && acesso('conversas') === 'escrever') {
    return {
      passos: [`Chamei ${outro.nome}`],
      conclui: () => ({
        texto: `Passei para ${outro.nome}, que cuida de ${outro.funcao.toLowerCase() || 'isso'}. Ela responde aqui mesmo.`,
      }),
    }
  }

  return {
    passos: [],
    conclui: () => ({ texto: respostaLivre(a, pedido) }),
  }
}

function novidades(a: Agente) {
  const desde = agora() - DIA
  const nome = (id: string) => agente(id)?.nome ?? '?'
  const pend = aprovacoes.filter((x) => x.estado === 'pendente')
  const feitas = execucoes.filter((x) => x.criadoEm >= desde && x.estado === 'pronta' && x.agenteId !== a.id)
  const rodando = execucoes.filter((x) => x.estado === 'rodando' && x.agenteId !== a.id)
  const ents = entregas.filter((x) => x.criadoEm >= desde)
  const porAgente = new Map<string, number>()
  for (const x of feitas) porAgente.set(x.agenteId, (porAgente.get(x.agenteId) ?? 0) + 1)
  const linhas: string[] = []
  if (pend.length)
    linhas.push(`**Esperando você:** ${pend.map((x) => `${nome(x.agenteId)} (${x.titulo})`).join(', ')}.`)
  if (porAgente.size)
    linhas.push(
      `**Feito nas últimas 24 h:** ${[...porAgente].map(([id, n]) => `${nome(id)} ${n} ${n === 1 ? 'pedido' : 'pedidos'}`).join(', ')}.`,
    )
  if (ents.length)
    linhas.push(
      `**Entregas:** ${ents
        .slice(0, 4)
        .map((x) => x.titulo)
        .join(', ')}.`,
    )
  if (rodando.length)
    linhas.push(`**Agora:** ${rodando.map((x) => `${nome(x.agenteId)} em ${x.titulo}`).join(', ')}.`)
  return linhas.length
    ? linhas.map((l) => `- ${l}`).join('\n')
    : 'Tudo calmo: ninguém trabalhou nas últimas 24 horas.'
}

function respostaLivre(a: Agente, pedido: string) {
  const f = a.funcao.toLowerCase()
  if (/^(oi|olá|ola|bom dia|boa tarde|boa noite|e aí)\b/i.test(pedido.trim()))
    return `Oi! Aqui é ${a.nome}, de ${f || 'tudo um pouco'}. Posso escrever documentos, criar tarefas, marcar retornos${a.acessos.comandos !== 'nenhum' ? ', rodar comandos' : ''} e chamar colegas. O que você precisa?`
  return `Entendi: "${resumoDe(pedido)}". ${
    f.includes('dev')
      ? 'Posso abrir uma tarefa, escrever um plano técnico ou rodar os testes. Por onde começo?'
      : f.includes('pesquisa')
        ? 'Posso pesquisar fontes e montar um comparativo. Quer que eu comece?'
        : f.includes('finan')
          ? 'Posso montar um relatório com os números da semana. Quer?'
          : 'Posso transformar isso num documento, numa tarefa ou num lembrete. O que fica melhor?'
  }\n\n_Esta é a versão de demonstração: os agentes seguem roteiros, sem IA de verdade._`
}

function documento(titulo: string, pedido: string, a: Agente) {
  const data = new Date().toLocaleDateString('pt-BR')
  return `# ${titulo}\n\n${a.nome} · ${data}\n\nPedido: ${pedido}\n\n## Resumo\n\nO broto.chat avançou nas três frentes da semana: o motor dos agentes ficou estável, as telas principais estão prontas e o primeiro uso funciona sem nenhuma chave de IA.\n\n## O que mudou\n\n- Aprovações agora param a execução e retomam do mesmo ponto\n- Rotinas aceitam cron e retornos de uma vez só\n- Entregas aparecem como cartão na conversa\n\n## Próximos passos\n\n- Convite por e-mail para o time\n- Conectores (Slack, Gmail)\n- Memória de longo prazo dos agentes\n`
}

// ---- dados de exemplo

function criaSetorDemo(nome: string, cor: string, responsavelId: string | null, criadoEm = agora()): Setor {
  const s: Setor = {
    id: novoId('st'),
    workspaceId: ws.id,
    nome,
    cor,
    responsavelId,
    substitutoId: null,
    supervisorId: null,
    autonomia: { ...POLITICA_VAZIA },
    ordem: setores.length,
    criadoEm,
  }
  setores.push(s)
  return s
}

function aplicaSupervisorDemo(s: Setor, antes: string | null) {
  for (const a of agentes) {
    if (a.setorId !== s.id) continue
    let r = a.respondeA
    if (antes && r === antes) r = null
    if (s.supervisorId && a.id !== s.supervisorId && !criaCiclo(a.id, s.supervisorId, agentes))
      r = s.supervisorId
    if (r !== a.respondeA) {
      a.respondeA = r
      avisa({ tipo: 'agente', agente: a })
    }
  }
}

function semeia() {
  const t0 = agora()
  const seiva = criaAgente(
    {
      nome: 'Seiva',
      funcao: 'Braço direito',
      cor: 'ouro',
      expressao: 'heureux',
      instrucoes:
        'Ajude no que for preciso. Organize a semana, escreva documentos curtos e chame o colega certo quando o pedido for de outra área.',
      provedor: 'anthropic',
      modelo: 'claude-sonnet-5-5',
    },
    t0 - 40 * DIA,
  )
  const teo = criaAgente(
    {
      nome: 'Teo',
      funcao: 'Dev',
      cor: 'bleu',
      expressao: 'curieux',
      instrucoes:
        'Cuide do código do broto.chat. Rode os testes antes de dizer que terminou. Nunca faça push sem pedir.',
      provedor: 'claude-code',
      modelo: 'padrão',
      esforco: 'alto',
      acessos: { comandos: 'escrever', web: 'ler' },
      sempreAprovado: [],
      reserva: { provedor: 'anthropic', modelo: 'claude-sonnet-5-5' },
    },
    t0 - 35 * DIA,
  )
  const ana = criaAgente(
    {
      nome: 'Ana',
      funcao: 'Pesquisa',
      cor: 'violet',
      expressao: 'fier',
      instrucoes: 'Pesquise concorrentes e referências. Cite sempre as fontes e separe fato de opinião.',
      provedor: 'anthropic',
      modelo: 'claude-opus-5-5',
      esforco: 'alto',
      acessos: { web: 'escrever' },
    },
    t0 - 30 * DIA,
  )
  const rui = criaAgente(
    {
      nome: 'Rui',
      funcao: 'Financeiro',
      cor: 'vert',
      expressao: 'attentif',
      instrucoes: 'Acompanhe custos de IA e assinaturas. Toda sexta, mande o resumo da semana em #geral.',
      provedor: 'ollama',
      modelo: 'qwen2.5',
      acessos: { web: 'nenhum' },
    },
    t0 - 20 * DIA,
  )
  const bia = criaAgente(
    {
      nome: 'Bia',
      funcao: 'QA',
      cor: 'rose',
      expressao: 'timide',
      instrucoes:
        'Teste cada tela nova no celular e no computador. Abra uma tarefa para cada problema, com o passo a passo.',
      provedor: 'openai',
      modelo: 'gpt-5-mini',
      acessos: { comandos: 'ler' },
    },
    t0 - 10 * DIA,
  )
  const max = criaAgente(
    {
      nome: 'Max',
      funcao: 'Vendas',
      cor: 'orange',
      expressao: 'excite',
      instrucoes: 'Prepare propostas e acompanhe os contatos do mês.',
      provedor: 'anthropic',
      modelo: 'claude-haiku-5-5',
      estado: 'dormindo',
    },
    t0 - 6 * DIA,
  )

  ws.ajustes.principalId = seiva.id

  // a equipe: dois setores, cada um com quem cuida, e a hierarquia dos agentes
  const setorProduto = criaSetorDemo('Produto', 'violet', eu.id, t0 - 25 * DIA)
  setorProduto.substitutoId = 'p-marina'
  setorProduto.supervisorId = teo.id
  const operacoes = criaSetorDemo('Operações', 'vert', 'p-marina', t0 - 18 * DIA)
  for (const a of [teo, ana, bia]) a.setorId = setorProduto.id
  for (const a of [rui, max]) a.setorId = operacoes.id
  bia.respondeA = teo.id
  ana.respondeA = teo.id
  teo.respondeA = seiva.id
  max.respondeA = rui.id
  rui.responsavelId = 'p-marina'
  rui.criadoPor = 'p-marina'
  bia.responsavelId = 'p-caio'
  bia.criadoPor = 'p-caio'
  max.responsavelId = 'p-julia'
  max.criadoPor = 'p-julia'
  max.quemFala = { todos: false, cargos: ['ct-vendas'], pessoas: [] }

  // autonomia: o workspace equilibrado; Operações autônoma (dinheiro e mensagens seguem pedindo
  // ok, pela regra do workspace); Ana ainda cuidadosa; Seiva liberada até o fim do dia; Max nunca apaga
  ws.ajustes.autonomia = {
    modo: 'arriscado',
    teto: 'autonomo',
    regras: [
      { alvo: 'cat:dinheiro', decisao: 'perguntar' },
      { alvo: 'cat:mensagens', decisao: 'perguntar' },
    ],
    temporario: null,
    expiraEm: 1440,
  }
  operacoes.autonomia = { modo: 'autonomo', regras: [], temporario: null }

  // quem vê o quê: membros veem os próprios setores; Júseiva, de vendas, só os agentes dela
  ws.ajustes.visibilidade = 'setores'
  ws.ajustes.sso = {
    ...SSO_PADRAO,
    ativo: false,
    emissor: 'https://login.microsoftonline.com/estudionorte/v2.0',
    clienteId: '8f1c2d3e-broto',
    dominios: ['estudionorte.com.br'],
    exigir: false,
    provisionar: true,
    cargoPadrao: 'membro',
    grupos: [{ grupo: 'time-produto', cargoTimeId: null, setorId: setorProduto.id }],
  }
  for (const pe of pessoas) {
    if (pe.id === 'p-caio') pe.setores = [setorProduto.id]
    if (pe.id === 'p-marina') pe.setores = [operacoes.id]
    if (pe.id === 'p-julia') pe.escopo = 'proprio'
  }
  ana.autonomia = { modo: 'escrita', regras: [], temporario: null }
  const fimDoDia = new Date()
  fimDoDia.setHours(23, 59, 0, 0)
  seiva.autonomia = { modo: null, regras: [], temporario: { modo: 'autonomo', ate: fimDoDia.getTime() } }
  max.autonomia = { modo: null, regras: [{ alvo: 'cat:apagar', decisao: 'negar' }], temporario: null }

  // máquinas: o próprio servidor e um notebook conectado
  const doServidor = criaMaquinaDemo('Este servidor', 'servidor', true, t0 - 20 * DIA)
  const notebook = criaMaquinaDemo('Notebook do Enrick', 'conectada', true, t0 - 9 * DIA)
  teo.maquinaId = notebook.id
  ana.maquinaId = doServidor.id
  seiva.maquinaId = doServidor.id
  criaItemCofreDemo(
    {
      tipo: 'chave',
      nome: 'GITHUB_TOKEN',
      descricao: 'Token do GitHub para push e PRs',
      agentes: [teo.id],
      usadoEm: t0 - 3 * HORA,
    },
    t0 - 18 * DIA,
  )
  criaItemCofreDemo(
    {
      tipo: 'login',
      nome: 'Painel da Stripe',
      site: 'https://dashboard.stripe.com',
      usuario: 'financeiro@broto.chat',
      descricao: 'Só leitura de relatórios',
      agentes: [rui.id],
    },
    t0 - 12 * DIA,
  )
  criaItemCofreDemo(
    { tipo: 'chave', nome: 'OPENAI_API_KEY', descricao: 'Para scripts de teste', expiraEm: t0 + 5 * DIA },
    t0 - 7 * DIA,
  )
  ana.sitesLiberados = ['nimbo.dev', 'orbita.dev', 'github.com']
  rui.reserva = { provedor: 'anthropic', modelo: 'claude-haiku-5-5' }

  // memória: o que cada um já sabe
  criaMemoria(seiva, 'Enrick prefere respostas curtas, em tópicos', 'pessoa', t0 - 30 * DIA)
  criaMemoria(seiva, 'O beta fecha na sexta; prioridade é aprovação e celular', 'agente', t0 - 2 * DIA)
  criaMemoria(seiva, 'Caio cuida do contrato com a Acme', 'agente', t0 - 26 * HORA)
  criaMemoria(teo, 'Nunca fazer push sem pedir', 'pessoa', t0 - 34 * DIA)
  criaMemoria(teo, 'Os testes rodam com bun test, na raiz do projeto', 'agente', t0 - 20 * DIA)
  criaMemoria(teo, 'Ouro é só para "precisa de você"; botão principal é neutro', 'agente', t0 - 3 * DIA)
  criaMemoria(ana, 'Sempre citar a fonte com link', 'pessoa', t0 - 29 * DIA)
  criaMemoria(ana, 'Separar fato de opinião em seções diferentes', 'agente', t0 - 12 * DIA)
  criaMemoria(rui, 'Custos em reais, com duas casas', 'pessoa', t0 - 19 * DIA)

  // cérebro do time: os dois modelos, notas com tipo, uma sugestão, uma mudança proposta e uma vencida
  ws.ajustes.cerebro = {
    ...aplicaModelo(REGRAS_CEREBRO_PADRAO, 'desenvolvimento'),
    nuncaGuardar: ['salário'],
  }
  criaPagina(
    'Como o time trabalha',
    '# Como o time trabalha\n\nO **broto.chat** junta pessoas e agentes nas mesmas conversas.\n\n## Quem faz o quê\n\n- **Seiva** é o braço direito: organiza a semana e responde "o que há de novo"\n- **Teo** cuida do código e dos testes\n- **Ana** pesquisa e sempre cita a fonte\n- **Rui** acompanha custos e boletos\n- **Bia** testa no celular antes de cada entrega\n\n## Combinados\n\n- Pedidos que mexem fora do computador do agente pedem o seu ok\n- Toda entrega vai para a Biblioteca, com o arquivo e quem fez\n- Antes de perguntar, o agente lê esta wiki\n\nVeja também [[guia-de-estilo]] e [[deploy-do-beta]].',
    { tipo: 'pessoa', id: eu.id },
    {
      fixada: true,
      tipo: 'empresa',
      resumo: 'Quem faz o quê entre pessoas e agentes, e os combinados do time',
      tags: ['time'],
      criadoEm: t0 - 38 * DIA,
      atualizadoEm: t0 - 2 * DIA,
    },
  )
  criaPagina(
    'Guia de estilo',
    '# Guia de estilo\n\n> Escreva como quem fala com um colega, não como um manual.\n\n- Frases curtas. Resultado primeiro, detalhes depois.\n- Sem jargão quando a pessoa não programa.\n- Datas por extenso: _sexta, 12 de dezembro_.\n- Valores em reais, com duas casas.\n\n## Nas mensagens\n\n- Comece pelo que mudou\n- Use listas para três itens ou mais\n- Nunca diga "como uma IA"',
    { tipo: 'pessoa', id: 'p-marina' },
    {
      tipo: 'empresa',
      resumo: 'Frases curtas, resultado primeiro, sem jargão, valores em reais',
      tags: ['escrita'],
      criadoEm: t0 - 30 * DIA,
      atualizadoEm: t0 - 9 * DIA,
    },
  )
  criaPagina(
    'Deploy do beta',
    '# Deploy do beta\n\nO beta sai **às sextas**, depois que a Bia aprova o teste no celular.\n\n1. `bun test` na raiz, tudo verde\n2. `bun run build`\n3. Bia roda /teste-no-celular\n4. Teo publica e posta em #lancamento\n\nSe algo quebrar, volte a versão anterior e avise em #geral. Quem responde pelo beta: Enrick.',
    { tipo: 'agente', id: teo.id },
    {
      tipo: 'runbook',
      resumo: 'Sai às sextas, depois do teste no celular; volta a versão se quebrar',
      tags: ['deploy', 'beta'],
      setorId: setorProduto.id,
      editorTipo: 'pessoa',
      editorId: eu.id,
      criadoEm: t0 - 15 * DIA,
      atualizadoEm: t0 - 3 * HORA,
      proposta: {
        titulo: 'Deploy do beta',
        resumo: 'Sai às sextas, depois do teste no celular e do build verde no CI',
        corpo:
          '## Quando usar\n\nToda sexta, para publicar o beta.\n\n## Passo a passo\n\n1. `bun test` na raiz, tudo verde\n2. `bun run build`\n3. Esperar o CI ficar verde\n4. Bia roda /teste-no-celular\n5. Teo publica e posta em #lancamento\n\n## Como saber que deu certo\n\nA versão nova aparece em Ajustes › Sobre.\n\n## Se der errado\n\nVolte a versão anterior e avise em #geral.',
        motivo: 'Na última sexta o build passou local e quebrou no CI; vale esperar o CI.',
        agenteId: teo.id,
        em: t0 - 50 * MIN,
      },
    },
  )
  criaPagina(
    'Clientes',
    '# Clientes\n\n- **Estúdio Norte**: fala com a Seiva; prefere resumo às segundas\n- **Caio (contrato)**: retorno marcado; revisar cláusula de renovação\n- **Padaria Flor**: orçamento com o Rui, em reais\n\nAtualizada pela Seiva a partir das conversas. Detalhes de cada um em [[como-o-time-trabalha]].',
    { tipo: 'agente', id: seiva.id },
    {
      tipo: 'cliente',
      resumo: 'Estúdio Norte, Padaria Flor e o contrato do Caio: o que combinamos',
      tags: ['clientes'],
      criadoEm: t0 - 6 * DIA,
      atualizadoEm: t0 - 26 * HORA,
    },
  )
  criaPagina(
    'Ações de risco pedem ok',
    '## Regra\n\nTodo agente pede o ok de uma pessoa antes de mexer fora do próprio computador: mandar e-mail, publicar, pagar, apagar.\n\n## Por que existe\n\nUm agente pode entender errado. O ok custa segundos e evita o estrago.\n\n## Onde vale\n\nTodos os agentes e todas as conversas.\n\n## Se for quebrada\n\nAlgo sai em nome do time sem ninguém ver. Ver [[sqlite-local-primeiro]].',
    { tipo: 'pessoa', id: eu.id },
    {
      tipo: 'regra',
      resumo: 'Fora do computador do agente, só com o ok de uma pessoa',
      tags: ['aprovacao'],
      criadoEm: t0 - 33 * DIA,
      atualizadoEm: t0 - 10 * DIA,
    },
  )
  criaPagina(
    'SQLite local primeiro',
    '## Contexto\n\nQueríamos que o broto.chat rodasse num notebook sem instalar banco.\n\n## Decisão\n\nSQLite num arquivo só, no lugar do Postgres.\n\n## Alternativas\n\nPostgres no Docker: mais um passo para quem instala.\n\n## Consequências\n\nUm processo só; para vários servidores, voltar a pensar.',
    { tipo: 'pessoa', id: eu.id },
    {
      tipo: 'adr',
      resumo: 'Banco num arquivo só para instalar sem nada',
      tags: ['banco'],
      criadoEm: t0 - 36 * DIA,
      atualizadoEm: t0 - 36 * DIA,
    },
  )
  criaPagina(
    'Composer some atrás do teclado',
    '## Sintoma\n\nNo iPhone, com uma thread aberta, o campo de mensagem ficava atrás do teclado.\n\n## Causa raiz\n\nO rodapé não respeitava a área segura da tela.\n\n## Correção\n\n`padding-bottom: max(12px, env(safe-area-inset-bottom))`.\n\n## Como evitar\n\nTeste no celular antes de toda sexta, ver [[deploy-do-beta]].',
    { tipo: 'agente', id: bia.id },
    {
      tipo: 'bug',
      resumo: 'Área segura do iPhone escondia o campo com thread aberta',
      tags: ['celular'],
      setorId: setorProduto.id,
      criadoEm: t0 - 2 * DIA,
      atualizadoEm: t0 - 2 * DIA,
    },
  )
  criaPagina(
    'Testes do celular são manuais',
    '## Descrição\n\nO teste no celular depende da Bia rodar na mão.\n\n## Impacto\n\nToda sexta trava se ela estiver ocupada.\n\n## Sugestão\n\nAutomatizar com Playwright em 390 px.\n\n## Situação\n\nAberta.',
    { tipo: 'agente', id: teo.id },
    {
      tipo: 'divida',
      resumo: 'Sexta depende de teste manual; automatizar em 390 px',
      tags: ['testes'],
      criadoEm: t0 - 5 * DIA,
      atualizadoEm: t0 - 5 * DIA,
    },
  )
  criaPagina(
    'Anthropic',
    '## Para que serve\n\nO cérebro de quase todos os agentes.\n\n## Como liga\n\nChave em ANTHROPIC_API_KEY, guardada no cofre.\n\n## Mapeamento\n\nOpus para pesquisa, Sonnet para o dia a dia, Haiku para vendas.\n\n## Problemas conhecidos\n\nLimite de uso por minuto em horário de pico.',
    { tipo: 'pessoa', id: eu.id },
    {
      tipo: 'integracao',
      resumo: 'Cérebro dos agentes; chave no cofre; limite por minuto no pico',
      tags: ['ia'],
      criadoEm: t0 - 200 * DIA,
      atualizadoEm: t0 - 200 * DIA,
    },
  )
  criaPagina(
    'Entrega',
    '## Significado\n\nUm arquivo que um agente terminou e deixou na Biblioteca.\n\n## Exemplo\n\n"A Ana fez a entrega do radar de concorrentes."',
    { tipo: 'agente', id: seiva.id },
    {
      tipo: 'glossario',
      resumo: 'Arquivo pronto que um agente deixa na Biblioteca',
      criadoEm: t0 - 20 * DIA,
      atualizadoEm: t0 - 20 * DIA,
    },
  )
  criaPagina(
    'Teto de gasto por agente',
    '## Regra\n\nNenhum agente passa de US$ 30 por mês sem alguém aumentar o limite.\n\n## Por que existe\n\nEm novembro a Ana gastou o dobro numa pesquisa que entrou em laço.\n\n## Onde vale\n\nTodos os agentes com modelo pago.\n\n## Se for quebrada\n\nA conta do mês estoura sem ninguém perceber.',
    { tipo: 'agente', id: rui.id },
    {
      tipo: 'regra',
      estado: 'sugerida',
      resumo: 'Limite de US$ 30 por agente no mês',
      tags: ['custos'],
      setorId: operacoes.id,
      criadoEm: t0 - 40 * MIN,
      atualizadoEm: t0 - 40 * MIN,
    },
  )

  // habilidades do time
  for (const [i, h] of HABILIDADES_PRONTAS.slice(0, 3).entries())
    criaHabilidade({ ...h, usos: [14, 6, 3][i] ?? 0, criadoEm: t0 - 40 * DIA })
  criaHabilidade({
    nome: 'custos-da-semana',
    titulo: 'Custos da semana',
    descricao: 'Ensinada ao Rui',
    instrucao:
      '1. Some o custo de IA por agente nos últimos 7 dias.\n2. Compare com a semana anterior.\n3. Escreva custos-semana.md com a tabela e onde economizar.\n4. Poste o resumo em #geral.',
    agenteId: rui.id,
    usos: 4,
    criadoEm: t0 - 18 * DIA,
  })
  criaHabilidade({
    nome: 'teste-no-celular',
    titulo: 'Teste no celular',
    descricao: 'Roteiro da Bia para cada tela nova',
    instrucao:
      '1. Abra a tela no iPhone e no Android.\n2. Teste teclado, rolagem e área segura.\n3. Abra uma tarefa por problema, com passos e print.',
    agenteId: bia.id,
    usos: 9,
    criadoEm: t0 - 9 * DIA,
  })

  // apps conectados: GitHub para o Teo e a Bia, Slack e Notion para todos
  const github = criaConexao('github', { criadoEm: t0 - 25 * DIA })
  const slack = criaConexao('slack', { criadoEm: t0 - 20 * DIA })
  const notion = criaConexao('notion', { criadoEm: t0 - 8 * DIA })
  criaConexao('linear', {
    criadoEm: t0 - 2 * HORA,
    estado: 'precisa-entrar',
    erro: 'Entre na sua conta para ligar esta conexão.',
    ferramentas: [],
  })
  for (const ag of [seiva, teo, ana, rui, bia, max]) {
    ag.acessos[`app:${slack.id}`] = 'escrever'
    ag.acessos[`app:${notion.id}`] = ag === rui ? 'ler' : 'escrever'
    if (ag === teo || ag === bia || ag === seiva)
      ag.acessos[`app:${github.id}`] = ag === bia ? 'ler' : 'escrever'
  }

  const todos: Participante[] = pessoas.map((p) => ({ tipo: 'pessoa', id: p.id }))
  const geral = criaConversa(
    'canal',
    'geral',
    [...todos, ...[seiva, rui].map((a) => ({ tipo: 'agente' as const, id: a.id }))],
    {
      descricao: 'Todo mundo do time',
      criadoEm: t0 - 40 * DIA,
    },
  )
  const produto = criaConversa(
    'canal',
    'produto',
    [...todos, ...[seiva, teo, ana, bia].map((a) => ({ tipo: 'agente' as const, id: a.id }))],
    { descricao: 'Decisões do produto e do design', criadoEm: t0 - 30 * DIA },
  )
  const lancamento = criaConversa(
    'canal',
    'lancamento',
    [...todos, { tipo: 'agente', id: max.id }, { tipo: 'agente', id: ana.id }],
    {
      descricao: 'Plano de lançamento do beta',
      criadoEm: t0 - 8 * DIA,
    },
  )

  const m = (
    conversaId: string,
    autor: PessoaD | Agente,
    texto: string,
    atras: number,
    extra: { partes?: Parte[]; threadId?: string } = {},
  ) =>
    criaMensagem({
      conversaId,
      autorTipo: 'workspaceId' in autor ? 'agente' : 'pessoa',
      autorId: autor.id,
      texto,
      criadoEm: t0 - atras,
      partes: extra.partes ?? [],
      threadId: extra.threadId ?? null,
    })
  const passos = (atras: number, ...t: string[]): Parte => ({
    tipo: 'passos',
    itens: t.map((x, i) => ({ texto: x, estado: 'feito', em: t0 - atras + i * 4000 })),
  })
  const [marina, caio] = [pessoas[1] as PessoaD, pessoas[2] as PessoaD]
  // menções a você (aparecem na caixa de entrada)
  m(
    produto.id,
    marina,
    '@Enrick consegue decidir a cor do botão principal até amanhã? O Teo precisa para fechar o PR.',
    3 * HORA,
  )
  m(
    produto.id,
    bia,
    '@Enrick terminei o teste no iPhone: o composer ainda some atrás do teclado quando a conversa tem thread aberta. Deixei os passos na tarefa #4.',
    50 * MIN,
  )

  // execuções passadas (para o uso e o histórico)
  const historico = (
    a: Agente,
    titulo: string,
    atras: number,
    estado: Execucao['estado'] = 'pronta',
    conversaId: string | null = null,
  ) => {
    const e = criaExecucao({ agenteId: a.id, pedido: titulo, titulo, conversaId, criadoEm: t0 - atras })
    Object.assign(e, {
      estado,
      tokensEntrada: 15_000 + Math.round(Math.random() * 90_000),
      tokensSaida: 2_000 + Math.round(Math.random() * 24_000),
      // quem pediu: em geral quem cuida do agente, às vezes outra pessoa do time
      pessoaId:
        Math.random() < 0.7
          ? (a.responsavelId ?? eu.id)
          : (['p-enrick', 'p-marina', 'p-caio', 'p-julia'][Math.floor(Math.random() * 4)] ?? eu.id),
      atualizadoEm: t0 - atras + 40_000,
      passos: [{ texto: 'Feito', estado: estado === 'falhou' ? 'falhou' : 'feito', em: t0 - atras }],
      ...(estado === 'falhou' ? { erro: 'O Ollama não respondeu em 60 s.' } : {}),
    })
    return e
  }
  const tarefasDia = [
    ['Resumo da manhã', 'Ata da reunião', 'Organizar a agenda', 'Responder o Caio', 'Plano do beta'],
    [
      'Revisar PR do composer',
      'Corrigir teste do motor',
      'Rodar o build',
      'Tela de rotinas',
      'Atualizar dependências',
    ],
    ['Comparar preços', 'Radar de concorrentes', 'Ler docs do Orbita', 'Fontes sobre aprovações'],
    ['Fechar custos do dia', 'Conferir assinaturas'],
    ['Testar tela de tarefas', 'Teste noturno do celular', 'Conferir tema claro'],
    ['Proposta Acme', 'Lista de contatos do beta'],
  ]
  for (let d = 0; d < 7; d++) {
    for (const [i, a] of [seiva, teo, ana, rui, bia, max].entries()) {
      const vezes = [3, 4, 2, 1, 2, 1][i] ?? 1
      for (let k = 0; k < vezes; k++) {
        if (a === max && d < 2) continue
        historico(
          a,
          tarefasDia[i]?.[(d * 3 + k) % (tarefasDia[i]?.length ?? 1)] ?? 'Pedido',
          d * DIA + (k + 1) * 2 * HORA + i * 7 * MIN,
          a === rui && d === 3 ? 'falhou' : 'pronta',
        )
      }
    }
  }

  // limites por pessoa: o Caio perto do dele, para a governança ter o que mostrar
  const gastoCaio = usoDaPessoa('p-caio').gasto
  ws.ajustes.limites = {
    padrao: 40,
    porCargo: { 'ct-vendas': 25 },
    porPessoa: { 'p-caio': Math.max(0.5, Math.round((gastoCaio / 0.86) * 100) / 100) },
    noLimite: 'parar',
    aviso80: true,
  }
  // quem pediu ajuda a quem hoje (as linhas tracejadas do mapa)
  for (const [de, para, vezes] of [
    [seiva, teo, 2],
    [teo, bia, 3],
    [ana, seiva, 1],
    [max, rui, 1],
  ] as const)
    for (let i = 0; i < vezes; i++)
      registra(
        'agente.chamou',
        `${de.nome} pediu ajuda a ${para.nome}`,
        { tipo: 'agente', id: de.id },
        { para: para.id },
      )

  // #geral
  m(
    geral.id,
    eu,
    'Bom dia, time! Semana de fechar o beta. Prioridade é o fluxo de aprovação e o celular.',
    2 * DIA + 3 * HORA,
  )
  m(geral.id, marina, 'Combinado. Vou revisar as telas de configurações hoje.', 2 * DIA + 2.8 * HORA)
  const custos = criaEntrega(
    rui,
    'custos-semana.md',
    'Custos de IA da semana',
    '# Custos de IA da semana\n\nRui · sexta\n\n| Agente | Execuções | Custo |\n|---|---|---|\n| Teo | 28 | R$ 41,20 |\n| Seiva | 21 | R$ 18,90 |\n| Ana | 14 | R$ 33,10 |\n| Bia | 14 | R$ 6,40 |\n| Rui | 7 | R$ 0,00 (Ollama) |\n\nTotal: R$ 99,60, 12% abaixo da semana passada.\n\n## Onde economizar\n\n- Ana usa o modelo maior até em buscas simples\n- Teo roda o build completo a cada teste\n',
    null,
  )
  custos.criadoEm = t0 - 1 * DIA - 5 * HORA
  // mais entregas de dias anteriores, para a Biblioteca ter o que o time produziu de verdade
  const antigas: [Agente, string, string, string, number][] = [
    [
      ana,
      'pesquisa/concorrentes.md',
      'Radar de concorrentes',
      '# Radar de concorrentes\n\nOrbita, Nimbo e Coucou: preços, apps e o que cada um faz melhor.\n',
      2,
    ],
    [
      ana,
      'pesquisa/precos.csv',
      'Preços dos concorrentes',
      'produto,plano,preco\nOrbita,Pro,20\nNimbo,Time,15\n',
      3,
    ],
    [
      teo,
      'notas/arquitetura-maquinas.md',
      'Como as máquinas ligam',
      '# Máquinas\n\nA máquina liga para o servidor por WebSocket.\n',
      4,
    ],
    [teo, 'scripts/limpa-cache.sh', 'Script para limpar o cache', '#!/bin/sh\nrm -rf .cache\n', 5],
    [
      bia,
      'qa/roteiro-celular.md',
      'Roteiro de testes no celular',
      '# Roteiro\n\n1. Abrir a conversa\n2. Mandar uma mensagem com o teclado aberto\n',
      6,
    ],
    [
      seiva,
      'atas/reuniao-produto.md',
      'Ata da reunião de produto',
      '# Ata\n\nDecidimos fechar o beta na sexta.\n',
      7,
    ],
    [
      max,
      'vendas/proposta-acme.md',
      'Proposta para a Acme',
      '# Proposta\n\nPlano Time para 12 pessoas.\n',
      9,
    ],
    [
      rui,
      'financeiro/assinaturas.csv',
      'Assinaturas do mês',
      'servico,valor\nAnthropic,320\nOpenAI,85\n',
      11,
    ],
  ]
  for (const [a, caminho, titulo, conteudo, dias] of antigas) {
    const en = criaEntrega(a, caminho, titulo, conteudo, null)
    en.criadoEm = t0 - dias * DIA - 3 * HORA
  }
  entregas.sort((x, y) => Number(y.fixada) - Number(x.fixada) || y.criadoEm - x.criadoEm)
  m(
    geral.id,
    rui,
    'Resumo de custos da semana: **R$ 99,60**, 12% abaixo da semana passada. A Ana é quem mais gasta por execução.',
    DIA + 5 * HORA,
    {
      partes: [
        passos(
          DIA + 5 * HORA,
          'Li o uso dos últimos 7 dias',
          'Calculei o custo por agente',
          'Escrevi custos-semana.md',
        ),
        {
          tipo: 'entrega',
          entregaId: custos.id,
          titulo: custos.titulo,
          formato: 'md',
          resumo: 'Total de R$ 99,60, com custo por agente e onde economizar.',
        },
      ],
    },
  )
  const fio = m(geral.id, caio, '@Seiva consegue juntar as decisões da reunião de ontem numa ata?', 5 * HORA)
  m(geral.id, seiva, 'Claro. Escrevi a ata com as 4 decisões e os responsáveis.', 5 * HORA - 2 * MIN, {
    threadId: fio.id,
    partes: [
      passos(
        5 * HORA,
        'Li as mensagens de ontem',
        'Separei decisões e responsáveis',
        'Escrevi ata-reuniao.md',
      ),
    ],
  })
  m(geral.id, caio, 'Perfeito, valeu!', 5 * HORA - 6 * MIN, { threadId: fio.id })
  disco(seiva.id).set(
    'ata-reuniao.md',
    '# Ata da reunião\n\n## Decisões\n\n- Beta fecha na sexta\n- Ouro só para "precisa de você"\n- Celular entra no beta\n- Convites ficam para depois\n',
  )
  m(
    geral.id,
    marina,
    'Subi as novas cores no Figma. Ouro só para o que precisa de você, como combinamos.',
    40 * MIN,
  )

  // #produto
  m(produto.id, eu, '@Ana pesquisa como Nimbo, Orbita e Construct mostram as aprovações?', 3 * DIA)
  m(
    produto.id,
    ana,
    'Pesquisei os três. O Nimbo é o mais claro: cartão na conversa com aprovar, recusar e aprovar sempre. O Orbita mostra só no painel lateral, fácil de perder.',
    3 * DIA - 6 * MIN,
    {
      partes: [
        passos(3 * DIA, 'Abri Nimbo', 'Abri orbita.dev', 'Abri construct.computer', 'Comparei os fluxos'),
      ],
    },
  )
  m(
    produto.id,
    marina,
    'Vamos de cartão na conversa + bloco "Precisa de você" no topo da lista.',
    3 * DIA - 30 * MIN,
  )
  m(
    produto.id,
    bia,
    'Testei o composer no celular: o botão de enviar some atrás do teclado no iPhone. Abri a tarefa #3.',
    7 * HORA,
    {
      partes: [
        passos(7 * HORA, 'Abri o app no iPhone 15', 'Reproduzi o problema 3 vezes', 'Criei a tarefa #3'),
      ],
    },
  )
  m(
    produto.id,
    teo,
    'Corrigi com `env(safe-area-inset-bottom)`. Mudança pequena, aqui o antes e depois:',
    3 * HORA,
    {
      partes: [
        {
          tipo: 'mudanca',
          titulo: 'Composer respeita a área segura',
          antes: 'padding-bottom: 12px',
          depois: 'padding-bottom: max(12px, env(safe-area-inset-bottom))',
          motivo: 'No iPhone o teclado cobria o botão de enviar.',
        },
      ],
    },
  )

  // pedidos entre agentes: um que voltou, um em andamento, um que venceu
  const pede = (
    de: Agente,
    para: Agente,
    pedido: string,
    atras: number,
    fim: Partial<Delegacao>,
    conversaId: string | null,
  ) => {
    const d: Delegacao = {
      id: novoId('dl'),
      workspaceId: ws.id,
      deAgenteId: de.id,
      paraAgenteId: para.id,
      origemExecucaoId: novoId('ex'),
      chamadaId: novoId('ch'),
      execucaoId: null,
      conversaId,
      pedido,
      contexto: '',
      espera: true,
      estado: 'concluida',
      resultado: '',
      erro: null,
      profundidade: 0,
      cadeia: [de.id],
      prazoEm: t0 - atras + 30 * MIN,
      criadoEm: t0 - atras,
      atualizadoEm: t0 - atras + 4 * MIN,
      ...fim,
    }
    delegacoes.push(d)
    return d
  }
  const d1 = pede(
    teo,
    bia,
    'Rodar o teste no celular da build 0.9.3 e dizer se o composer aparece com o teclado aberto',
    6 * HORA,
    {
      resultado: 'Testei no iPhone 15 e no Pixel 8: o composer fica visível com o teclado. Nada a corrigir.',
    },
    produto.id,
  )
  m(produto.id, teo, 'Pedi à Bia o teste no celular antes de soltar a 0.9.3.', 6 * HORA, {
    partes: [{ tipo: 'delegacao', delegacaoId: d1.id }],
  })
  m(
    produto.id,
    bia,
    'Testei no iPhone 15 e no Pixel 8: o composer fica visível com o teclado.',
    6 * HORA - 4 * MIN,
  )
  m(produto.id, teo, 'Perfeito, a Bia confirmou. Pode subir a 0.9.3.', 6 * HORA - 5 * MIN)
  const d2 = pede(
    seiva,
    rui,
    'Somar o gasto de IA da semana por agente e apontar quem passou do teto',
    25 * MIN,
    { estado: 'trabalhando', prazoEm: t0 + 20 * MIN, atualizadoEm: t0 - 2 * MIN },
    geral.id,
  )
  m(geral.id, seiva, 'Pedi ao Rui o gasto da semana; trago o resumo assim que ele responder.', 25 * MIN, {
    partes: [{ tipo: 'delegacao', delegacaoId: d2.id }],
  })
  pede(
    max,
    ana,
    'Levantar o preço dos três concorrentes para a proposta da Padaria Flor',
    2 * DIA,
    { estado: 'expirou', erro: 'sem resposta em 30 min', atualizadoEm: t0 - 2 * DIA + 30 * MIN },
    lancamento.id,
  )
  pede(
    seiva,
    teo,
    'Resumir o que mudou no motor esta semana para a ata',
    1 * DIA,
    {
      resultado:
        'Três mudanças: aprovações retomam do mesmo ponto, rotinas aceitam cron e entregas viram cartão.',
    },
    geral.id,
  )
  pede(
    teo,
    ana,
    'Ver como os concorrentes mostram o pedido de ok',
    3 * DIA,
    {
      resultado: 'Nimbo mostra o motivo, Orbita só o comando. Recomendo mostrar o motivo.',
      atualizadoEm: t0 - 3 * DIA + 9 * MIN,
    },
    produto.id,
  )
  delegacoes.sort((a, b) => b.criadoEm - a.criadoEm)

  // #lancamento
  m(lancamento.id, eu, 'Plano: beta fechado com 20 times na primeira semana.', 2 * DIA)
  m(
    lancamento.id,
    max,
    'Separei uma lista de 32 times que pediram acesso. Quer que eu escreva o convite?',
    2 * DIA - 20 * MIN,
  )

  // diretas
  const dLia = direta(seiva)
  dLia.criadoEm = t0 - 40 * DIA
  m(
    dLia.id,
    seiva,
    `Oi, Enrick! Eu sou a Seiva. Posso escrever documentos, organizar tarefas, marcar retornos e chamar outros agentes. Por onde começamos?`,
    40 * DIA,
  )
  // o braço direito: já mudou algo a pedido (com desfazer) e tem uma proposta esperando
  m(dLia.id, eu, 'Deixe o Max no modo automático, ele está pedindo ok para tudo', 3 * HORA)
  {
    const mu = aplicaDemo(
      { tipo: 'alterar_agente', agenteId: max.id, dados: { autonomia: { modo: 'automatico' } } },
      { tipo: 'agente', id: seiva.id },
      null,
      'pedia ok para cada e-mail; o verificador barra o que fugir do pedido',
    )
    mu.criadoEm = t0 - 3 * HORA + MIN
    m(
      dLia.id,
      seiva,
      'Pronto: o Max agora está no modo automático. Se não gostar, dá para desfazer aqui mesmo.',
      3 * HORA - MIN,
      {
        partes: [
          passos(3 * HORA, 'Vi como o Max está (ver_agente)', 'Mudei a autonomia do Max'),
          {
            tipo: 'mudanca',
            titulo: 'autonomia de Max',
            antes: 'herda do workspace (Equilibrado)',
            depois: 'Automático',
            motivo: mu.motivo,
            mudancaId: mu.id,
          },
        ],
      },
    )
  }
  m(dLia.id, eu, 'O Rui está gastando muito com relatórios simples. O que dá para fazer?', 50 * MIN)
  {
    const pr: Proposta = {
      id: novoId('pr'),
      workspaceId: ws.id,
      agenteId: seiva.id,
      execucaoId: null,
      conversaId: dLia.id,
      titulo: 'Baixar o custo do Rui',
      porque:
        'O Rui roda no modelo maior para tudo. Os relatórios de custo são repetitivos: um modelo menor e uma rotina semanal no lugar de pedidos avulsos resolvem.',
      itens: [
        {
          tipo: 'alterar_agente',
          agenteId: rui.id,
          dados: { modelo: 'claude-haiku-5-5', esforco: 'baixo', limiteMensal: 40 },
        },
        {
          tipo: 'criar_rotina',
          agenteId: rui.id,
          dados: {
            nome: 'Custos da semana',
            quando: '0 9 * * 1',
            instrucao: 'Feche os custos da semana e poste o resumo em #geral.',
          },
        },
      ],
      estado: 'aberta',
      decididaPor: null,
      decididaEm: null,
      erro: null,
      criadoEm: t0 - 48 * MIN,
    }
    propostasDemo.unshift(pr)
    m(dLia.id, seiva, 'Montei uma proposta com duas mudanças. Nada muda até você aplicar.', 48 * MIN, {
      partes: [
        passos(50 * MIN, 'Vi o gasto do Rui no mês', 'Li as rotinas e o modelo dele'),
        { tipo: 'proposta', propostaId: pr.id },
      ],
    })
  }
  m(dLia.id, eu, 'Me lembre amanhã de revisar o contrato com o Caio', 26 * HORA)
  m(dLia.id, seiva, 'Combinado. Volto amanhã às 09:00.', 26 * HORA - MIN, {
    partes: [passos(26 * HORA, 'Marquei um retorno')],
  })
  const plano = criaEntrega(
    seiva,
    'plano-da-semana.md',
    'Plano da semana',
    documento('Plano da semana', 'Organize a semana do beta', seiva),
    null,
  )
  plano.criadoEm = t0 - 3 * HORA
  plano.fixada = true
  m(dLia.id, eu, 'Organize a semana do beta num plano', 3 * HORA + 2 * MIN)
  m(dLia.id, seiva, 'Pronto. O plano está aqui embaixo, com o que já mudou e os próximos passos.', 3 * HORA, {
    partes: [
      passos(
        3 * HORA,
        'Li as tarefas abertas',
        'Juntei as decisões de #produto',
        'Escrevi plano-da-semana.md',
      ),
      {
        tipo: 'entrega',
        entregaId: plano.id,
        titulo: plano.titulo,
        formato: 'md',
        resumo: 'Três frentes da semana e o que vem depois do beta.',
      },
    ],
  })
  const memoBeta = memorias.find((x) => x.texto.startsWith('O beta fecha'))
  m(dLia.id, eu, 'Lembre que o beta fecha na sexta e a prioridade é aprovação e celular', 2 * DIA + 5 * MIN)
  if (memoBeta)
    m(dLia.id, seiva, 'Anotado. Vou lembrar disso nas próximas conversas.', 2 * DIA, {
      partes: [
        passos(2 * DIA, 'Guardar na memória'),
        { tipo: 'memoria', memoriaId: memoBeta.id, texto: memoBeta.texto },
      ],
    })
  dLia.lidaEm = t0 - 3 * HORA - MIN

  const dTeo = direta(teo)
  m(dTeo.id, eu, 'Teo, implementa o arrastar e soltar no quadro de tarefas e roda os testes', 25 * MIN)
  disco(teo.id).set('broto-chat/README.md', '# broto.chat\n\nOnde seus agentes brotam.\n')
  disco(teo.id).set('broto-chat/package.json', '{\n  "name": "broto-chat",\n  "private": true\n}\n')
  disco(teo.id).set(
    'notas/arrastar-e-soltar.md',
    '# Arrastar e soltar\n\n- usar a API nativa de drag\n- coluna destaca ao passar por cima\n- teclado: setas movem o cartão\n',
  )
  disco(teo.id).set(
    'notas/decisoes.md',
    '# Decisões técnicas\n\n- SQLite local primeiro\n- SSE em vez de WebSocket\n',
  )

  const dAna = direta(ana)
  m(dAna.id, eu, 'Ana, puxa os preços atuais do Nimbo pela API pública deles', 12 * MIN)
  disco(ana.id).set('fontes.md', '# Fontes\n\n- nimbo.dev/precos\n- orbita.dev/docs\n- construct.computer\n')

  const dRui = direta(rui)
  m(dRui.id, rui, 'Ajustei minha rotina de custos para sexta às 17h, como você pediu.', 2 * DIA, {
    partes: [
      {
        tipo: 'mudanca',
        titulo: 'Rotina "Custos da semana"',
        antes: 'toda segunda às 09:00',
        depois: 'toda sexta às 17:00',
        motivo: 'Pedido do Enrick em #geral.',
      },
    ],
  })
  m(dRui.id, rui, '', 4 * DIA, {
    partes: [{ tipo: 'erro', texto: 'O Ollama não respondeu em 60 s. Ele está rodando em localhost:11434?' }],
  })
  dRui.lidaEm = t0

  const dBia = direta(bia)
  m(dBia.id, bia, 'Terminei a rodada de testes no celular: 2 problemas, os dois viraram tarefa.', 6 * HORA)
  dBia.lidaEm = t0 - 7 * HORA

  const dMax = direta(max)
  m(dMax.id, max, 'Oi! Sou o Max, de vendas. Preparo propostas e acompanho contatos.', 6 * DIA)
  dMax.lidaEm = t0

  for (const c of [geral, produto, lancamento]) c.lidaEm = t0 - 6 * HORA
  geral.lidaEm = t0 - 4 * HORA

  // tarefas
  const tf = (titulo: string, estado: Tarefa['estado'], a: Agente | null, atras: number, descricao = '') => {
    const t = criaTarefa({
      titulo,
      estado,
      agenteId: a?.id ?? null,
      descricao,
      criadoEm: t0 - atras,
      atualizadoEm: t0 - atras / 2,
    })
    return t
  }
  tf(
    'Escrever o convite do beta',
    'a_fazer',
    max,
    2 * DIA,
    'Tom direto, 3 parágrafos, com o link de cadastro.',
  )
  Object.assign(tarefas[tarefas.length - 1] as Tarefa, {
    prazo: new Date(t0 + 2 * DIA).setHours(0, 0, 0, 0),
    prioridade: 'alta',
    comentarios: [
      {
        id: 'cm1',
        autorTipo: 'pessoa',
        autorId: 'p-marina',
        texto: 'Use o tom da página de cadastro.',
        em: t0 - DIA,
      },
    ],
  })
  tf('Revisar textos das telas vazias', 'a_fazer', null, DIA)
  tf(
    'Botão de enviar some atrás do teclado no iPhone',
    'feita',
    teo,
    7 * HORA,
    'Passos: abrir conversa no iPhone 15, tocar no composer, o botão some.',
  )
  const quadro = tf(
    'Arrastar e soltar no quadro de tarefas',
    'fazendo',
    teo,
    30 * MIN,
    'Com teclado também. Rodar os testes antes de mandar.',
  )
  // tarefa longa: o Teo planejou, já fez e conferiu dois itens e segue sozinho
  Object.assign(quadro, {
    voltas: 2,
    plano: [
      {
        id: '1',
        texto: 'Ler como o quadro guarda a ordem',
        feito: true,
        verificacao: 'li o código e os 4 testes do quadro',
      },
      {
        id: '2',
        texto: 'Arrastar com o mouse entre colunas',
        feito: true,
        verificacao: 'arrastei 5 cartões; a ordem volta igual depois de recarregar',
      },
      { id: '3', texto: 'Mover com o teclado (espaço e setas)', feito: false, verificacao: '' },
      { id: '4', texto: 'Rodar os testes e abrir o PR', feito: false, verificacao: '' },
    ],
    progresso: [
      { em: t0 - 40 * MIN, texto: 'Ordem salva por posição; li os testes do quadro.' },
      { em: t0 - 12 * MIN, texto: 'Arrastar com mouse pronto e conferido. Falta teclado e testes.' },
    ],
  })
  tf('Comparar preços dos concorrentes', 'fazendo', ana, 15 * MIN)
  tf('Relatório de custos de outubro', 'revisao', rui, 3 * DIA)
  tf('Testar a tela de rotinas no celular', 'a_fazer', bia, 5 * HORA)
  tf('Ata da reunião de produto', 'feita', seiva, 5 * HORA)
  tf('Plano da semana do beta', 'revisao', seiva, 3 * HORA)

  // rotinas
  const rt = (
    a: Agente,
    nome: string,
    quando: string,
    instrucao: string,
    conversaId: string | null,
    ultima?: number,
  ) => {
    const r = criaRotina({ agenteId: a.id, nome, quando, instrucao, conversaId, criadoEm: t0 - 20 * DIA })
    if (ultima) Object.assign(r, { ultimaEm: t0 - ultima, ultimoEstado: 'pronta' })
    return r
  }
  rt(
    seiva,
    'Resumo da manhã',
    '30 8 * * 1-5',
    'Resuma o que andou desde ontem e o que precisa de mim hoje.',
    dLia.id,
    11 * HORA,
  )
  rt(
    rui,
    'Custos da semana',
    '0 17 * * 5',
    'Some o custo de IA por agente e poste em #geral.',
    geral.id,
    DIA + 5 * HORA,
  )
  rt(
    bia,
    'Teste noturno do celular',
    '0 22 * * *',
    'Abra as telas principais no celular e registre o que quebrou.',
    dBia.id,
    20 * HORA,
  )
  rt(ana, 'Radar de concorrentes', '0 10 * * 1', 'Veja novidades de Nimbo, Orbita e Construct.', produto.id)
  const desligada = rt(
    max,
    'Follow-up de contatos',
    '0 14 * * 2,4',
    'Lembre dos contatos sem resposta há 3 dias.',
    dMax.id,
  )
  desligada.ativa = false
  desligada.proximaEm = null
  criaRotina({
    agenteId: max.id,
    nome: 'Novo contato no site',
    quando: 'webhook',
    gatilho: 'webhook',
    token: 'k3J9qPz2vX8mR4tL6wYc1nB5',
    proximaEm: null,
    instrucao: 'Leia o contato que chegou do formulário do site e prepare uma resposta.',
    conversaId: lancamento.id,
    ultimaEm: t0 - 5 * HORA,
    ultimoEstado: 'pronta',
  })
  // um retorno que dispara durante a visita
  criaRotina({
    agenteId: seiva.id,
    nome: 'Retorno: conferir se o Caio respondeu sobre o contrato',
    quando: 'uma vez',
    instrucao: 'Confira se o Caio respondeu sobre o contrato',
    conversaId: dLia.id,
    proximaEm: t0 + 3 * MIN,
  })

  // trabalho em curso: Teo implementando, Ana esperando aprovação
  const eTeo = criaExecucao({
    agenteId: teo.id,
    pedido: 'Implementa o arrastar e soltar no quadro de tarefas e roda os testes',
    titulo: 'Arrastar e soltar no quadro',
    conversaId: dTeo.id,
    tarefaId: quadro.id,
    criadoEm: t0 - 24 * MIN,
  })
  eTeo.estado = 'rodando'
  eTeo.passos = [
    { texto: 'Li Trabalho.tsx e o estilo do quadro', estado: 'feito', em: t0 - 23 * MIN },
    { texto: 'Escrevi o arrastar com a API nativa', estado: 'feito', em: t0 - 15 * MIN },
    { texto: 'Adicionei o teclado: setas movem o cartão', estado: 'rodando', em: t0 - 4 * MIN },
  ]
  teo.estado = 'trabalhando'
  teo.atividade = 'Adicionei o teclado: setas movem o cartão'
  teo.estadoDesde = t0 - 24 * MIN

  const eAna = criaExecucao({
    agenteId: ana.id,
    pedido: 'Puxa os preços atuais do Nimbo pela API pública deles',
    titulo: 'Preços do Nimbo',
    conversaId: dAna.id,
    criadoEm: t0 - 11 * MIN,
  })
  eAna.estado = 'esperando'
  eAna.passos = [
    { texto: 'Achei a documentação da API', estado: 'feito', em: t0 - 11 * MIN },
    { texto: 'Chamar api.nimbo.dev/v1/planos', estado: 'esperando', em: t0 - 10 * MIN },
  ]
  const apAna: Aprovacao = {
    id: novoId('ap'),
    workspaceId: ws.id,
    execucaoId: eAna.id,
    agenteId: ana.id,
    conversaId: dAna.id,
    ferramenta: 'chamar_api',
    argumentos: { url: 'https://api.nimbo.dev/v1/planos', metodo: 'GET' },
    titulo: 'Chamar api.nimbo.dev/v1/planos',
    resumo: 'GET https://api.nimbo.dev/v1/planos\nsem corpo, sem credenciais',
    risco: 'medio',
    motivo: 'Modo cuidadoso de Ana (muda algo)',
    liberavel: true,
    estado: 'pendente',
    decididaPor: null,
    decididaEm: null,
    criadoEm: t0 - 10 * MIN,
  }
  aprovacoes.push(apAna)
  m(dAna.id, ana, 'Achei a API pública. Vou chamar um endereço de fora, então preciso do seu ok.', 10 * MIN, {
    partes: [{ tipo: 'aprovacao', aprovacaoId: apAna.id }],
  }).execucaoId = eAna.id
  ana.estado = 'esperando'
  ana.atividade = apAna.titulo
  ana.estadoDesde = t0 - 10 * MIN

  // auditoria
  const ev = (tipo: string, resumo: string, atras: number, ator: PessoaD | Agente) =>
    eventos.push({
      id: novoId('ev'),
      workspaceId: ws.id,
      tipo,
      atorTipo: 'workspaceId' in ator ? 'agente' : 'pessoa',
      atorId: ator.id,
      iniciador: 'workspaceId' in ator ? 'nao_registrado' : 'pessoa',
      iniciadorId: 'workspaceId' in ator ? null : ator.id,
      resumo,
      dados: {},
      criadoEm: t0 - atras,
    })
  ev('aprovacao.pedida', 'Pediu: Chamar api.nimbo.dev/v1/planos', 10 * MIN, ana)
  ev('tarefa.movida', 'Moveu #4 para Fazendo', 24 * MIN, teo)
  ev('agente.alterado', 'Mudou acessos de Teo', 2 * HORA, eu)
  ev('aprovacao.aprovada', 'Aprovou: Rodar bun test', 7 * HORA, marina)
  ev('entrega.criada', 'Entregou Custos de IA da semana', DIA + 5 * HORA, rui)
  ev('rotina.alterada', 'Mudou o horário de Custos da semana', 2 * DIA, rui)
  ev('aprovacao.recusada', 'Recusou: Apagar pasta dist/', 3 * DIA, eu)
  ev('agente.criado', 'Criou o agente Max', 6 * DIA, eu)
  ev('agente.criado', 'Criou a agente Bia', 10 * DIA, marina)
  ev('pessoa.entrou', 'Caio Lima entrou no workspace', 12 * DIA, caio)
  ev('segredo.salvo', 'Salvou ANTHROPIC_API_KEY', 39 * DIA, eu)
  ev('workspace.criado', 'Criou o workspace Time Broto', 40 * DIA, eu)
  eventos.sort((a, b) => b.criadoEm - a.criadoEm)

  // o Teo continua de onde parou
  setTimeout(async () => {
    const ok = await anda(eTeo, teo, ['Rodei os testes do quadro', 'Conferi no celular'])
    if (!ok) return
    const conteudo =
      '# Arrastar e soltar\n\nTeo · hoje\n\n- Cartões arrastam entre colunas com a API nativa\n- Setas movem o cartão com o teclado\n- A coluna destaca ao passar por cima\n\nTestes: 36 passaram, 0 falharam.\n'
    const en = criaEntrega(teo, 'notas/entrega-arrastar.md', 'Arrastar e soltar no quadro', conteudo, eTeo.id)
    termina(
      eTeo,
      teo,
      'Pronto: o quadro aceita arrastar e soltar, com teclado também. Os 36 testes passaram. Deixei a tarefa em revisão.',
      [
        {
          tipo: 'entrega',
          entregaId: en.id,
          titulo: en.titulo,
          formato: 'md',
          resumo: 'O que mudou no quadro e o resultado dos testes.',
        },
      ],
    )
  }, 9000)
  filas.set(teo.id, espera(16_000))
  // a Ana espera a decisão
  filas.set(
    ana.id,
    new Promise<void>((fim) => {
      continuacoes.set(eAna.id, async () => {
        continuacoes.delete(eAna.id)
        const aprovada = apAna.estado === 'aprovada'
        salva(eAna, {
          estado: 'rodando',
          passos: eAna.passos.map((p) =>
            p.estado === 'esperando' ? { ...p, estado: aprovada ? 'feito' : 'falhou' } : p,
          ),
        })
        defineEstado(ana, 'trabalhando', aprovada ? 'Lendo a resposta da API' : 'Procurando outro caminho')
        await espera(1600)
        termina(
          eAna,
          ana,
          aprovada
            ? 'A API respondeu. Planos atuais do Nimbo:\n\n- **Grátis**: 1 agente, 100 execuções/mês\n- **Time**: R$ 49 por pessoa, agentes ilimitados\n- **Empresa**: sob consulta, com SSO\n\nQuer que eu compare com o nosso plano no documento de preços?'
            : 'Tudo bem, não chamei a API. Posso ler a página de preços pública no lugar, se preferir.',
          [],
        )
        fim()
      })
    }),
  )
}

semeia()

// agendador: retornos e rotinas vencidas
setInterval(() => {
  for (const r of rotinas) {
    if (!r.ativa || !r.proximaEm || r.proximaEm > agora()) continue
    disparaRotina(r)
  }
}, 5000)

function disparaRotina(r: Rotina, manual = false) {
  const a = agente(r.agenteId)
  if (!a) return
  const conversaId = r.conversaId ?? direta(a).id
  const e = criaExecucao({
    agenteId: a.id,
    pedido: `Rotina agendada: ${r.instrucao}`,
    titulo: r.nome,
    conversaId,
    rotinaId: r.id,
  })
  r.ultimaEm = agora()
  if (r.quando === 'uma vez') {
    if (!manual) {
      r.ativa = false
      r.proximaEm = null
    }
    if (/caio|contrato/i.test(r.instrucao)) {
      // retorno com resposta própria
      e.rotinaId = null
      e.pedido = 'Rotina agendada: confira o contrato'
    }
  } else if (!manual) r.proximaEm = proxima(r.quando, agora() + MIN, ws.ajustes.fuso)
  avisa({ tipo: 'rotina', rotina: r })
  avisa({ tipo: 'execucao', execucao: e })
  if (/caio|contrato/i.test(r.instrucao)) {
    filas.set(
      a.id,
      (filas.get(a.id) ?? Promise.resolve()).then(async () => {
        salva(e, { estado: 'rodando' })
        defineEstado(a, 'pensando', r.nome)
        await espera(1200)
        if (!(await anda(e, a, ['Li as mensagens do Caio em #geral']))) return
        termina(
          e,
          a,
          'Voltei, como combinado: o Caio ainda não respondeu sobre o contrato. Quer que eu mande um lembrete para ele em #geral?',
          [],
        )
        r.ultimoEstado = 'pronta'
        avisa({ tipo: 'rotina', rotina: r })
      }),
    )
    return
  }
  enfileira(e)
}

// ---- a API

type Corpo = Record<string, unknown>
interface Pedido {
  metodo: string
  partes: string[]
  busca: URLSearchParams
  corpo: Corpo
}

const exige = <T>(x: T | null | undefined, msg = 'Não encontrado.'): T => {
  if (x === null || x === undefined) throw new ErroPedido(404, msg)
  return x
}

function painel() {
  return {
    workspace: ws,
    cargo: eu.cargo,
    permissoes: TODAS_PERMISSOES,
    escopo: 'tudo' as const,
    membros: membrosDemo(),
    setores: [...setores].sort((a, b) => a.ordem - b.ordem),
    cargosTime,
    meuUso: usoDaPessoa(eu.id),
    agentes: agentes.filter((a) => !a.arquivado),
    conversas: conversas
      .map(conversaParaLista)
      .sort((a, b) => a.tipo.localeCompare(b.tipo) || a.nome.localeCompare(b.nome)),
    aprovacoes: aprovacoes.filter((a) => a.estado === 'pendente'),
    propostas: propostasDemo.filter((x) => x.estado === 'aberta'),
    habilidades: [...habilidades].sort((a, b) => b.usos - a.usos || a.titulo.localeCompare(b.titulo)),
    conexoes,
    provedores: PROVEDORES,
    grupos: GRUPOS_FERRAMENTAS,
    maquinas,
  }
}

function precoDemo(agenteId: string, entrada: number, saida: number) {
  const a = agente(agenteId)
  return a ? (custo(a.provedor, a.modelo, entrada, saida, ws.ajustes.precos) ?? 0) : 0
}
function donoDemo(agenteId: string) {
  return agente(agenteId)?.responsavelId ?? null
}

function usoDaPessoa(pessoaId: string) {
  const m = membrosDemo().find((x) => x.id === pessoaId)
  const desde = inicioDoMes()
  const u = somaUsoPorPessoa(
    execucoes.filter((e) => e.criadoEm >= desde),
    precoDemo,
    donoDemo,
  ).find((x) => x.pessoaId === pessoaId)
  const lim = m ? limiteDe(m, ws.ajustes.limites) : { valor: null, origem: 'padrao' as const }
  return {
    gasto: u?.gasto ?? 0,
    pedidos: u?.pedidos ?? 0,
    limite: lim.valor,
    origem: lim.origem,
    noLimite: ws.ajustes.limites.noLimite,
  }
}

function conta() {
  if (!logado) return { pessoa: null, primeiroAcesso: false }
  const { cargo: _, ...pessoa } = eu
  return { pessoa, workspaces: [{ ...ws, cargo: eu.cargo }] }
}

function enviaMensagem(conv: (typeof conversas)[number], texto: string, threadId: string | null) {
  if (!texto.trim()) throw new ErroPedido(400, 'Escreva alguma coisa.')
  const m = criaMensagem({
    conversaId: conv.id,
    threadId,
    autorTipo: 'pessoa',
    autorId: eu.id,
    texto: texto.trim(),
  })
  conv.lidaEm = agora()
  avisa({ tipo: 'mensagem', conversaId: conv.id, mensagem: m })
  const alvos = new Map<string, Agente>()
  if (conv.tipo === 'direta' && conv.agenteId) {
    const a = agente(conv.agenteId)
    if (a && !a.arquivado) alvos.set(a.id, a)
  }
  for (const [, n] of texto.matchAll(/@([\p{L}\d_-]+)/gu)) {
    const a = n ? agentePorNome(n) : null
    if (a) {
      alvos.set(a.id, a)
      adicionaParticipante(conv.id, { tipo: 'agente', id: a.id })
    }
  }
  let pedido = texto
  let titulo: string | undefined
  const barra = texto.trim().match(/^\/([a-z0-9-]+)\b\s*([\s\S]*)$/)
  const h = barra ? habilidades.find((x) => x.nome === barra[1]) : undefined
  if (h) {
    h.usos++
    avisa({ tipo: 'habilidade', habilidade: h })
    pedido = `Habilidade /${h.nome}: ${h.titulo}${barra?.[2] ? ` · ${barra[2]}` : ''}`
    titulo = h.titulo
  }
  for (const a of alvos.values()) {
    const e = criaExecucao({
      agenteId: a.id,
      conversaId: conv.id,
      threadId,
      pessoaId: eu.id,
      pedido,
      ...(titulo ? { titulo } : {}),
    })
    avisa({ tipo: 'execucao', execucao: e })
    enfileira(e)
  }
  return m
}

function decide(ap: Aprovacao, decisao: 'aprovada' | 'recusada', sempre: boolean) {
  if (ap.estado !== 'pendente') throw new ErroPedido(409, 'Essa aprovação já foi decidida.')
  Object.assign(ap, { estado: decisao, decididaPor: eu.id, decididaEm: agora() })
  avisa({ tipo: 'aprovacao', aprovacao: ap })
  registra(`aprovacao.${decisao}`, `${decisao === 'aprovada' ? 'Aprovou' : 'Recusou'}: ${ap.titulo}`, {
    tipo: 'pessoa',
    id: eu.id,
  })
  if (sempre && decisao === 'aprovada' && ap.liberavel) {
    const a = agente(ap.agenteId)
    if (a && !a.sempreAprovado.includes(ap.ferramenta)) {
      a.sempreAprovado = [...a.sempreAprovado, ap.ferramenta]
      avisa({ tipo: 'agente', agente: a })
    }
  }
  continuacoes.get(ap.execucaoId)?.()
  return ap
}

function para(e: Execucao) {
  if (['pronta', 'falhou', 'parada'].includes(e.estado)) return e
  paradas.add(e.id)
  salva(e, { estado: 'parada' })
  fechaDelegacaoDemo(e, 'cancelada', 'uma pessoa parou o trabalho')
  for (const ap of aprovacoes) {
    if (ap.execucaoId === e.id && ap.estado === 'pendente') {
      Object.assign(ap, { estado: 'recusada', decididaEm: agora() })
      avisa({ tipo: 'aprovacao', aprovacao: ap })
    }
  }
  const a = agente(e.agenteId)
  if (a) defineEstado(a, 'parado')
  continuacoes.delete(e.id)
  return e
}

/** Resumo de volta de exemplo (#292): 2 esperando (1 aprovação), 1 falhou e 5 feitos. */
function resumoDeExemplo() {
  const vazio = { mostrar: false, fora: 0, grupos: { esperando: [], falhou: [], feito: [] }, total: 0 }
  if (typeof location === 'undefined' || new URLSearchParams(location.search).get('resumo') !== '1')
    return vazio
  const h = 3_600_000
  const it = (n: number, tipo: string, titulo: string, autor: string, horas: number) => ({
    chave: `exemplo-resumo-${n}`,
    tipo,
    titulo,
    autor,
    em: agora() - horas * h,
  })
  const grupos = {
    esperando: [
      it(1, 'aprovacao', 'Chamar api.nimbo.dev/v1/planos', 'Ana', 1),
      it(2, 'mencao', 'Davi mencionou você em #produto', 'Davi', 2),
    ],
    falhou: [it(3, 'falha', 'A rotina de backup não terminou', 'Téo', 3)],
    feito: [
      it(4, 'entrega', 'Resumo da semana pronto', 'Ana', 1),
      it(5, 'entrega', 'Planilha de custos atualizada', 'Davi', 2),
      it(6, 'wiki', 'Página "Como lançar" revisada', 'Davi', 3),
      it(7, 'entrega', 'Capturas da tela de login', 'Téo', 4),
      it(8, 'entrega', 'Notas da reunião com a Bia', 'Ana', 5),
    ],
  }
  return { mostrar: true, fora: 6 * h, grupos, total: 8 }
}

function trata(p: Pedido): [number, unknown] {
  const [r0, r1, r2, r3, r4, r5, r6] = p.partes
  const b = p.corpo
  const m = p.metodo

  if (r0 === 'health') return [200, { ok: true, versao: 'demo' }]
  if (r0 === 'sso' && r1 === 'descobrir') {
    const d = (p.busca.get('email') ?? '').split('@')[1]?.toLowerCase() ?? ''
    return [
      200,
      ws.ajustes.sso.ativo && ws.ajustes.sso.dominios.includes(d)
        ? [{ id: ws.id, nome: ws.nome, exigir: ws.ajustes.sso.exigir }]
        : [],
    ]
  }
  if (r0 === 'convite') {
    const cv = exige(
      convites.find((x) => x.token === r1 && !x.aceitoEm),
      'Este convite já foi usado ou foi cancelado.',
    )
    if (r2 === 'aceitar') {
      cv.aceitoEm = agora()
      return [200, { workspaceId: ws.id, workspaces: [{ ...ws, cargo: eu.cargo }] }]
    }
    return [200, { workspace: ws.nome, email: cv.email, cargo: cv.cargo }]
  }
  if (r0 === 'workspaces' && m === 'POST')
    throw new ErroPedido(409, 'Na demonstração há um workspace só. Instale o broto.chat para ter vários.')
  if (r0 === 'conta') {
    if (!r1 && m === 'PATCH') {
      if (typeof b.nome === 'string' && b.nome.trim()) eu.nome = b.nome.trim()
      if (b.foto !== undefined) eu.foto = (b.foto as string | null) ?? null
      if (b.idioma) eu.idioma = b.idioma as PessoaD['idioma']
      return [200, conta().pessoa]
    }
    if (!r1) return [200, conta()]
    if (r1 === 'senha') {
      if (String(b.nova ?? '').length < 8)
        throw new ErroPedido(400, 'a senha precisa de pelo menos 8 caracteres')
      // com 2FA ligado, trocar a senha também pede o código (#597)
      if (eu.doisFatores) codigoDemo(b.codigo)
      let tokensApagados = 0
      for (let i = sessoesDemo.length - 1; i >= 0; i--) {
        const s = sessoesDemo[i]
        if (!s || s.atual) continue
        if (s.tipo === 'navegador' || b.apagarTokens === true) {
          if (s.tipo === 'token') tokensApagados++
          sessoesDemo.splice(i, 1)
        }
      }
      const tokensMantidos = sessoesDemo.filter((s) => s.tipo === 'token').length
      return [200, { ok: true, tokensApagados, tokensMantidos }]
    }
    if (r1 === 'sessoes') {
      if (m === 'DELETE') {
        const i = sessoesDemo.findIndex((x) => x.id === r2)
        if (i < 0) throw new ErroPedido(404, 'Sessão não encontrada.')
        sessoesDemo.splice(i, 1)
        return [200, { ok: true }]
      }
      return [200, sessoesDemo]
    }
    if (r1 === 'tokens') {
      const token = `brt_demo${Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => (x % 36).toString(36)).join('')}`
      sessoesDemo.push({
        id: novoId('tk'),
        tipo: 'token',
        nome: String(b.nome ?? 'Token'),
        criadoEm: agora(),
        usadoEm: null,
        expiraEm: null,
        atual: false,
      })
      return [201, { token }]
    }
    if (r1 === 'dois-fatores') {
      if (r2 === 'iniciar') {
        const segredo = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP'
        return [
          200,
          { segredo, link: `otpauth://totp/broto.chat:${eu.email}?secret=${segredo}&issuer=broto.chat` },
        ]
      }
      if (r2 === 'ligar') {
        if (eu.doisFatores)
          throw new ErroPedido(409, 'O 2FA já está ligado. Desligue antes de trocar o autenticador.')
        if (!/^\d{6}$/.test(String(b.codigo ?? '').replace(/\s/g, '')))
          throw new ErroPedido(400, 'Digite os 6 números do app.')
        eu.doisFatores = true
        return [200, conta().pessoa]
      }
      if (r2 === 'desligar') {
        codigoDemo(b.codigo)
        eu.doisFatores = false
        return [200, conta().pessoa]
      }
    }
    if (r1 === 'sair') {
      logado = false
      return [200, { ok: true }]
    }
    if (r1 === 'entrar' || r1 === 'cadastro') {
      logado = true
      return [r1 === 'cadastro' ? 201 : 200, conta()]
    }
  }
  if (r0 !== 'w') throw new ErroPedido(404, 'Não encontrado.')
  if (!logado) throw new ErroPedido(401, 'Entre na sua conta.')
  if (r1 !== ws.id) throw new ErroPedido(404, 'Workspace não encontrado.')

  switch (r2) {
    case 'pessoas':
      return [
        200,
        {
          membros: membrosDemo(),
          convites: convites.filter((x) => !x.aceitoEm),
          email: false,
        },
      ]
    case 'convites': {
      if (m === 'DELETE') {
        const i = convites.findIndex((x) => x.id === r3)
        if (i >= 0) convites.splice(i, 1)
        return [200, { ok: true }]
      }
      const email = String(b.email ?? '')
        .trim()
        .toLowerCase()
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new ErroPedido(400, 'E-mail inválido.')
      if (pessoas.some((x) => x.email === email)) throw new ErroPedido(409, 'Essa pessoa já está no time.')
      const cv: Convite = {
        id: novoId('cv'),
        workspaceId: ws.id,
        email,
        cargo: b.cargo === 'admin' ? 'admin' : 'membro',
        token: Array.from(crypto.getRandomValues(new Uint8Array(18)), (x) => (x % 36).toString(36)).join(''),
        criadoPor: eu.id,
        criadoEm: agora(),
        aceitoEm: null,
      }
      convites.unshift(cv)
      registra('pessoa.convidada', `Convidou ${email}`, { tipo: 'pessoa', id: eu.id })
      return [201, { convite: cv, link: `${location.origin}/convite/${cv.token}`, enviado: false }]
    }
    case 'membros': {
      const alvo = exige(
        pessoas.find((x) => x.id === r3),
        'Essa pessoa não está no time.',
      )
      const donos = pessoas.filter((x) => x.cargo === 'dono').length
      if (m === 'PATCH') {
        if (Array.isArray(b.setores) || b.escopo !== undefined) {
          if (Array.isArray(b.setores))
            alvo.setores = (b.setores as string[]).filter((id) => setores.some((s) => s.id === id))
          if (b.escopo !== undefined) alvo.escopo = (b.escopo as Escopo | null) ?? null
          registra('pessoa.visao', `Mudou o que ${alvo.nome} vê`, { tipo: 'pessoa', id: eu.id })
          avisa({ tipo: 'membros' })
        }
        if (Array.isArray(b.cargos)) {
          alvo.cargos = (b.cargos as string[]).filter((id) => cargosTime.some((c) => c.id === id))
          registra('pessoa.cargo', `Mudou os cargos de ${alvo.nome}`, { tipo: 'pessoa', id: eu.id })
          avisa({ tipo: 'membros' })
        }
        const cargo = b.cargo as PessoaD['cargo'] | undefined
        if (cargo && cargo !== alvo.cargo) {
          if (alvo.cargo === 'dono' && cargo !== 'dono' && donos < 2)
            throw new ErroPedido(409, 'O time precisa de pelo menos um dono.')
          alvo.cargo = cargo
          registra('pessoa.cargo', `Mudou ${alvo.nome} para ${cargo}`, { tipo: 'pessoa', id: eu.id })
          avisa({ tipo: 'membros' })
        }
        return [200, membrosDemo()]
      }
      if (m === 'DELETE') {
        if (alvo.cargo === 'dono' && donos < 2)
          throw new ErroPedido(409, 'O time precisa de pelo menos um dono. Passe a posse antes de sair.')
        pessoas.splice(pessoas.indexOf(alvo), 1)
        registra('pessoa.saiu', `Tirou ${alvo.nome} do time`, { tipo: 'pessoa', id: eu.id })
        return [200, { ok: true }]
      }
      break
    }
    case 'preferencias':
      if (m === 'PUT') preferencias = b as unknown as Preferencias
      return [200, preferencias]
    case 'exportar':
      return [
        200,
        {
          formato: 'broto.chat/1',
          exportadoEm: new Date().toISOString(),
          workspace: ws,
          membros: pessoas,
          agentes: agentes.map((a) => ({ ...a, memorias: memorias.filter((x) => x.agenteId === a.id) })),
          conversas: conversas.map((c) => ({
            ...c,
            mensagens: mensagens.filter((x) => x.conversaId === c.id),
          })),
          tarefas,
          rotinas: rotinas.map(({ token: _, ...x }) => x),
          habilidades,
          entregas,
          cofre,
          auditoria: eventos,
        },
      ]
    case 'mensagens': {
      const msg = exige(
        mensagens.find((x) => x.id === r3),
        'Mensagem não encontrada.',
      )
      if (msg.autorTipo !== 'pessoa' || msg.autorId !== eu.id)
        throw new ErroPedido(403, 'Só dá para editar as suas mensagens.')
      const texto = String(b.texto ?? '').trim()
      if (!texto) throw new ErroPedido(400, 'Escreva alguma coisa.')
      msg.texto = texto
      avisa({ tipo: 'mensagem-alterada', conversaId: msg.conversaId, mensagem: msg })
      return [200, msg]
    }
    case undefined:
      if (m === 'DELETE')
        throw new ErroPedido(409, 'Na demonstração não dá para apagar o workspace. Em um broto.chat seu, dá.')
      if (m === 'PATCH') {
        if (typeof b.nome === 'string') ws.nome = b.nome
        if (b.ajustes) Object.assign(ws.ajustes, b.ajustes)
        registra('workspace.alterado', 'Mudou os ajustes do workspace', { tipo: 'pessoa', id: eu.id })
        return [200, ws]
      }
      return [200, painel()]

    case 'nuvens':
      return [
        200,
        {
          publico: true,
          provedores: NUVENS_DEMO.map((n) => ({ ...n, temChave: cofre.some((c) => c.nome === n.chave) })),
        },
      ]

    case 'maquinas': {
      if (!r3) {
        if (m === 'POST' && b.tipo === 'nuvem') {
          const n = NUVENS_DEMO.find((x) => x.id === b.provedor)
          if (!n) throw new ErroPedido(400, 'Escolha o provedor de nuvem.')
          if (!cofre.some((c) => c.nome === n.chave))
            throw new ErroPedido(400, `Guarde a chave da API em ${n.chave} no cofre antes.`)
          const mq = criaMaquinaDemo(String(b.nome ?? '').trim() || `VPS na ${n.nome}`, 'nuvem', false)
          mq.nuvem = {
            provedor: n.id,
            idExterno: String(Math.floor(Math.random() * 9e8)),
            regiao: String(b.regiao ?? n.regioes[0]?.id),
            tamanho: String(b.tamanho ?? n.tamanhos[0]?.id),
            ip: null,
          }
          avisa({ tipo: 'maquina', maquina: mq })
          // na demonstração a VPS "sobe" em segundos
          setTimeout(() => {
            if (!maquinas.includes(mq) || !mq.nuvem) return
            mq.nuvem = { ...mq.nuvem, ip: `203.0.113.${10 + maquinas.length}` }
            avisa({ tipo: 'maquina', maquina: mq })
          }, 2500)
          setTimeout(() => {
            if (!maquinas.includes(mq)) return
            Object.assign(mq, {
              estado: 'ligada',
              ultimoSinal: agora(),
              sistema: {
                so: 'Linux',
                host: `broto-vps`,
                cpus: 2,
                memoriaMb: 4096,
                tela: true,
                navegador: true,
                versao: '0.1.0',
              },
            })
            avisa({ tipo: 'maquina', maquina: mq })
          }, 6000)
          return [201, { maquina: mq }]
        }
        if (m === 'POST') {
          const tipo = String(b.tipo ?? 'conectada') as Maquina['tipo']
          const mq = criaMaquinaDemo(String(b.nome ?? '').trim() || 'Nova máquina', tipo, tipo === 'servidor')
          avisa({ tipo: 'maquina', maquina: mq })
          const token = `bm_${Math.random().toString(36).slice(2, 14)}`
          return [
            201,
            tipo === 'conectada' ? { maquina: mq, token, comando: comandoMaquina(token) } : { maquina: mq },
          ]
        }
        return [200, maquinas]
      }
      const mq = exige(maquinas.find((x) => x.id === r3))
      if (r4 === 'token' && m === 'POST') {
        const token = `bm_${Math.random().toString(36).slice(2, 14)}`
        return [200, { token, comando: comandoMaquina(token) }]
      }
      if (r4 === 'tela' && r5 && r6 === 'uso') {
        exige(agente(r5))
        const outro = agentes.find((a) => a.id !== r5)
        const t = agora()
        const atual = {
          conversaId: null,
          conversaTitulo: 'Revisar o PR 149',
          agenteId: r5,
          em: t - 4_000,
          acoes: 6,
        }
        const recente = { conversaId: null, agenteId: outro?.id ?? r5, em: t - 70_000, acoes: 3 }
        return [200, { agora: t, janelaMs: 120_000, atual, ultimo: atual, recentes: [atual, recente] }]
      }
      if (r4 === 'tela' && r5) {
        exige(agente(r5))
        return [200, estadoTelaDemo(mq.id, r5)]
      }
      if (r4 === 'saude') {
        if (mq.estado !== 'ligada') throw new ErroPedido(409, 'A máquina está desligada.')
        const total = mq.sistema?.memoriaMb ?? 8192
        const ativos = agentes.filter((a) => a.maquinaId === mq.id && a.estado !== 'parado').length
        return [
          200,
          {
            carga: Math.round((0.18 + ativos * 0.22 + Math.random() * 0.08) * 100) / 100,
            memoriaUsadaMb: Math.round(total * (0.34 + ativos * 0.12)),
            memoriaMb: total,
            disco: { usadoGb: 41.2, totalGb: 120 },
            ligadaHa: Math.round((agora() - (mq.ultimoSinal ?? agora()) + 3 * DIA) / 1000),
            telas: agentes.filter((a) => a.maquinaId === mq.id).length,
          },
        ]
      }
      if (r4 === 'reiniciar') {
        registra(
          'maquina.reiniciada',
          `Reiniciou ${mq.nome}`,
          { tipo: 'pessoa', id: eu.id },
          { maquinaId: mq.id },
        )
        return [200, { ok: true }]
      }
      if (r4 === 'registro') {
        const dela = agentes.filter((a) => a.maquinaId === mq.id)
        const acoes: [string, Ordem['tipo'], number][] = [
          ['Abriu github.com/broto-chat/broto/pulls', 'navegador', 4],
          ['Leu a página', 'pagina', 5],
          ['Clicou em "Files changed"', 'pagina', 7],
          ['Rodou: bun test', 'exec', 22],
          ['Rodou: git status', 'exec', 31],
          ['Apertou ctrl+l', 'teclado', 48],
          ['Digitou 24 caracteres', 'teclado', 49],
        ]
        return [
          200,
          {
            eventos: eventos.filter((e) => e.dados.maquinaId === mq.id),
            ordens: dela.length
              ? acoes.map(([resumo, tipo, min], i) => ({
                  em: agora() - min * MIN,
                  agenteId: dela[i % dela.length]?.id ?? null,
                  tipo,
                  resumo,
                  ok: !(tipo === 'exec' && min === 22 && dela.length > 1),
                  erro: null,
                  ms: tipo === 'exec' ? 1800 + i * 300 : 240 + i * 40,
                }))
              : [],
          },
        ]
      }
      if (m === 'PATCH') {
        if (typeof b.nome === 'string' && b.nome.trim()) mq.nome = b.nome.trim()
        avisa({ tipo: 'maquina', maquina: mq })
        return [200, mq]
      }
      if (m === 'DELETE') {
        maquinas.splice(maquinas.indexOf(mq), 1)
        for (const a of agentes)
          if (a.maquinaId === mq.id) {
            a.maquinaId = null
            avisa({ tipo: 'agente', agente: a })
          }
        return [200, { ok: true }]
      }
      return [200, mq]
    }

    case 'cofre': {
      if (!r3) {
        if (m === 'POST') {
          const nome = String(b.nome ?? '').trim()
          if (!nome) throw new ErroPedido(400, 'Dê um nome.')
          if (b.tipo === 'chave' && !/^[A-Z][A-Z0-9_]{0,63}$/.test(nome))
            throw new ErroPedido(400, 'Nome de chave em MAIÚSCULAS_COM_SUBLINHADO.')
          if (cofre.some((x) => x.nome.toLowerCase() === nome.toLowerCase()))
            throw new ErroPedido(409, `Já existe ${nome} no cofre.`)
          const it = criaItemCofreDemo({
            ...(b as Partial<ItemCofre>),
            tipo: b.tipo === 'login' ? 'login' : 'chave',
            nome,
          })
          return [201, it]
        }
        return [200, [...cofre].sort((x, y) => x.nome.localeCompare(y.nome))]
      }
      const it = exige(cofre.find((x) => x.id === r3))
      if (r4 === 'historico')
        return [200, eventos.filter((e) => e.tipo.startsWith('cofre.') && e.dados.itemId === it.id)]
      if (m === 'PATCH') {
        const { valor, ...resto } = b as Partial<ItemCofre> & { valor?: string }
        Object.assign(it, resto, { atualizadoEm: agora() })
        registra(
          'cofre.alterado',
          valor ? `Trocou o valor de ${it.nome}` : `Mudou ${Object.keys(resto).join(', ')} de ${it.nome}`,
          { tipo: 'pessoa', id: eu.id },
          { itemId: it.id },
        )
        avisa({ tipo: 'cofre', item: it })
        return [200, it]
      }
      if (m === 'DELETE') {
        cofre.splice(cofre.indexOf(it), 1)
        return [200, { ok: true }]
      }
      return [200, it]
    }

    // a demonstração não guarda visitas: o resumo só aparece com ?resumo=1, para ver e capturar
    case 'resumo':
      return [200, m === 'GET' ? resumoDeExemplo() : { ok: true }]

    case 'caixa': {
      if (r3 === 'vista' && m === 'POST') caixaEstado.vistaEm = agora()
      if (r3 === 'arquiva' && m === 'POST')
        caixaEstado.arquivadas = [...new Set([...caixaEstado.arquivadas, ...((b.chaves as string[]) ?? [])])]
      const desde = agora() - 14 * DIA
      const itens = montaCaixa({
        pessoa: eu,
        agentes,
        conversas,
        pessoas,
        aprovacoes,
        mensagens: mensagens.filter((x) => x.criadoEm >= desde && x.texto.includes('@')),
        execucoes,
        entregas,
        tarefas,
        paginas,
        desde,
      }).filter((i) => i.pendente || !caixaEstado.arquivadas.includes(i.chave))
      return [200, { itens, vistaEm: caixaEstado.vistaEm }]
    }

    case 'inicio': {
      const inicioDoDia = new Date().setHours(0, 0, 0, 0)
      return [
        200,
        {
          aprovacoes: aprovacoes.filter((a) => a.estado === 'pendente'),
          ativas: execucoes.filter((e) => ['rodando', 'na_fila', 'esperando'].includes(e.estado)),
          entregas: entregas.slice(0, 6),
          rotinas: rotinas
            .filter(
              (r) =>
                (r.proximaEm && r.proximaEm < inicioDoDia + DIA) || (r.ultimaEm && r.ultimaEm >= inicioDoDia),
            )
            .map(comDescricao),
        },
      ]
    }

    case 'agentes': {
      if (!r3) {
        if (m === 'POST') {
          const nome = String(b.nome ?? '').trim()
          if (!nome) throw new ErroPedido(400, 'Dê um nome ao agente.')
          if (agentePorNome(nome)) throw new ErroPedido(409, `Já existe um agente chamado ${nome}.`)
          const a = criaAgente({ ...(b as Partial<Agente>), nome })
          registra('agente.criado', `Criou o agente ${a.nome}`, { tipo: 'pessoa', id: eu.id })
          avisa({ tipo: 'agente', agente: a })
          const dm = direta(a)
          const oi = criaMensagem({
            conversaId: dm.id,
            autorTipo: 'agente',
            autorId: a.id,
            texto: `Oi! Sou ${a.nome}${a.funcao ? `, de ${a.funcao.toLowerCase()}` : ''}. Me diga o que precisa: posso escrever documentos, criar tarefas e marcar retornos.`,
          })
          dm.lidaEm = oi.criadoEm
          avisa({ tipo: 'conversa', conversa: conversaParaLista(dm) })
          return [201, { agente: a, conversaId: dm.id }]
        }
        return [200, agentes.filter((a) => p.busca.get('arquivados') === '1' || !a.arquivado)]
      }
      if (r3 === 'lote' && m === 'POST') {
        const feitos: Agente[] = []
        const recusados: { id: string; nome: string; motivo: string }[] = []
        for (const it of b.itens as (Partial<Agente> & { id: string })[]) {
          const a = agente(it.id)
          if (!a) continue
          const { id: _, ...mud } = it
          if (mud.respondeA && criaCiclo(a.id, mud.respondeA, agentes)) {
            recusados.push({ id: a.id, nome: a.nome, motivo: 'fecharia um ciclo' })
            continue
          }
          Object.assign(a, mud)
          feitos.push(a)
          avisa({ tipo: 'agente', agente: a })
        }
        if (feitos.length)
          registra(
            'agente.lote',
            `Mudou ${feitos.length === 1 ? feitos[0]?.nome : `${feitos.length} agentes`} de uma vez`,
            { tipo: 'pessoa', id: eu.id },
          )
        return [200, { feitos, recusados }]
      }
      const a = exige(agente(r3))
      if (!r4) {
        if (m === 'PATCH') {
          const novo = b as Partial<Agente>
          if (novo.nome && novo.nome.toLowerCase() !== a.nome.toLowerCase() && agentePorNome(novo.nome))
            throw new ErroPedido(409, `Já existe um agente chamado ${novo.nome}.`)
          if (novo.respondeA && criaCiclo(a.id, novo.respondeA, agentes))
            throw new ErroPedido(409, 'Assim um agente acabaria respondendo a si mesmo.')
          const antes = Object.fromEntries(Object.keys(novo).map((k) => [k, a[k as keyof Agente]]))
          Object.assign(a, novo)
          registra(
            'agente.alterado',
            `Mudou ${Object.keys(novo).join(', ')} de ${a.nome}`,
            { tipo: 'pessoa', id: eu.id },
            { agenteId: a.id, antes },
          )
          avisa({ tipo: 'agente', agente: a })
          return [200, a]
        }
        const semana = agora() - 7 * DIA
        const meus = execucoes.filter((e) => e.agenteId === a.id).sort((x, y) => y.criadoEm - x.criadoEm)
        const daSemana = meus.filter((e) => e.criadoEm >= semana)
        return [
          200,
          {
            agente: a,
            execucoes: meus.slice(0, 20),
            rotinas: rotinas.filter((r) => r.agenteId === a.id).map(comDescricao),
            uso: {
              execucoes: daSemana.length,
              entrada: daSemana.reduce((x, e) => x + e.tokensEntrada, 0),
              saida: daSemana.reduce((x, e) => x + e.tokensSaida, 0),
            },
          },
        ]
      }
      if (r4 === 'arquivar') {
        if (ws.ajustes.principalId === a.id) ws.ajustes.principalId = null
        Object.assign(a, { arquivado: true, estado: 'dormindo' })
        registra('agente.arquivado', `Arquivou ${a.nome}`, { tipo: 'pessoa', id: eu.id })
        avisa({ tipo: 'agente', agente: a })
        return [200, a]
      }
      if (r4 === 'conversa') return [200, conversaParaLista(direta(a))]
      if (r4 === 'duplicar') {
        let n = `${a.nome} 2`
        for (let i = 3; agentePorNome(n); i++) n = `${a.nome} ${i}`
        const {
          id: _i,
          nome: _n,
          estado: _e,
          atividade: _at,
          estadoDesde: _ed,
          criadoEm: _c,
          pausado: _p,
          maquinaId: _m,
          ...resto
        } = a
        const novo = criaAgente({ ...resto, nome: n })
        registra('agente.criado', `Duplicou ${a.nome} como ${n}`, { tipo: 'pessoa', id: eu.id })
        avisa({ tipo: 'agente', agente: novo })
        const dm = direta(novo)
        avisa({ tipo: 'conversa', conversa: conversaParaLista(dm) })
        return [201, { agente: novo, conversaId: dm.id }]
      }
      if (r4 === 'versoes')
        return [
          200,
          eventos
            .filter(
              (e) =>
                e.tipo === 'agente.alterado' &&
                e.dados.agenteId === a.id &&
                typeof (e.dados.antes as { instrucoes?: unknown } | undefined)?.instrucoes === 'string',
            )
            .map((e) => ({
              em: e.criadoEm,
              por: pessoas.find((x) => x.id === e.atorId)?.nome ?? 'Sistema',
              instrucoes: (e.dados.antes as { instrucoes: string }).instrucoes,
            })),
        ]
      if (r4 === 'memoria' && r5 === 'organizar' && m === 'POST') {
        // a mesma curadoria sem modelo do motor: o que se repete vira uma lembrança só
        const minhas = memorias.filter((x) => x.agenteId === a.id && x.estado === 'ativa')
        const antes = minhas.length
        const vistas: typeof minhas = []
        for (const x of minhas) {
          const igual = vistas.find((v) => mesmaLembranca(v.texto, x.texto))
          if (igual && x.origem === 'agente') memorias.splice(memorias.indexOf(x), 1)
          else vistas.push(x)
        }
        const depois = memorias.filter((x) => x.agenteId === a.id && x.estado === 'ativa').length
        return [200, { antes, depois, juntadas: 0, removidas: antes - depois }]
      }
      if (r4 === 'memorias') {
        if (m === 'POST') {
          const texto = String(b.texto ?? '').trim()
          if (!texto) throw new ErroPedido(400, 'Escreva o que o agente deve lembrar.')
          const nova = criaMemoria(a, texto.slice(0, 500), 'pessoa')
          avisa({ tipo: 'memoria', memoria: nova })
          return [201, nova]
        }
        return [200, memorias.filter((x) => x.agenteId === a.id)]
      }
      if (r4 === 'arquivos') {
        const pasta = (p.busca.get('pasta') ?? '.').replace(/^\.\/?/, '').replace(/\/$/, '')
        const pre = pasta ? `${pasta}/` : ''
        const itens = new Map<string, { nome: string; pasta: boolean; tamanho: number }>()
        for (const [caminho, conteudo] of disco(a.id)) {
          if (!caminho.startsWith(pre)) continue
          const resto = caminho.slice(pre.length)
          const [primeiro, ...mais] = resto.split('/')
          if (!primeiro) continue
          itens.set(
            primeiro,
            mais.length
              ? { nome: primeiro, pasta: true, tamanho: 0 }
              : { nome: primeiro, pasta: false, tamanho: new Blob([conteudo]).size },
          )
        }
        return [
          200,
          [...itens.values()].sort(
            (x, y) => Number(y.pasta) - Number(x.pasta) || x.nome.localeCompare(y.nome),
          ),
        ]
      }
      break
    }

    case 'conversas': {
      if (!r3) {
        if (m === 'POST') {
          const nome = String(b.nome ?? '')
            .trim()
            .replace(/^#/, '')
            .toLowerCase()
            .replace(/\s+/g, '-')
          if (!nome) throw new ErroPedido(400, 'Dê um nome ao canal.')
          const parts: Participante[] = [
            ...pessoas.map((x) => ({ tipo: 'pessoa' as const, id: x.id })),
            ...((b.agentes as string[] | undefined) ?? [])
              .filter((id) => agente(id))
              .map((id) => ({ tipo: 'agente' as const, id })),
          ]
          const c = criaConversa('canal', nome, parts, { descricao: String(b.descricao ?? '') })
          const lista = conversaParaLista(c)
          avisa({ tipo: 'conversa', conversa: lista })
          return [201, lista]
        }
        break
      }
      const conv = exige(
        conversas.find((c) => c.id === r3),
        'Conversa não encontrada.',
      )
      if (r4 === 'refazer') {
        const lista = mensagens
          .filter((x) => x.conversaId === conv.id)
          .sort((x, y) => x.criadoEm - y.criadoEm)
        const pedido = [...lista].reverse().find((x) => x.autorTipo === 'pessoa')
        if (!pedido) throw new ErroPedido(400, 'Não há pedido para refazer.')
        const quem =
          conv.agenteId ??
          [...lista].reverse().find((x) => x.autorTipo === 'agente' && x.criadoEm > pedido.criadoEm)?.autorId
        const a = exige(quem ? agente(quem) : null, 'Nenhum agente para refazer.')
        const e = criaExecucao({
          agenteId: a.id,
          conversaId: conv.id,
          threadId: (b.threadId as string | null) ?? null,
          pedido: pedido.texto,
          titulo: resumoDe(pedido.texto),
        })
        avisa({ tipo: 'execucao', execucao: e })
        enfileira(e)
        return [201, e]
      }
      if (!r4) {
        if (m === 'DELETE') {
          if (conv.tipo !== 'canal') throw new ErroPedido(400, 'Só canais podem ser apagados.')
          conversas.splice(conversas.indexOf(conv), 1)
          registra('conversa.apagada', `Apagou o canal #${conv.nome}`, { tipo: 'pessoa', id: eu.id })
          return [200, { ok: true }]
        }
        if (m === 'PATCH') {
          if (typeof b.nome === 'string') conv.nome = b.nome
          if (typeof b.descricao === 'string') conv.descricao = b.descricao
          if (Array.isArray(b.permissoes)) {
            conv.permissoes = b.permissoes as Conversa['permissoes']
            registra('conversa.permissoes', `Mudou as permissões de #${conv.nome}`, {
              tipo: 'pessoa',
              id: eu.id,
            })
          }
          avisa({ tipo: 'conversa', conversa: conversaParaLista(conv) })
          return [200, conversaParaLista(conv)]
        }
        return [200, { conversa: conversaParaLista(conv), participantes: participantes.get(conv.id) ?? [] }]
      }
      if (r4 === 'participantes') {
        const alvo = { tipo: b.tipo as Participante['tipo'], id: String(b.id) }
        if (b.remover)
          participantes.set(
            conv.id,
            (participantes.get(conv.id) ?? []).filter((x) => !(x.tipo === alvo.tipo && x.id === alvo.id)),
          )
        else adicionaParticipante(conv.id, alvo)
        avisa({ tipo: 'conversa', conversa: conversaParaLista(conv) })
        return [200, participantes.get(conv.id) ?? []]
      }
      if (r4 === 'lida') {
        conv.lidaEm = agora()
        return [200, { ok: true }]
      }
      if (r4 === 'mensagens') {
        if (m === 'POST')
          return [201, enviaMensagem(conv, String(b.texto ?? ''), (b.threadId as string | null) ?? null)]
        const thread = p.busca.get('thread')
        const lista = thread
          ? mensagens.filter((x) => x.conversaId === conv.id && (x.threadId === thread || x.id === thread))
          : mensagens.filter((x) => x.conversaId === conv.id && !x.threadId).map(comRespostas)
        return [200, lista.sort((x, y) => x.criadoEm - y.criadoEm).slice(-100)]
      }
      break
    }

    case 'execucoes': {
      if (!r3) {
        const estados = p.busca.get('estados')?.split(',').filter(Boolean)
        return [
          200,
          execucoes
            .filter((e) => !estados || estados.includes(e.estado))
            .sort((x, y) => y.criadoEm - x.criadoEm)
            .slice(0, 100),
        ]
      }
      const e = exige(execucoes.find((x) => x.id === r3))
      if (r4 === 'parar') return [200, para(e)]
      if (r4 === 'detalhe') {
        // a demonstração não tem caixa nem registro de efeitos: o pedido faz as vezes do evento
        const evento = {
          id: `ev-${e.id}`,
          workspaceId: ws.id,
          agenteId: e.agenteId,
          tipo: e.rotinaId ? 'rotina' : e.tarefaId ? 'tarefa' : 'mensagem',
          chave: null,
          conversaId: e.conversaId,
          threadId: e.threadId,
          pessoaId: e.pessoaId,
          tarefaId: e.tarefaId,
          rotinaId: e.rotinaId,
          texto: e.pedido,
          titulo: e.titulo,
          estado: 'feito',
          execucaoId: e.id,
          prontoEm: e.criadoEm,
          criadoEm: e.criadoEm,
        }
        return [
          200,
          {
            execucao: e,
            eventos: e.delegacaoId ? [] : [evento],
            efeitos: [],
            delegacoes: delegacoes.filter((d) => d.origemExecucaoId === e.id),
            origem: e.delegacaoId ? (delegacoes.find((d) => d.id === e.delegacaoId) ?? null) : null,
          },
        ]
      }
      break
    }

    case 'mudancas': {
      if (!r3 && m === 'GET') {
        const alvo = p.busca.get('alvo')
        return [200, mudancasDemo.filter((x) => !alvo || x.alvoId === alvo)]
      }
      const mu = exige(mudancasDemo.find((x) => x.id === r3))
      if (r4 === 'desfazer' && m === 'POST') {
        if (mu.desfeitaEm) throw new ErroPedido(409, 'Esta mudança já foi desfeita.')
        const volta: Mudanca = {
          ...mu,
          id: novoId('mu'),
          acao: 'desfazer',
          autorTipo: 'pessoa',
          autorId: eu.id,
          antes: mu.depois,
          depois: mu.antes ?? { arquivado: true },
          propostaId: null,
          motivo: 'desfez pela tela',
          criadoEm: agora(),
        }
        const a = mu.alvoTipo === 'agente' ? agente(mu.alvoId) : undefined
        if (a && mu.acao === 'criar') a.arquivado = true
        else if (a) Object.assign(a, mu.antes)
        else if (mu.alvoTipo === 'workspace') Object.assign(ws.ajustes, mu.antes)
        else if (mu.alvoTipo === 'rotina') {
          const i = rotinas.findIndex((r) => r.id === mu.alvoId)
          if (i >= 0) rotinas.splice(i, 1)
        } else desfazEquipeDemo(mu)
        if (a) avisa({ tipo: 'agente', agente: a })
        mu.desfeitaEm = agora()
        mu.desfeitaPor = eu.id
        mudancasDemo.unshift(volta)
        avisa({ tipo: 'mudanca', mudanca: volta })
        return [200, volta]
      }
      break
    }

    case 'propostas': {
      if (!r3 && m === 'GET') return [200, propostasDemo]
      const pr = exige(propostasDemo.find((x) => x.id === r3))
      if (pr.estado !== 'aberta') throw new ErroPedido(409, 'Esta proposta já foi decidida.')
      if (r4 === 'aplicar' && m === 'POST') {
        for (const item of pr.itens) aplicaDemo(item, { tipo: 'pessoa', id: eu.id }, pr.id, pr.titulo)
        Object.assign(pr, { estado: 'aplicada', decididaPor: eu.id, decididaEm: agora() })
      } else if (r4 === 'recusar' && m === 'POST') {
        Object.assign(pr, { estado: 'recusada', decididaPor: eu.id, decididaEm: agora() })
      } else break
      avisa({ tipo: 'proposta', proposta: pr })
      return [200, pr]
    }

    case 'scim': {
      const url = `https://broto.exemplo.com/scim/v2/${ws.id}`
      if (!r3 && m === 'GET') return [200, { url, token: scimToken }]
      if (r3 === 'token' && m === 'POST') {
        scimToken = { criadoEm: agora(), usadoEm: null }
        return [201, { token: `scim_demo_${novoId('t')}`, url }]
      }
      if (r3 === 'token' && m === 'DELETE') {
        scimToken = null
        return [200, { ok: true }]
      }
      break
    }

    case 'sso': {
      if (!r3 && m === 'GET')
        return [
          200,
          {
            segredoGuardado: ssoSegredo,
            volta: `https://broto.exemplo.com/api/sso/${ws.id}/volta`,
            entrar: '',
          },
        ]
      if (r3 === 'segredo' && m === 'PUT') {
        ssoSegredo = Boolean(b.valor)
        return [200, { segredoGuardado: ssoSegredo }]
      }
      if (r3 === 'testar' && m === 'POST') {
        const e = String(b.emissor ?? '')
        return [
          200,
          /^https:\/\/(login\.microsoftonline\.com|accounts\.google\.com|[\w-]+\.okta\.com)/.test(e)
            ? { ok: true, emissor: e }
            : { ok: false, erro: 'Na demonstração só os endereços do Google, Microsoft e Okta respondem.' },
        ]
      }
      break
    }

    case 'delegacoes': {
      if (!r3) {
        const abertas = p.busca.get('abertas') === '1'
        return [200, delegacoes.filter((d) => !abertas || DELEGACAO_ABERTA.includes(d.estado))]
      }
      const d = exige(delegacoes.find((x) => x.id === r3))
      if (r4 === 'cancelar' && m === 'POST') {
        if (!DELEGACAO_ABERTA.includes(d.estado)) throw new ErroPedido(409, 'Esse pedido já terminou.')
        const x = execucoes.find((y) => y.id === d.execucaoId)
        if (x) para(x)
        if (DELEGACAO_ABERTA.includes(d.estado)) {
          Object.assign(d, { estado: 'cancelada', erro: 'cancelado por uma pessoa', atualizadoEm: agora() })
          avisa({ tipo: 'delegacao', delegacao: d })
          esperasDelegacao.get(d.id)?.(d)
        }
        return [200, d]
      }
      return [200, d]
    }

    case 'aprovacoes': {
      if (!r3) {
        const estado = p.busca.get('estado')
        return [200, aprovacoes.filter((a) => !estado || a.estado === estado)]
      }
      const ap = exige(aprovacoes.find((x) => x.id === r3))
      if (ap.ferramenta === 'cofre_pedir' && b.decisao !== 'recusada') {
        if (ap.estado !== 'pendente') throw new ErroPedido(409, 'Essa aprovação já foi decidida.')
        if (!b.valor) throw new ErroPedido(400, 'Digite o valor para guardar.')
        const args = ap.argumentos as { tipo?: string; nome?: string; site?: string; motivo?: string }
        const nome = String(args.nome ?? 'CHAVE')
        const existe = cofre.find((x) => x.nome.toLowerCase() === nome.toLowerCase())
        if (existe)
          Object.assign(existe, {
            atualizadoEm: agora(),
            ...(b.usuario ? { usuario: String(b.usuario) } : {}),
          })
        else
          criaItemCofreDemo({
            tipo: args.tipo === 'login' ? 'login' : 'chave',
            nome,
            site: args.site ?? '',
            usuario: String(b.usuario ?? ''),
            descricao: args.motivo ?? '',
            agentes: [ap.agenteId],
          })
      }
      return [200, decide(ap, b.decisao === 'recusada' ? 'recusada' : 'aprovada', Boolean(b.sempre))]
    }

    case 'tarefas': {
      if (!r3) {
        if (m === 'POST') {
          const titulo = String(b.titulo ?? '').trim()
          if (!titulo) throw new ErroPedido(400, 'Dê um título à tarefa.')
          const t = criaTarefa({
            titulo,
            descricao: String(b.descricao ?? ''),
            agenteId: (b.agenteId as string | null) ?? null,
            prazo: typeof b.prazo === 'number' ? b.prazo : null,
            prioridade: b.prioridade === 'alta' || b.prioridade === 'baixa' ? b.prioridade : 'normal',
          })
          avisa({ tipo: 'tarefa', tarefa: t })
          return [201, t]
        }
        return [200, [...tarefas].sort((a, b) => b.numero - a.numero)]
      }
      if (r3 === 'arquivar-feitas') {
        for (const t of tarefas.filter((x) => x.estado === 'feita' && !x.arquivada)) {
          t.arquivada = true
          avisa({ tipo: 'tarefa', tarefa: t })
        }
        return [200, { ok: true }]
      }
      const t = exige(tarefas.find((x) => x.id === r3))
      if (r4 === 'comecar') {
        const a = agente(t.agenteId ?? '')
        if (!a) throw new ErroPedido(400, 'Escolha um agente para a tarefa.')
        const conv = t.conversaId ?? direta(a).id
        const e = criaExecucao({
          agenteId: a.id,
          conversaId: conv,
          tarefaId: t.id,
          pedido: `Tarefa #${t.numero}: ${t.titulo}${t.descricao ? `\n\n${t.descricao}` : ''}`,
          titulo: t.titulo,
        })
        Object.assign(t, { estado: 'fazendo', atualizadoEm: agora() })
        avisa({ tipo: 'tarefa', tarefa: t })
        avisa({ tipo: 'execucao', execucao: e })
        enfileira(e)
        return [201, e]
      }
      if (r4 === 'comentarios') {
        const texto = String(b.texto ?? '').trim()
        if (!texto) throw new ErroPedido(400, 'Escreva o comentário.')
        t.comentarios = [
          ...t.comentarios,
          { id: novoId('cm'), autorTipo: 'pessoa', autorId: eu.id, texto, em: agora() },
        ]
        t.atualizadoEm = agora()
        avisa({ tipo: 'tarefa', tarefa: t })
        return [201, t]
      }
      if (m === 'DELETE') {
        tarefas.splice(tarefas.indexOf(t), 1)
        return [200, { ok: true }]
      }
      if (m === 'PATCH') {
        Object.assign(t, b, { atualizadoEm: agora() })
        avisa({ tipo: 'tarefa', tarefa: t })
        return [200, t]
      }
      break
    }

    case 'rotinas': {
      if (!r3) {
        if (m === 'POST') {
          const webhook = b.gatilho === 'webhook'
          const quando = webhook ? 'webhook' : String(b.quando ?? '').trim()
          if (!webhook && valida(quando) !== null)
            throw new ErroPedido(400, 'expressão cron inválida: use 5 campos, como 0 9 * * 1-5')
          exige(agente(String(b.agenteId)), 'Agente não encontrado.')
          const r = criaRotina({
            agenteId: String(b.agenteId),
            nome: String(b.nome ?? 'Rotina'),
            quando,
            ...(webhook
              ? {
                  gatilho: 'webhook' as const,
                  proximaEm: null,
                  token: Array.from(crypto.getRandomValues(new Uint8Array(18)), (x) =>
                    (x % 36).toString(36),
                  ).join(''),
                }
              : {}),
            instrucao: String(b.instrucao ?? ''),
            conversaId: (b.conversaId as string | null) ?? null,
          })
          avisa({ tipo: 'rotina', rotina: r })
          return [201, comDescricao(r)]
        }
        return [200, rotinas.map(comDescricao)]
      }
      const r = exige(rotinas.find((x) => x.id === r3))
      if (r4 === 'execucoes') return [200, execucoes.filter((e) => e.rotinaId === r.id).slice(0, 30)]
      if (r4 === 'rodar') {
        disparaRotina(r, true)
        return [200, { ok: true }]
      }
      if (m === 'DELETE') {
        rotinas.splice(rotinas.indexOf(r), 1)
        return [200, { ok: true }]
      }
      if (m === 'PATCH') {
        if (b.quando !== undefined && valida(String(b.quando)) !== null)
          throw new ErroPedido(400, 'expressão cron inválida')
        Object.assign(r, b)
        if ((b.quando || b.ativa) && r.quando !== 'uma vez' && r.gatilho === 'agenda')
          r.proximaEm = proxima(r.quando, agora(), ws.ajustes.fuso)
        if (b.ativa === false) r.proximaEm = r.quando === 'uma vez' ? r.proximaEm : null
        avisa({ tipo: 'rotina', rotina: r })
        return [200, comDescricao(r)]
      }
      break
    }

    case 'conexoes': {
      if (!r3) {
        if (m === 'POST') {
          const app = String(b.app ?? 'mcp')
          const nome = String(b.nome ?? CATALOGO_APPS.find((x) => x.id === app)?.nome ?? 'App')
          const c = criaConexao(app, {
            nome,
            ...(typeof b.url === 'string' ? { url: b.url } : {}),
            ...(Array.isArray(b.args) ? { args: b.args as string[] } : {}),
            ...(b.transporte ? { transporte: b.transporte as Conexao['transporte'] } : {}),
            ...(b.autenticacao ? { autenticacao: b.autenticacao as Conexao['autenticacao'] } : {}),
          })
          const quem = (b.agentes as string[] | undefined) ?? agentes.map((x) => x.id)
          for (const ag of agentes) {
            if (!quem.includes(ag.id)) continue
            ag.acessos = { ...ag.acessos, [`app:${c.id}`]: 'escrever' }
            avisa({ tipo: 'agente', agente: ag })
          }
          registra('conexao.criada', `Adicionou a conexão ${c.nome}`, { tipo: 'pessoa', id: eu.id })
          avisa({ tipo: 'conexao', conexao: c })
          return [201, { conexao: c, entrar: null }]
        }
        return [200, conexoes]
      }
      const c = exige(conexoes.find((x) => x.id === r3))
      if (r4 === 'testar') {
        Object.assign(c, { estado: 'ligada', erro: null, atualizadoEm: agora() })
        if (!c.ferramentas.length) c.ferramentas = FERRAMENTAS_DEMO[c.app] ?? FERRAMENTAS_DEMO.mcp ?? []
        avisa({ tipo: 'conexao', conexao: c })
        return [200, { conexao: c, entrar: null }]
      }
      if (m === 'DELETE') {
        conexoes.splice(conexoes.indexOf(c), 1)
        for (const ag of agentes) {
          if (`app:${c.id}` in ag.acessos) {
            const { [`app:${c.id}`]: _, ...resto } = ag.acessos
            ag.acessos = resto
            avisa({ tipo: 'agente', agente: ag })
          }
        }
        avisa({ tipo: 'conexao', conexao: c, removida: true })
        return [200, { ok: true }]
      }
      if (typeof b.nome === 'string') c.nome = b.nome
      if (b.ligada === false) c.estado = 'desligada'
      if (b.ligada === true) {
        c.estado = 'ligada'
        c.erro = null
      }
      c.atualizadoEm = agora()
      avisa({ tipo: 'conexao', conexao: c })
      return [200, c]
    }

    case 'memorias': {
      const me = exige(memorias.find((x) => x.id === r3))
      if (m === 'DELETE') {
        memorias.splice(memorias.indexOf(me), 1)
        avisa({ tipo: 'memoria', memoria: me, removida: true })
        return [200, { ok: true }]
      }
      Object.assign(me, {
        ...(typeof b.texto === 'string' ? { texto: b.texto } : {}),
        ...(b.estado ? { estado: b.estado } : {}),
      })
      avisa({ tipo: 'memoria', memoria: me })
      return [200, me]
    }

    case 'wiki': {
      if (!r3) {
        if (m === 'POST') {
          const titulo = String(b.titulo ?? '').trim()
          if (!titulo) throw new ErroPedido(400, 'falta o título')
          confereDemo(b)
          const p = criaPagina(
            titulo,
            String(b.corpo ?? ''),
            { tipo: 'pessoa', id: eu.id },
            {
              tipo: String(b.tipo ?? 'nota'),
              resumo: String(b.resumo ?? ''),
              tags: (b.tags as string[] | undefined) ?? [],
              setorId: (b.setorId as string | null | undefined) ?? null,
            },
          )
          registra('wiki.criada', `Registrou ${p.titulo} no cérebro`, { tipo: 'pessoa', id: eu.id })
          avisa({ tipo: 'pagina', pagina: p })
          return [201, p]
        }
        return [200, paginas]
      }
      const p = exige(paginas.find((x) => x.id === r3))
      if (r4 === 'revisao' && m === 'POST') {
        const aceita = b.acao === 'aceitar'
        if (p.estado === 'sugerida') {
          if (aceita)
            Object.assign(p, { estado: 'ativa', revisadaEm: agora(), editorTipo: 'pessoa', editorId: eu.id })
          else paginas.splice(paginas.indexOf(p), 1)
        } else if (p.proposta) {
          if (aceita)
            Object.assign(p, {
              titulo: p.proposta.titulo,
              resumo: p.proposta.resumo,
              corpo: p.proposta.corpo,
              atualizadoEm: agora(),
              revisadaEm: agora(),
              editorTipo: 'pessoa',
              editorId: eu.id,
            })
          p.proposta = null
        } else throw new ErroPedido(409, 'Não há nada para revisar nesta nota.')
        registra(
          aceita ? 'cerebro.aceito' : 'cerebro.descartado',
          `${aceita ? 'Aceitou' : 'Descartou'} a sugestão em "${p.titulo}"`,
          {
            tipo: 'pessoa',
            id: eu.id,
          },
        )
        const ficou = paginas.includes(p)
        avisa(ficou ? { tipo: 'pagina', pagina: p } : { tipo: 'pagina', pagina: p, removida: true })
        return [200, ficou ? p : { ok: true }]
      }
      if (r4 === 'confirmar' && m === 'POST') {
        p.revisadaEm = agora()
        avisa({ tipo: 'pagina', pagina: p })
        return [200, p]
      }
      if (m === 'DELETE') {
        paginas.splice(paginas.indexOf(p), 1)
        avisa({ tipo: 'pagina', pagina: p, removida: true })
        return [200, { ok: true }]
      }
      if (m === 'PATCH') {
        const novo = b as Partial<PaginaWiki>
        if (novo.slug !== undefined) {
          const s = nomeDeSlug(novo.slug)
          if (!s) throw new ErroPedido(400, 'Endereço inválido.')
          if (s !== p.slug && paginas.some((x) => x.slug === s))
            throw new ErroPedido(409, `Já existe a página ${s}.`)
          p.slug = s
        }
        if (novo.titulo !== undefined) p.titulo = String(novo.titulo).trim() || p.titulo
        if (novo.corpo !== undefined) p.corpo = String(novo.corpo)
        if (novo.fixada !== undefined) p.fixada = Boolean(novo.fixada)
        confereDemo(b)
        for (const k of ['tipo', 'resumo', 'tags', 'setorId', 'estado'] as const)
          if (novo[k] !== undefined) Object.assign(p, { [k]: novo[k] })
        if (novo.corpo !== undefined || novo.titulo !== undefined || novo.resumo !== undefined)
          p.revisadaEm = agora()
        p.editorTipo = 'pessoa'
        p.editorId = eu.id
        p.atualizadoEm = agora()
        ordenaPaginas()
        avisa({ tipo: 'pagina', pagina: p })
        return [200, p]
      }
      return [200, p]
    }

    case 'cerebro': {
      const r = ws.ajustes.cerebro
      if (r3 === 'busca') {
        const q = p.busca.get('q') ?? ''
        const tipo = p.busca.get('tipo')
        return [
          200,
          paginas
            .filter((x) => x.estado !== 'arquivada' && (!tipo || x.tipo === tipo))
            .map((x) => ({ x, n: pontuaNota(x, q) }))
            .filter((y) => y.n > 0)
            .sort((a, b) => b.n - a.n)
            .slice(0, 30)
            .map(({ x }) => ({ id: x.id, trecho: trechoDe(x.corpo, q) })),
        ]
      }
      if (r3 === 'saude') return [200, saudeDo(paginas, r)]
      if (r3 === 'exportar')
        return [
          200,
          {
            regras: r,
            arquivos: paginas.filter((x) => x.estado !== 'sugerida').map((x) => paraMarkdown(x, r)),
          },
        ]
      if (r3 === 'importar' && m === 'POST') {
        let criadas = 0
        let atualizadas = 0
        const recusadas: { caminho: string; motivo: string }[] = []
        for (const a of (b.arquivos as { caminho: string; conteudo: string }[]) ?? []) {
          if (!/\.md$/i.test(a.caminho)) continue
          const n = deMarkdown(a.caminho, a.conteudo, r)
          const motivos = confereSensivel(`${n.titulo}\n${n.resumo}\n${n.corpo}`, r.nuncaGuardar)
          if (motivos.length) {
            recusadas.push({ caminho: a.caminho, motivo: motivos.join('; ') })
            continue
          }
          const existe = paginas.find((x) => x.slug === n.slug)
          if (existe) {
            Object.assign(existe, {
              titulo: n.titulo,
              resumo: n.resumo,
              corpo: n.corpo,
              tipo: n.tipo,
              tags: n.tags,
              atualizadoEm: agora(),
            })
            atualizadas++
          } else {
            criaPagina(
              n.titulo,
              n.corpo,
              { tipo: 'pessoa', id: eu.id },
              { slug: slugLivre(n.slug), tipo: n.tipo, resumo: n.resumo, tags: n.tags },
            )
            criadas++
          }
        }
        ordenaPaginas()
        for (const x of paginas) avisa({ tipo: 'pagina', pagina: x })
        registra('cerebro.importado', `Importou ${criadas + atualizadas} notas para o cérebro`, {
          tipo: 'pessoa',
          id: eu.id,
        })
        return [200, { criadas, atualizadas, recusadas }]
      }
      break
    }

    case 'habilidades': {
      if (!r3) {
        if (m === 'POST') {
          const nome = nomeDeHabilidade(String(b.nome ?? ''))
          if (!nome) throw new ErroPedido(400, 'nome inválido')
          if (habilidades.some((x) => x.nome === nome))
            throw new ErroPedido(409, `Já existe a habilidade /${nome}.`)
          const h = criaHabilidade({
            nome,
            titulo: String(b.titulo ?? nome),
            descricao: String(b.descricao ?? ''),
            instrucao: String(b.instrucao ?? ''),
            agenteId: (b.agenteId as string | null) ?? null,
          })
          avisa({ tipo: 'habilidade', habilidade: h })
          return [201, h]
        }
        return [200, habilidades]
      }
      if (r3 === 'importar' && m === 'POST') {
        let lida: ReturnType<typeof deSkillMd>
        try {
          lida = deSkillMd(String(b.texto ?? ''))
        } catch (x) {
          throw new ErroPedido(400, `Não deu para ler a skill: ${(x as Error).message}.`)
        }
        const nome = nomeDeHabilidade(lida.nome)
        if (habilidades.some((x) => x.nome === nome))
          throw new ErroPedido(409, `Já existe a habilidade /${nome}.`)
        const h = criaHabilidade({ ...lida, nome, agenteId: null })
        avisa({ tipo: 'habilidade', habilidade: h })
        return [201, h]
      }
      const h = exige(habilidades.find((x) => x.id === r3))
      if (m === 'DELETE') {
        habilidades.splice(habilidades.indexOf(h), 1)
        avisa({ tipo: 'habilidade', habilidade: h, removida: true })
        return [200, { ok: true }]
      }
      const nome = b.nome !== undefined ? nomeDeHabilidade(String(b.nome)) : h.nome
      if (nome !== h.nome && habilidades.some((x) => x.nome === nome))
        throw new ErroPedido(409, `Já existe a habilidade /${nome}.`)
      Object.assign(h, b, { nome, atualizadoEm: agora() })
      avisa({ tipo: 'habilidade', habilidade: h })
      return [200, h]
    }

    case 'entregas':
      if (r3 && r4 === 'fixar') {
        const en = exige(entregas.find((x) => x.id === r3))
        en.fixada = Boolean(b.fixada)
        avisa({ tipo: 'entrega', entrega: en })
        return [200, en]
      }
      return [
        200,
        [...entregas]
          .sort((x, y) => Number(y.fixada) - Number(x.fixada) || y.criadoEm - x.criadoEm)
          .slice(0, 100),
      ]

    case 'provedores':
      return [
        200,
        {
          segredos: ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'OPENAI_BASE_URL', 'OLLAMA_URL'].map((nome) => ({
            nome,
            guardado: segredos.has(nome),
            noAmbiente: false,
          })),
          ollama: {
            url: 'http://localhost:11434',
            ligado: true,
            modelos: ['qwen2.5:7b', 'llama3.2:3b', 'mistral:7b'],
          },
          claudeCode: { instalado: true },
        },
      ]

    case 'segredos': {
      const nome = exige(r3)
      if (m === 'DELETE') segredos.delete(nome)
      else {
        segredos.add(nome)
        registra('segredo.salvo', `Salvou ${nome}`, { tipo: 'pessoa', id: eu.id })
      }
      return [200, { ok: true }]
    }

    case 'setores': {
      if (r3 === 'ordem' && m === 'POST') {
        ;(b.ids as string[]).forEach((id, i) => {
          const s = setores.find((x) => x.id === id)
          if (s) s.ordem = i
        })
        for (const s of setores) avisa({ tipo: 'setor', setor: s })
        return [200, setores]
      }
      if (!r3 && m === 'POST') {
        const nome = String(b.nome ?? '').trim()
        if (!nome) throw new ErroPedido(400, 'Dê um nome ao setor.')
        if (setores.some((s) => s.nome.toLowerCase() === nome.toLowerCase()))
          throw new ErroPedido(409, `Já existe o setor ${nome}.`)
        const s = criaSetorDemo(nome, String(b.cor ?? 'violet'), (b.responsavelId as string | null) ?? eu.id)
        for (const id of (b.agentes as string[] | undefined) ?? []) {
          const a = agente(id)
          if (a) {
            a.setorId = s.id
            avisa({ tipo: 'agente', agente: a })
          }
        }
        registra('setor.criado', `Criou o setor ${s.nome}`, { tipo: 'pessoa', id: eu.id })
        avisa({ tipo: 'setor', setor: s })
        return [201, s]
      }
      const s = exige(setores.find((x) => x.id === r3))
      if (m === 'PATCH') {
        const antes = s.supervisorId
        const nome = typeof b.nome === 'string' ? b.nome.trim() : null
        if (
          nome &&
          nome.toLowerCase() !== s.nome.toLowerCase() &&
          setores.some((x) => x.nome.toLowerCase() === nome.toLowerCase())
        )
          throw new ErroPedido(409, `Já existe o setor ${nome}.`)
        Object.assign(s, b, nome ? { nome } : {})
        if (b.supervisorId !== undefined && b.supervisorId !== antes) aplicaSupervisorDemo(s, antes)
        registra('setor.alterado', `Mudou ${Object.keys(b).join(', ')} do setor ${s.nome}`, {
          tipo: 'pessoa',
          id: eu.id,
        })
        avisa({ tipo: 'setor', setor: s })
        return [200, s]
      }
      if (m === 'DELETE') {
        for (const a of agentes)
          if (a.setorId === s.id) {
            a.setorId = null
            avisa({ tipo: 'agente', agente: a })
          }
        setores.splice(setores.indexOf(s), 1)
        registra('setor.apagado', `Apagou o setor ${s.nome}`, { tipo: 'pessoa', id: eu.id })
        avisa({ tipo: 'setor', setor: s, removido: true })
        return [200, { ok: true }]
      }
      break
    }

    case 'cargos': {
      if (!r3 && m === 'POST') {
        const nome = String(b.nome ?? '').trim()
        if (!nome) throw new ErroPedido(400, 'Dê um nome ao cargo.')
        if (
          ['dono', 'admin', 'membro', 'todos'].includes(nome.toLowerCase()) ||
          cargosTime.some((c) => c.nome.toLowerCase() === nome.toLowerCase())
        )
          throw new ErroPedido(409, `Já existe o cargo ${nome}.`)
        const ct: CargoTime = {
          id: novoId('ct'),
          workspaceId: ws.id,
          nome,
          cor: String(b.cor ?? 'bleu'),
          descricao: String(b.descricao ?? ''),
          permissoes: (b.permissoes as CargoTime['permissoes']) ?? [],
          criadoEm: agora(),
        }
        cargosTime.push(ct)
        registra('cargo.criado', `Criou o cargo ${ct.nome}`, { tipo: 'pessoa', id: eu.id })
        avisa({ tipo: 'cargoTime', cargo: ct })
        return [201, ct]
      }
      const ct = exige(cargosTime.find((x) => x.id === r3))
      if (m === 'PATCH') {
        Object.assign(ct, b)
        registra('cargo.alterado', `Mudou o cargo ${ct.nome}`, { tipo: 'pessoa', id: eu.id })
        avisa({ tipo: 'cargoTime', cargo: ct })
        return [200, ct]
      }
      if (m === 'DELETE') {
        cargosTime.splice(cargosTime.indexOf(ct), 1)
        for (const p of pessoas) p.cargos = p.cargos.filter((x) => x !== ct.id)
        registra('cargo.apagado', `Apagou o cargo ${ct.nome}`, { tipo: 'pessoa', id: eu.id })
        avisa({ tipo: 'cargoTime', cargo: ct, removido: true })
        avisa({ tipo: 'membros' })
        return [200, { ok: true }]
      }
      break
    }

    case 'equipe': {
      if (r3 === 'mapa' && r4 === 'mover' && m === 'POST') {
        const a = exige(agente(String(b.agenteId)))
        const de = b.de ? exige(conversas.find((c) => c.id === b.de)) : null
        const para = b.para ? exige(conversas.find((c) => c.id === b.para)) : null
        if (para) adicionaParticipante(para.id, { tipo: 'agente', id: a.id })
        if (de && de.id !== para?.id)
          participantes.set(
            de.id,
            (participantes.get(de.id) ?? []).filter((x) => !(x.tipo === 'agente' && x.id === a.id)),
          )
        registra(
          'agente.canal',
          para
            ? de
              ? `Levou ${a.nome} de #${de.nome} para #${para.nome}`
              : `Colocou ${a.nome} em #${para.nome}`
            : `Tirou ${a.nome} de #${de?.nome ?? '?'}`,
          { tipo: 'pessoa', id: eu.id },
        )
        for (const x of [de, para]) if (x) avisa({ tipo: 'conversa', conversa: conversaParaLista(x) })
        return [200, { ok: true }]
      }
      if (r3 === 'mapa') {
        const canais = conversas
          .filter((c) => c.tipo === 'canal')
          .map((c) => ({
            id: c.id,
            nome: c.nome,
            agentes: (participantes.get(c.id) ?? []).filter((x) => x.tipo === 'agente').map((x) => x.id),
          }))
        const ajudas = new Map<string, { de: string; para: string; vezes: number }>()
        for (const e of eventos) {
          if (e.tipo !== 'agente.chamou' || e.criadoEm < agora() - DIA || !e.atorId) continue
          const para = String(e.dados.para)
          const k = `${e.atorId}>${para}`
          const u = ajudas.get(k) ?? { de: e.atorId, para, vezes: 0 }
          u.vezes++
          ajudas.set(k, u)
        }
        return [200, { canais, ajudas: [...ajudas.values()] }]
      }
      if (r3 === 'uso') {
        const dias = Number(p.busca.get('dias') ?? 0)
        const desde = dias > 0 ? agora() - Math.min(365, dias) * DIA : inicioDoMes()
        const somados = somaUsoPorPessoa(
          execucoes.filter((e) => e.criadoEm >= desde),
          precoDemo,
          donoDemo,
        )
        const pessoasUso = membrosDemo().map((mb) => {
          const u = somados.find((x) => x.pessoaId === mb.id)
          const lim = limiteDe(mb, ws.ajustes.limites)
          return {
            pessoaId: mb.id,
            pedidos: u?.pedidos ?? 0,
            gasto: u?.gasto ?? 0,
            gastoMes: usoDaPessoa(mb.id).gasto,
            agentes: u?.agentes.slice(0, 5) ?? [],
            limite: lim.valor,
            origem: lim.origem,
            cuidaDe: agentes.filter((a) => !a.arquivado && a.responsavelId === mb.id).map((a) => a.id),
            criou: agentes.filter((a) => a.criadoPor === mb.id).length,
          }
        })
        const ativas = execucoes
          .filter((e) => ['rodando', 'esperando', 'na_fila'].includes(e.estado))
          .slice(0, 50)
          .map((e) => ({
            id: e.id,
            agenteId: e.agenteId,
            pessoaId: e.pessoaId,
            titulo: e.titulo,
            estado: e.estado,
            conversaId: e.conversaId,
            desde: e.criadoEm,
          }))
        return [200, { desde, todos: true, pessoas: pessoasUso, agora: ativas }]
      }
      break
    }

    case 'uso': {
      if (r3 === 'diario') {
        const dias = Math.min(90, Number(p.busca.get('dias') ?? 30) || 30)
        const desde = agora() - dias * DIA
        const por = new Map<
          string,
          { dia: string; agenteId: string; execucoes: number; entrada: number; saida: number }
        >()
        for (const e of execucoes) {
          if (e.criadoEm < desde) continue
          const d = new Date(e.criadoEm)
          const dia = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
          const k = `${dia}|${e.agenteId}`
          const u = por.get(k) ?? { dia, agenteId: e.agenteId, execucoes: 0, entrada: 0, saida: 0 }
          u.execucoes++
          u.entrada += e.tokensEntrada
          u.saida += e.tokensSaida
          por.set(k, u)
        }
        return [200, [...por.values()].sort((x, y) => x.dia.localeCompare(y.dia))]
      }
      const dias = Math.min(90, Number(p.busca.get('dias') ?? 7) || 7)
      const desde = agora() - dias * DIA
      const por = new Map<string, { agenteId: string; execucoes: number; entrada: number; saida: number }>()
      for (const e of execucoes) {
        if (e.criadoEm < desde) continue
        const u = por.get(e.agenteId) ?? { agenteId: e.agenteId, execucoes: 0, entrada: 0, saida: 0 }
        u.execucoes++
        u.entrada += e.tokensEntrada
        u.saida += e.tokensSaida
        por.set(e.agenteId, u)
      }
      return [200, [...por.values()]]
    }

    case 'auditoria': {
      const desde = Number(p.busca.get('desde')) || 0
      const ate = Number(p.busca.get('ate')) || Number.POSITIVE_INFINITY
      const ator = p.busca.get('ator')
      return [
        200,
        eventos
          .filter((e) => e.criadoEm >= desde && e.criadoEm < ate && (!ator || e.atorId === ator))
          .slice(0, 300),
      ]
    }
  }
  throw new ErroPedido(404, 'Não encontrado.')
}

/** Responde a um pedido /api/... como o servidor de verdade. */
export async function responde(metodo: string, url: string, corpoTxt: string | null): Promise<Response> {
  const u = new URL(url, 'http://demo')
  const partes = u.pathname
    .replace(/^\/api\/?/, '')
    .split('/')
    .filter(Boolean)
    .map(decodeURIComponent)
  let corpo: Corpo = {}
  try {
    corpo = corpoTxt ? (JSON.parse(corpoTxt) as Corpo) : {}
  } catch {
    // corpo inválido: fica vazio
  }
  await espera(60 + Math.random() * 120)
  try {
    const [status, dados] = trata({ metodo: metodo.toUpperCase(), partes, busca: u.searchParams, corpo })
    return new Response(JSON.stringify(dados), { status, headers: { 'content-type': 'application/json' } })
  } catch (e) {
    const status = e instanceof ErroPedido ? e.status : 500
    const msg = e instanceof ErroPedido ? e.message : 'Algo deu errado do nosso lado.'
    if (!(e instanceof ErroPedido)) console.error(e)
    const extra = e instanceof ErroPedido ? e.extra : {}
    return new Response(JSON.stringify({ erro: msg, ...extra }), {
      status,
      headers: { 'content-type': 'application/json' },
    })
  }
}

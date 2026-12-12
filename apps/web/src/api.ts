import type {
  Agente,
  AjustesWorkspace,
  Aprovacao,
  Cargo,
  CargoTime,
  Conexao,
  ContaIa,
  Conversa,
  Convite,
  Delegacao,
  Entrega,
  Escopo,
  EstadoTela,
  Evento,
  ExcecaoCanal,
  Execucao,
  GRUPOS_FERRAMENTAS,
  Habilidade,
  ItemCaixa,
  ItemCofre,
  Maquina,
  Memoria,
  Mensagem,
  Mudanca,
  OrdemRegistrada,
  PaginaWiki,
  Participante,
  Permissao,
  Pessoa,
  PROVEDORES,
  Preferencias,
  Proposta,
  RegrasCerebro,
  RespostaSaude,
  Rotina,
  Sessao,
  Setor,
  Tarefa,
  Workspace,
} from '@broto/tipos'
import { rascunhos } from './telas/rascunhoNoAparelho'

export class ErroApi extends Error {
  constructor(
    readonly status: number,
    msg: string,
    /** o corpo da resposta (ex.: precisaCodigo na entrada com dois fatores) */
    readonly dados?: Record<string, unknown>,
    /** segundos do Retry-After, quando o servidor pede para esperar (429) */
    readonly espera?: number,
  ) {
    super(msg)
  }
}

/** O que a troca de senha devolve: quantos tokens pessoais saíram e quantos continuam valendo. */
export interface SenhaTrocada {
  ok: true
  tokensApagados?: number
  tokensMantidos?: number
}

/** O que a pessoa lê quando uma decisão de aprovação falha. */
export const FALHA_DECISAO = 'Não deu para registrar sua decisão. Tente de novo.'

/**
 * Erro ao decidir uma aprovação. No 409 o pedido mudou ou já foi decidido: recarrega o cartão
 * (o painel) para a pessoa ver a versão nova e mostra o texto do servidor (#557).
 */
export function erroDaDecisao(e: unknown, recarregar: () => unknown, padrao = FALHA_DECISAO) {
  if (e instanceof ErroApi && e.status === 409) {
    recarregar()
    return e.message
  }
  return padrao
}

async function pede<T>(metodo: string, caminho: string, corpo?: unknown): Promise<T> {
  const r = await fetch(`/api${caminho}`, {
    method: metodo,
    headers: corpo === undefined ? {} : { 'content-type': 'application/json' },
    ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
    credentials: 'same-origin',
  })
  const dados = r.headers.get('content-type')?.includes('json') ? await r.json() : await r.text()
  if (!r.ok) {
    const espera = Number(r.headers.get('retry-after'))
    throw new ErroApi(
      r.status,
      (dados as { erro?: string })?.erro ?? 'Não deu certo. Tente de novo.',
      typeof dados === 'object' && dados ? (dados as Record<string, unknown>) : undefined,
      Number.isFinite(espera) && espera > 0 ? espera : undefined,
    )
  }
  return dados as T
}

export type WsComCargo = Workspace & { cargo: Cargo }
export interface Conta {
  pessoa: Pessoa | null
  workspaces?: WsComCargo[]
  primeiroAcesso?: boolean
  /** o servidor está em http fora da máquina e esta pessoa é dona (#460) */
  semHttps?: boolean
}
export interface Membro {
  id: string
  nome: string
  email: string
  cargo: Cargo
  /** cargos do time */
  cargos: string[]
  /** setores de que faz parte */
  setores: string[]
  /** o que vê; null: o padrão do workspace */
  escopo: Escopo | null
}
export interface MeuUso {
  gasto: number
  pedidos: number
  limite: number | null
  origem: 'pessoa' | 'cargo' | 'padrao' | 'dono'
  noLimite: 'parar' | 'avisar'
}
export interface UsoDaPessoa {
  pessoaId: string
  pedidos: number
  gasto: number
  gastoMes: number
  agentes: { agenteId: string; pedidos: number }[]
  limite: number | null
  origem: MeuUso['origem']
  cuidaDe: string[]
  criou: number
}
export interface UsoEquipe {
  desde: number
  todos: boolean
  pessoas: UsoDaPessoa[]
  agora: {
    id: string
    agenteId: string
    pessoaId: string | null
    titulo: string
    estado: Execucao['estado']
    conversaId: string | null
    desde: number
  }[]
}
export interface MapaEquipe {
  canais: { id: string; nome: string; agentes: string[] }[]
  ajudas: { de: string; para: string; vezes: number }[]
}
export type MudancaLote = { id: string } & Partial<
  Pick<Agente, 'setorId' | 'responsavelId' | 'respondeA' | 'provedor' | 'modelo' | 'pausado'>
>
export interface Caixa {
  itens: ItemCaixa[]
  vistaEm: number
}
/** Um item do resumo de volta: só o que basta para listar; o resto mora na Caixa. */
export interface ItemResumo {
  chave: string
  tipo: ItemCaixa['tipo']
  titulo: string
  autor: string
  em: number
}
export interface ResumoDeVolta {
  mostrar: boolean
  /** quanto tempo a pessoa ficou fora (ms) */
  fora: number
  grupos: { esperando: ItemResumo[]; falhou: ItemResumo[]; feito: ItemResumo[] }
  total: number
}
export interface Painel {
  workspace: Workspace
  cargo: Cargo
  membros: Membro[]
  permissoes: Permissao[]
  /** o que esta pessoa vê (tudo, os setores dela ou só os seus agentes) */
  escopo: Escopo
  setores: Setor[]
  cargosTime: CargoTime[]
  meuUso: MeuUso
  agentes: Agente[]
  conversas: Conversa[]
  aprovacoes: Aprovacao[]
  /** propostas do braço direito esperando uma pessoa */
  propostas: Proposta[]
  habilidades: Habilidade[]
  conexoes: Conexao[]
  maquinas: Maquina[]
  provedores: typeof PROVEDORES
  grupos: typeof GRUPOS_FERRAMENTAS
}
export type RotinaD = Rotina & { descricao: string }
export interface Inicio {
  aprovacoes: Aprovacao[]
  ativas: Execucao[]
  entregas: Entrega[]
  rotinas: RotinaD[]
}
export interface Provedores {
  segredos: { nome: string; guardado: boolean; noAmbiente: boolean }[]
  ollama: { url: string; ligado: boolean; modelos: string[] }
  claudeCode: { instalado: boolean }
}
export interface NovaConexao {
  app: string
  nome?: string
  transporte?: Conexao['transporte']
  url?: string
  args?: string[]
  autenticacao?: Conexao['autenticacao']
  token?: string
  clienteId?: string
  clienteSegredo?: string
  agentes?: string[]
}
export interface Ligacao {
  conexao: Conexao
  /** OAuth: endereço para a pessoa entrar na conta */
  entrar: string | null
}
export interface UsoDia {
  dia: string
  agenteId: string
  execucoes: number
  entrada: number
  saida: number
}
export type DadosHabilidade = Pick<Habilidade, 'nome' | 'titulo' | 'descricao' | 'instrucao' | 'agenteId'>
export interface Arquivo {
  nome: string
  pasta: boolean
  tamanho: number
}

const w = (ws: string, resto = '') => `/w/${ws}${resto}`

/** Os provedores de nuvem onde dá para criar uma máquina, e se a chave deles já está no cofre. */
export interface Nuvens {
  /** este servidor tem endereço público (a VPS precisa chegar nele) */
  publico: boolean
  provedores: {
    id: string
    nome: string
    chave: string
    regioes: { id: string; nome: string }[]
    tamanhos: { id: string; nome: string }[]
    temChave: boolean
  }[]
}

export const api = {
  /** pública: o painel da tela de login mostra com que servidor a pessoa está falando */
  infoServidor: () =>
    pede<{ ok: boolean; app: string; versao: string; publico: string | null }>('GET', '/health'),
  conta: () => pede<Conta>('GET', '/conta'),
  cadastro: (d: { nome: string; email: string; senha: string; workspace?: string; convite?: string }) =>
    pede<Conta>('POST', '/conta/cadastro', d),
  entrar: (d: { email: string; senha: string; codigo?: string }) => pede<Conta>('POST', '/conta/entrar', d),
  sair: () => pede('POST', '/conta/sair'),
  /** #356: entrada sem senha no próprio computador; desligada por padrão no servidor */
  entradaLocalDisponivel: () => pede<{ disponivel: boolean }>('GET', '/conta/entrar-neste-computador'),
  entraNesteComputador: (bilhete: string) =>
    pede<Conta>('POST', '/conta/entrar-neste-computador', { bilhete }),
  mudaConta: (d: { nome?: string; foto?: string | null; idioma?: Pessoa['idioma'] }) =>
    pede<Pessoa>('PATCH', '/conta', d),
  /** com 2FA ligado o servidor pede `codigo`; `apagarTokens` apaga os tokens pessoais junto (#597) */
  mudaSenha: (atual: string, nova: string, extra: { codigo?: string; apagarTokens?: boolean } = {}) =>
    pede<SenhaTrocada>('POST', '/conta/senha', { atual, nova, ...extra }),
  sessoes: () => pede<Sessao[]>('GET', '/conta/sessoes'),
  fechaSessao: (id: string) => pede('DELETE', `/conta/sessoes/${id}`),
  criaToken: (nome: string) =>
    pede<{ token: string; urlInsegura?: boolean }>('POST', '/conta/tokens', { nome }),
  iniciaDoisFatores: () => pede<{ segredo: string; link: string }>('POST', '/conta/dois-fatores/iniciar'),
  ligaDoisFatores: (segredo: string, codigo: string) =>
    pede<Pessoa>('POST', '/conta/dois-fatores/ligar', { segredo, codigo }),
  desligaDoisFatores: (senha: string, codigo: string) =>
    pede<Pessoa>('POST', '/conta/dois-fatores/desligar', { senha, codigo }),
  criaWorkspace: (nome: string) => pede<Workspace>('POST', '/workspaces', { nome }),
  convite: (token: string) =>
    pede<{ workspace: string; email: string; cargo: Cargo }>('GET', `/convite/${token}`),
  aceitaConvite: (token: string) =>
    pede<{ workspaceId: string; workspaces: WsComCargo[] }>('POST', `/convite/${token}/aceitar`),

  pessoas: (ws: string) =>
    pede<{ membros: Membro[]; convites: Convite[]; email: boolean }>('GET', w(ws, '/pessoas')),
  convida: (ws: string, email: string, cargo: 'admin' | 'membro') =>
    pede<{ convite: Convite; link: string; enviado: boolean }>('POST', w(ws, '/convites'), { email, cargo }),
  cancelaConvite: (ws: string, id: string) => pede('DELETE', w(ws, `/convites/${id}`)),
  mudaCargo: (ws: string, pessoa: string, cargo: Cargo) =>
    pede<Membro[]>('PATCH', w(ws, `/membros/${pessoa}`), { cargo }),
  mudaCargosDe: (ws: string, pessoa: string, cargos: string[]) =>
    pede<Membro[]>('PATCH', w(ws, `/membros/${pessoa}`), { cargos }),
  mudaVisao: (ws: string, pessoa: string, d: { setores?: string[]; escopo?: Escopo | null }) =>
    pede<Membro[]>('PATCH', w(ws, `/membros/${pessoa}`), d),
  sso: (ws: string) =>
    pede<{ segredoGuardado: boolean; volta: string; entrar: string }>('GET', w(ws, '/sso')),
  ssoSegredo: (ws: string, valor: string) =>
    pede<{ segredoGuardado: boolean }>('PUT', w(ws, '/sso/segredo'), { valor }),
  ssoTesta: (ws: string, emissor: string) =>
    pede<{ ok: boolean; emissor?: string; erro?: string }>('POST', w(ws, '/sso/testar'), { emissor }),
  scim: (ws: string) =>
    pede<{ url: string; token: { criadoEm: number; usadoEm: number | null } | null }>('GET', w(ws, '/scim')),
  scimToken: (ws: string) => pede<{ token: string; url: string }>('POST', w(ws, '/scim/token')),
  scimRevoga: (ws: string) => pede('DELETE', w(ws, '/scim/token')),
  ssoDescobre: (email: string) =>
    pede<{ id: string; nome: string; exigir: boolean }[]>(
      'GET',
      `/sso/descobrir?email=${encodeURIComponent(email)}`,
    ),
  tiraDoTime: (ws: string, pessoa: string) => pede('DELETE', w(ws, `/membros/${pessoa}`)),
  preferencias: (ws: string) => pede<Preferencias>('GET', w(ws, '/preferencias')),
  salvaPreferencias: (ws: string, p: Preferencias) => pede<Preferencias>('PUT', w(ws, '/preferencias'), p),
  urlExportar: (ws: string) => `/api${w(ws, '/exportar')}`,
  apagaWorkspace: (ws: string, confirma: string) => pede('DELETE', w(ws), { confirma }),

  painel: (ws: string) => pede<Painel>('GET', w(ws)),
  ajusta: (ws: string, d: { nome?: string; ajustes?: Partial<AjustesWorkspace> }) =>
    pede<Workspace>('PATCH', w(ws), d),
  inicio: (ws: string) => pede<Inicio>('GET', w(ws, '/inicio')),

  agente: (ws: string, id: string) =>
    pede<{
      agente: Agente
      execucoes: Execucao[]
      rotinas: RotinaD[]
      uso: { execucoes: number; entrada: number; saida: number }
    }>('GET', w(ws, `/agentes/${id}`)),
  criaAgente: (ws: string, d: Partial<Agente>) =>
    pede<{ agente: Agente; conversaId: string }>('POST', w(ws, '/agentes'), d),
  mudaAgente: (ws: string, id: string, d: Partial<Agente>) =>
    pede<Agente>('PATCH', w(ws, `/agentes/${id}`), d),
  arquiva: (ws: string, id: string) => pede<Agente>('POST', w(ws, `/agentes/${id}/arquivar`)),
  duplica: (ws: string, id: string) =>
    pede<{ agente: Agente; conversaId: string }>('POST', w(ws, `/agentes/${id}/duplicar`)),
  versoes: (ws: string, id: string) =>
    pede<{ em: number; por: string; instrucoes: string }[]>('GET', w(ws, `/agentes/${id}/versoes`)),
  conversaCom: (ws: string, id: string) => pede<Conversa>('POST', w(ws, `/agentes/${id}/conversa`)),
  arquivos: (ws: string, id: string, pasta = '.') =>
    pede<Arquivo[]>('GET', w(ws, `/agentes/${id}/arquivos?pasta=${encodeURIComponent(pasta)}`)),
  urlArquivo: (ws: string, id: string, caminho: string) =>
    `/api${w(ws, `/agentes/${id}/arquivo?caminho=${encodeURIComponent(caminho)}`)}`,

  conversa: (ws: string, id: string) =>
    pede<{ conversa: Conversa; participantes: Participante[] }>('GET', w(ws, `/conversas/${id}`)),
  criaCanal: (ws: string, d: { nome: string; descricao?: string; agentes?: string[] }) =>
    pede<Conversa>('POST', w(ws, '/conversas'), d),
  participante: (ws: string, id: string, d: Participante & { remover?: boolean }) =>
    pede<Participante[]>('POST', w(ws, `/conversas/${id}/participantes`), d),
  mensagens: (ws: string, id: string, thread?: string) =>
    pede<Mensagem[]>('GET', w(ws, `/conversas/${id}/mensagens${thread ? `?thread=${thread}` : ''}`)),
  envia: (ws: string, id: string, texto: string, threadId: string | null = null) =>
    pede<Mensagem>('POST', w(ws, `/conversas/${id}/mensagens`), { texto, threadId }),
  lida: (ws: string, id: string) => pede('POST', w(ws, `/conversas/${id}/lida`)),
  mudaConversa: (
    ws: string,
    id: string,
    d: { nome?: string; descricao?: string; permissoes?: ExcecaoCanal[] },
  ) => pede<Conversa>('PATCH', w(ws, `/conversas/${id}`), d),
  apagaConversa: async (ws: string, id: string) => {
    const r = await pede('DELETE', w(ws, `/conversas/${id}`))
    // a conversa se foi: o rascunho dela (e das threads) some deste aparelho (#683)
    rascunhos.apagaDaConversa(ws, id)
    return r
  },
  editaMensagem: (ws: string, id: string, texto: string) =>
    pede<Mensagem>('PATCH', w(ws, `/mensagens/${id}`), { texto }),
  refaz: (ws: string, id: string, threadId: string | null = null) =>
    pede<Execucao>('POST', w(ws, `/conversas/${id}/refazer`), { threadId }),

  execucoes: (ws: string, estados?: string) =>
    pede<Execucao[]>('GET', w(ws, `/execucoes${estados ? `?estados=${estados}` : ''}`)),
  para: (ws: string, id: string) => pede<Execucao>('POST', w(ws, `/execucoes/${id}/parar`)),
  delegacoes: (ws: string, abertas = false) =>
    pede<Delegacao[]>('GET', w(ws, `/delegacoes${abertas ? '?abertas=1' : ''}`)),
  cancelaDelegacao: (ws: string, id: string) => pede<Delegacao>('POST', w(ws, `/delegacoes/${id}/cancelar`)),
  aprovacoes: (ws: string, estado?: string) =>
    pede<Aprovacao[]>('GET', w(ws, `/aprovacoes${estado ? `?estado=${estado}` : ''}`)),
  decide: (
    ws: string,
    id: string,
    decisao: 'aprovada' | 'recusada',
    sempre = false,
    como?: { metodo: 'toque' | 'segurar' | 'segurar_teclado'; segurouMs?: number },
    /** versão do pedido que a pessoa viu: se ele mudou, o servidor recusa com 409 (#533, #560) */
    versao?: string,
  ) =>
    pede<Aprovacao>('POST', w(ws, `/aprovacoes/${id}`), {
      decisao,
      sempre,
      ...(como ?? {}),
      ...(versao ? { versao } : {}),
    }),
  /** responde a um cofre_pedir: o valor vai direto para o cofre e o agente continua */
  guardaSegredo: (ws: string, id: string, valor: string, usuario?: string, versao?: string) =>
    pede<Aprovacao>('POST', w(ws, `/aprovacoes/${id}`), {
      decisao: 'aprovada',
      valor,
      ...(usuario ? { usuario } : {}),
      ...(versao ? { versao } : {}),
    }),

  tarefas: (ws: string) => pede<Tarefa[]>('GET', w(ws, '/tarefas')),
  criaTarefa: (
    ws: string,
    d: {
      titulo: string
      descricao?: string
      agenteId?: string | null
      prazo?: number | null
      prioridade?: Tarefa['prioridade']
    },
  ) => pede<Tarefa>('POST', w(ws, '/tarefas'), d),
  comentaTarefa: (ws: string, id: string, texto: string) =>
    pede<Tarefa>('POST', w(ws, `/tarefas/${id}/comentarios`), { texto }),
  arquivaFeitas: (ws: string) => pede('POST', w(ws, '/tarefas/arquivar-feitas')),
  mudaTarefa: (ws: string, id: string, d: Partial<Tarefa>) =>
    pede<Tarefa>('PATCH', w(ws, `/tarefas/${id}`), d),
  apagaTarefa: (ws: string, id: string) => pede('DELETE', w(ws, `/tarefas/${id}`)),
  comecaTarefa: (ws: string, id: string) => pede<Execucao>('POST', w(ws, `/tarefas/${id}/comecar`)),

  rotinas: (ws: string) => pede<RotinaD[]>('GET', w(ws, '/rotinas')),
  criaRotina: (
    ws: string,
    d: {
      agenteId: string
      nome: string
      quando?: string
      gatilho?: 'agenda' | 'webhook'
      instrucao: string
      conversaId?: string | null
    },
  ) => pede<RotinaD>('POST', w(ws, '/rotinas'), d),
  mudaRotina: (ws: string, id: string, d: Partial<Rotina>) =>
    pede<RotinaD>('PATCH', w(ws, `/rotinas/${id}`), d),
  rodaRotina: (ws: string, id: string) => pede('POST', w(ws, `/rotinas/${id}/rodar`)),
  execucoesDaRotina: (ws: string, id: string) => pede<Execucao[]>('GET', w(ws, `/rotinas/${id}/execucoes`)),
  apagaRotina: (ws: string, id: string) => pede('DELETE', w(ws, `/rotinas/${id}`)),

  entregas: (ws: string) => pede<Entrega[]>('GET', w(ws, '/entregas')),
  urlEntrega: (ws: string, id: string) => `/api${w(ws, `/entregas/${id}/arquivo`)}`,

  /** Rotas da #254: só leem 127.0.0.1 quando a tela abre. */
  modelosLocais: (ws: string) =>
    pede<import('./telas/ModelosLocais').ResultadoModelosLocais>('GET', w(ws, '/contas-ia/locais')),
  testaModeloLocal: (ws: string, base: string, modelo: string) =>
    pede<{ capacidade: import('./telas/ModelosLocais').CapacidadeLocal }>(
      'POST',
      w(ws, '/contas-ia/locais/testar'),
      { base, modelo },
    ).then((r) => r.capacidade),
  contasIa: (ws: string) => pede<ContaIa[]>('GET', w(ws, '/contas-ia')),
  mudaContaIa: (
    ws: string,
    id: string,
    d: { apelido?: string; email?: string; plano?: string; estado?: 'ativa' | 'desativada' },
  ) => pede<ContaIa>('PATCH', w(ws, `/contas-ia/${id}`), d),
  removeContaIa: (ws: string, id: string) =>
    pede<{ ok: true; voltaAte: number }>('DELETE', w(ws, `/contas-ia/${id}`)),
  restauraContaIa: (ws: string, id: string) => pede<ContaIa>('POST', w(ws, `/contas-ia/${id}/restaurar`)),

  provedores: (ws: string) => pede<Provedores>('GET', w(ws, '/provedores')),
  salvaSegredo: (ws: string, nome: string, valor: string) =>
    pede('PUT', w(ws, `/segredos/${nome}`), { valor }),
  apagaSegredo: (ws: string, nome: string) => pede('DELETE', w(ws, `/segredos/${nome}`)),
  uso: (ws: string, dias = 7) =>
    pede<{ agenteId: string; execucoes: number; entrada: number; saida: number }[]>(
      'GET',
      w(ws, `/uso?dias=${dias}`),
    ),
  auditoria: (ws: string, f: { desde?: number; ate?: number; ator?: string } = {}) =>
    pede<Evento[]>(
      'GET',
      w(
        ws,
        `/auditoria?${Object.entries(f)
          .filter(([, v]) => v !== undefined && v !== '')
          .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
          .join('&')}`,
      ),
    ),
  usoDiario: (ws: string, dias = 30) => pede<UsoDia[]>('GET', w(ws, `/uso/diario?dias=${dias}`)),

  mudancas: (ws: string, alvo?: string) =>
    pede<Mudanca[]>('GET', w(ws, `/mudancas${alvo ? `?alvo=${encodeURIComponent(alvo)}` : ''}`)),
  desfazMudanca: (ws: string, id: string) => pede<Mudanca>('POST', w(ws, `/mudancas/${id}/desfazer`)),
  propostas: (ws: string) => pede<Proposta[]>('GET', w(ws, '/propostas')),
  aplicaProposta: (ws: string, id: string) => pede<Proposta>('POST', w(ws, `/propostas/${id}/aplicar`)),
  recusaProposta: (ws: string, id: string) => pede<Proposta>('POST', w(ws, `/propostas/${id}/recusar`)),
  organizaMemoria: (ws: string, agenteId: string) =>
    pede<{ antes: number; depois: number; juntadas: number; removidas: number }>(
      'POST',
      w(ws, `/agentes/${agenteId}/memoria/organizar`),
    ),
  detalheExecucao: (ws: string, id: string) =>
    pede<import('./ui/DetalheExecucao').DetalheDaExecucao>('GET', w(ws, `/execucoes/${id}/detalhe`)),
  memorias: (ws: string, agenteId: string) => pede<Memoria[]>('GET', w(ws, `/agentes/${agenteId}/memorias`)),
  criaMemoria: (ws: string, agenteId: string, texto: string) =>
    pede<Memoria>('POST', w(ws, `/agentes/${agenteId}/memorias`), { texto }),
  mudaMemoria: (ws: string, id: string, d: Partial<Pick<Memoria, 'texto' | 'estado'>>) =>
    pede<Memoria>('PATCH', w(ws, `/memorias/${id}`), d),
  apagaMemoria: (ws: string, id: string) => pede('DELETE', w(ws, `/memorias/${id}`)),

  habilidades: (ws: string) => pede<Habilidade[]>('GET', w(ws, '/habilidades')),
  criaHabilidade: (
    ws: string,
    d: Partial<DadosHabilidade> & Pick<DadosHabilidade, 'nome' | 'titulo' | 'instrucao'>,
  ) => pede<Habilidade>('POST', w(ws, '/habilidades'), d),
  mudaHabilidade: (ws: string, id: string, d: Partial<DadosHabilidade>) =>
    pede<Habilidade>('PATCH', w(ws, `/habilidades/${id}`), d),
  apagaHabilidade: (ws: string, id: string) => pede('DELETE', w(ws, `/habilidades/${id}`)),
  importaSkill: (ws: string, texto: string) =>
    pede<Habilidade>('POST', w(ws, '/habilidades/importar'), { texto }),
  maquinas: (ws: string) => pede<Maquina[]>('GET', w(ws, '/maquinas')),
  nuvens: (ws: string) => pede<Nuvens>('GET', w(ws, '/nuvens')),
  criaMaquina: (
    ws: string,
    d: {
      nome: string
      tipo: Maquina['tipo']
      provedor?: string
      regiao?: string
      tamanho?: string
    },
  ) => pede<{ maquina: Maquina; token?: string; comando?: string }>('POST', w(ws, '/maquinas'), d),
  novoTokenMaquina: (ws: string, id: string) =>
    pede<{ token: string; comando: string }>('POST', w(ws, `/maquinas/${id}/token`)),
  mudaMaquina: (ws: string, id: string, d: { nome: string }) =>
    pede<Maquina>('PATCH', w(ws, `/maquinas/${id}`), d),
  apagaMaquina: (ws: string, id: string) => pede('DELETE', w(ws, `/maquinas/${id}`)),
  saudeMaquina: (ws: string, id: string) => pede<RespostaSaude>('GET', w(ws, `/maquinas/${id}/saude`)),
  reiniciaMaquina: (ws: string, id: string) => pede('POST', w(ws, `/maquinas/${id}/reiniciar`)),
  registroMaquina: (ws: string, id: string) =>
    pede<{ eventos: Evento[]; ordens: OrdemRegistrada[] }>('GET', w(ws, `/maquinas/${id}/registro`)),
  estadoTela: (ws: string, maquina: string, agente: string) =>
    pede<EstadoTela>('GET', w(ws, `/maquinas/${maquina}/tela/${agente}`)),
  usoTela: (ws: string, maquina: string, agente: string) =>
    pede<UsoTela>('GET', w(ws, `/maquinas/${maquina}/tela/${agente}/uso`)),
  /** foto da tela (miniatura); o ao vivo vai por WebSocket */
  urlFotoTela: (ws: string, maquina: string, agente: string) =>
    `/api/w/${ws}/maquinas/${maquina}/tela/${agente}/foto?t=${Date.now()}`,
  urlTelaAoVivo: (ws: string, maquina: string, agente: string, assumir: boolean) =>
    `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/w/${ws}/maquinas/${maquina}/tela/${agente}?modo=${assumir ? 'assumir' : 'assistir'}`,
  cofre: (ws: string) => pede<ItemCofre[]>('GET', w(ws, '/cofre')),
  criaItemCofre: (
    ws: string,
    d: Pick<ItemCofre, 'tipo' | 'nome' | 'site' | 'usuario' | 'descricao' | 'agentes'> &
      Partial<Pick<ItemCofre, 'expiraEm'>> & { valor: string },
  ) => pede<ItemCofre>('POST', w(ws, '/cofre'), d),
  mudaItemCofre: (
    ws: string,
    id: string,
    d: Partial<
      Pick<ItemCofre, 'nome' | 'site' | 'usuario' | 'descricao' | 'agentes' | 'expiraEm'> & { valor: string }
    >,
  ) => pede<ItemCofre>('PATCH', w(ws, `/cofre/${id}`), d),
  historicoCofre: (ws: string, id: string) => pede<Evento[]>('GET', w(ws, `/cofre/${id}/historico`)),
  apagaItemCofre: (ws: string, id: string) => pede('DELETE', w(ws, `/cofre/${id}`)),
  caixa: (ws: string) => pede<Caixa>('GET', w(ws, '/caixa')),
  caixaVista: (ws: string) => pede<Caixa>('POST', w(ws, '/caixa/vista')),
  caixaArquiva: (ws: string, chaves: string[]) => pede<Caixa>('POST', w(ws, '/caixa/arquiva'), { chaves }),
  resumo: (ws: string, dispositivo: string) =>
    pede<ResumoDeVolta>('GET', w(ws, `/resumo?dispositivo=${encodeURIComponent(dispositivo)}`)),
  resumoVisita: (ws: string, dispositivo: string) => pede('POST', w(ws, '/resumo/visita'), { dispositivo }),
  resumoDispensa: (ws: string, dispositivo: string) =>
    pede('POST', w(ws, '/resumo/dispensa'), { dispositivo }),
  wiki: (ws: string) => pede<PaginaWiki[]>('GET', w(ws, '/wiki')),
  criaPagina: (
    ws: string,
    d: { titulo: string; corpo: string } & Partial<Pick<PaginaWiki, 'tipo' | 'resumo' | 'tags' | 'setorId'>>,
  ) => pede<PaginaWiki>('POST', w(ws, '/wiki'), d),
  mudaPagina: (
    ws: string,
    id: string,
    d: Partial<
      Pick<PaginaWiki, 'titulo' | 'corpo' | 'slug' | 'fixada' | 'tipo' | 'resumo' | 'tags' | 'setorId'> & {
        estado: 'ativa' | 'arquivada'
      }
    >,
  ) => pede<PaginaWiki>('PATCH', w(ws, `/wiki/${id}`), d),
  buscaCerebro: (ws: string, q: string, tipo?: string) =>
    pede<{ id: string; trecho: string }[]>(
      'GET',
      w(ws, `/cerebro/busca?q=${encodeURIComponent(q)}${tipo ? `&tipo=${encodeURIComponent(tipo)}` : ''}`),
    ),
  revisaNota: (ws: string, id: string, acao: 'aceitar' | 'descartar') =>
    pede<PaginaWiki | { ok: true }>('POST', w(ws, `/wiki/${id}/revisao`), { acao }),
  confirmaNota: (ws: string, id: string) => pede<PaginaWiki>('POST', w(ws, `/wiki/${id}/confirmar`)),
  exportaCerebro: (ws: string) =>
    pede<{ regras: RegrasCerebro; arquivos: { caminho: string; conteudo: string }[] }>(
      'GET',
      w(ws, '/cerebro/exportar'),
    ),
  importaCerebro: (ws: string, arquivos: { caminho: string; conteudo: string }[]) =>
    pede<{ criadas: number; atualizadas: number; recusadas: { caminho: string; motivo: string }[] }>(
      'POST',
      w(ws, '/cerebro/importar'),
      { arquivos },
    ),
  apagaPagina: (ws: string, id: string) => pede('DELETE', w(ws, `/wiki/${id}`)),

  fixaEntrega: (ws: string, id: string, fixada: boolean) =>
    pede<Entrega>('POST', w(ws, `/entregas/${id}/fixar`), { fixada }),
  conexoes: (ws: string) => pede<Conexao[]>('GET', w(ws, '/conexoes')),
  criaConexao: (ws: string, d: NovaConexao) => pede<Ligacao>('POST', w(ws, '/conexoes'), d),
  mudaConexao: (
    ws: string,
    id: string,
    d: Partial<Pick<NovaConexao, 'nome' | 'url' | 'args' | 'token' | 'clienteId' | 'clienteSegredo'>> & {
      ligada?: boolean
    },
  ) => pede<Conexao>('PATCH', w(ws, `/conexoes/${id}`), d),
  testaConexao: (ws: string, id: string) => pede<Ligacao>('POST', w(ws, `/conexoes/${id}/testar`)),
  apagaConexao: (ws: string, id: string) => pede('DELETE', w(ws, `/conexoes/${id}`)),
  urlGatilho: (token: string) => `${location.origin}/api/gatilho/${token}`,

  // equipe
  criaSetor: (
    ws: string,
    d: Pick<Setor, 'nome'> & Partial<Pick<Setor, 'cor' | 'responsavelId'>> & { agentes?: string[] },
  ) => pede<Setor>('POST', w(ws, '/setores'), d),
  mudaSetor: (
    ws: string,
    id: string,
    d: Partial<Pick<Setor, 'nome' | 'cor' | 'responsavelId' | 'substitutoId' | 'supervisorId' | 'autonomia'>>,
  ) => pede<Setor>('PATCH', w(ws, `/setores/${id}`), d),
  ordenaSetores: (ws: string, ids: string[]) => pede<Setor[]>('POST', w(ws, '/setores/ordem'), { ids }),
  apagaSetor: (ws: string, id: string) => pede('DELETE', w(ws, `/setores/${id}`)),
  lote: (ws: string, itens: MudancaLote[]) =>
    pede<{ feitos: Agente[]; recusados: { id: string; nome: string; motivo: string }[] }>(
      'POST',
      w(ws, '/agentes/lote'),
      { itens },
    ),
  criaCargoTime: (
    ws: string,
    d: Pick<CargoTime, 'nome'> & Partial<Pick<CargoTime, 'cor' | 'descricao' | 'permissoes'>>,
  ) => pede<CargoTime>('POST', w(ws, '/cargos'), d),
  mudaCargoTime: (
    ws: string,
    id: string,
    d: Partial<Pick<CargoTime, 'nome' | 'cor' | 'descricao' | 'permissoes'>>,
  ) => pede<CargoTime>('PATCH', w(ws, `/cargos/${id}`), d),
  apagaCargoTime: (ws: string, id: string) => pede('DELETE', w(ws, `/cargos/${id}`)),
  mapa: (ws: string) => pede<MapaEquipe>('GET', w(ws, '/equipe/mapa')),
  moveNoMapa: (ws: string, d: { agenteId: string; de: string | null; para: string | null }) =>
    pede('POST', w(ws, '/equipe/mapa/mover'), d),
  usoEquipe: (ws: string, dias = 0) =>
    pede<UsoEquipe>('GET', w(ws, `/equipe/uso${dias ? `?dias=${dias}` : ''}`)),
}

/** Quem usou a tela do agente nos últimos instantes (a conversa só vem para quem participa dela). */
export type UsoDeTela = {
  conversaId: string | null
  conversaTitulo?: string
  agenteId: string
  em: number
  acoes: number
}
export type UsoTela = {
  agora: number
  janelaMs: number
  atual: UsoDeTela | null
  ultimo: UsoDeTela | null
  recentes: UsoDeTela[]
}

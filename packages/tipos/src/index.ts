/**
 * Tipos compartilhados entre banco, servidor, motor e front. Só tipos e constantes puras:
 * nada aqui importa Bun, Node ou o DOM.
 */

import { POLITICA_WORKSPACE_PADRAO, type PoliticaAutonomia, type PoliticaWorkspace } from './autonomia'
import type { Cartao } from './cartao'
import { REGRAS_CEREBRO_PADRAO, type RegrasCerebro } from './cerebro'
import {
  type CargoTime,
  type ExcecaoCanal,
  LIMITES_PADRAO,
  type LimitesPessoa,
  PERMISSOES_TODOS_PADRAO,
  type Permissao,
  type QuemFala,
  type Setor,
} from './equipe'
import type { Mudanca, Proposta } from './gestao'
import type { Escopo } from './visibilidade'

export type Id = string

export interface Pessoa {
  id: Id
  email: string
  nome: string
  /** foto pequena (data URL); null: as iniciais */
  foto?: string | null
  /** língua das respostas dos agentes para esta pessoa */
  idioma?: Idioma
  /** entra com senha e um código do app autenticador */
  doisFatores?: boolean
  criadoEm: number
}

export type Idioma = 'pt-BR' | 'en' | 'es'
export const IDIOMAS: Record<Idioma, string> = { 'pt-BR': 'Português', en: 'English', es: 'Español' }

/** Um convite para o workspace: chega por e-mail (se houver) e vale como link. */
export interface Convite {
  id: Id
  workspaceId: Id
  email: string
  cargo: Cargo
  token: string
  criadoPor: Id | null
  criadoEm: number
  aceitoEm: number | null
}

/** Uma sessão aberta (navegador) ou um token pessoal (CLI, scripts). */
export interface Sessao {
  id: string
  tipo: 'navegador' | 'token'
  nome: string
  criadoEm: number
  usadoEm: number | null
  expiraEm: number | null
  atual: boolean
}

/** Preferências de uma pessoa num workspace: avisos e a arrumação das conversas. */
export interface Preferencias {
  notificacoes: {
    /** aviso do navegador (com a aba aberta) */
    navegador: boolean
    /** e-mail (se o servidor tiver como enviar) */
    email: boolean
    /** o que avisa */
    tipos: { aprovacoes: boolean; mencoes: boolean; falhas: boolean; entregas: boolean }
    /** horário de silêncio, no fuso do workspace ("22:00" a "08:00"); null: sem silêncio */
    silencio: { de: string; ate: string } | null
  }
  conversas: { fixadas: Id[]; silenciadas: Id[]; arquivadas: Id[] }
}

export const PREFERENCIAS_PADRAO: Preferencias = {
  notificacoes: {
    navegador: false,
    email: false,
    tipos: { aprovacoes: true, mencoes: true, falhas: true, entregas: false },
    silencio: null,
  },
  conversas: { fixadas: [], silenciadas: [], arquivadas: [] },
}

export type Cargo = 'dono' | 'admin' | 'membro'

export interface Workspace {
  id: Id
  nome: string
  criadoEm: number
  ajustes: AjustesWorkspace
}

export interface AjustesWorkspace {
  /** quando os agentes pedem o ok de uma pessoa: modo, regras por categoria e teto */
  autonomia: PoliticaWorkspace
  /** "simples" evita termos técnicos nas respostas */
  linguagem: 'simples' | 'tecnica'
  /** "Como fiz" já aberto nas mensagens */
  comoFizAberto: boolean
  fuso: string
  /** o agente principal: responde no Início e resume o que os outros fizeram */
  principalId: Id | null
  /** o cérebro que um agente novo já traz; null: o melhor disponível */
  cerebroPadrao: { provedor: Provedor; modelo: string } | null
  /** teto de gasto do mês em US$; ao passar, os agentes param e avisam; null: sem teto */
  tetoMensal: number | null
  /** preço por milhão de tokens dos modelos que o broto.chat não conhece (US$) */
  precos: Record<string, { entrada: number; saida: number }>
  /** o que todo membro pode (o cargo base "Todos") */
  permissoesTodos: Permissao[]
  /** quanto cada pessoa pode gastar por mês */
  limites: LimitesPessoa
  /** o cérebro: tipos de nota, o que os agentes escrevem e o que nunca entra */
  cerebro: RegrasCerebro
  /** o que cada membro vê por padrão (dono, admin e "Ver todo o time" veem tudo) */
  visibilidade: Escopo
  /** entrar com o login da empresa (OIDC) */
  sso: AjustesSso
}

/** SSO por OIDC (Google Workspace, Microsoft Entra, Okta…). O segredo fica cifrado, fora daqui. */
export interface AjustesSso {
  ativo: boolean
  /** endereço do emissor (issuer), de onde vem /.well-known/openid-configuration */
  emissor: string
  clienteId: string
  /** domínios de e-mail que entram por aqui (empresa.com.br) */
  dominios: string[]
  /** para esses domínios, a senha deixa de valer: só o SSO */
  exigir: boolean
  /** quem entra pela primeira vez vira membro sozinho */
  provisionar: boolean
  cargoPadrao: 'admin' | 'membro'
  /** grupo do provedor → cargo do time e/ou setor */
  grupos: { grupo: string; cargoTimeId: Id | null; setorId: Id | null }[]
  /** como o provedor fala: OIDC (padrão) ou SAML 2.0 (Okta, Entra, ADFS antigos) */
  protocolo: 'oidc' | 'saml'
  saml: AjustesSaml
  /** o provedor cria, desativa e agrupa pessoas por SCIM 2.0 (o token fica guardado à parte) */
  scim: boolean
}

export interface AjustesSaml {
  /** endereço de entrada do provedor (SSO URL, HTTP-Redirect) */
  entrada: string
  /** quem emite (Issuer / Entity ID do provedor) */
  emissor: string
  /** certificado público que assina as respostas, em PEM */
  certificado: string
}

export const SSO_PADRAO: AjustesSso = {
  ativo: false,
  emissor: '',
  clienteId: '',
  dominios: [],
  exigir: false,
  provisionar: true,
  cargoPadrao: 'membro',
  grupos: [],
  protocolo: 'oidc',
  saml: { entrada: '', emissor: '', certificado: '' },
  scim: false,
}

export const AJUSTES_PADRAO: AjustesWorkspace = {
  autonomia: POLITICA_WORKSPACE_PADRAO,
  visibilidade: 'tudo',
  sso: SSO_PADRAO,
  linguagem: 'simples',
  comoFizAberto: false,
  fuso: 'America/Sao_Paulo',
  principalId: null,
  cerebroPadrao: null,
  tetoMensal: null,
  precos: {},
  permissoesTodos: PERMISSOES_TODOS_PADRAO,
  limites: LIMITES_PADRAO,
  cerebro: REGRAS_CEREBRO_PADRAO,
}

/** Estado de um agente: é o estado que o Broto anima. */
export type EstadoAgente =
  | 'parado'
  | 'pensando'
  | 'trabalhando'
  | 'esperando'
  | 'respondeu'
  | 'falhou'
  | 'dormindo'

/** estado do agente → estado do <broto-pet> */
/** Expressões de repouso que um agente pode ter (nomes do motor do Broto). */
export const EXPRESSOES_BROTO = [
  'neutre',
  'heureux',
  'attentif',
  'curieux',
  'excite',
  'fier',
  'timide',
  'mefiant',
  'blase',
  'somnolent',
] as const

export const NOME_EXPRESSAO: Record<(typeof EXPRESSOES_BROTO)[number], string> = {
  neutre: 'Neutro',
  heureux: 'Feliz',
  attentif: 'Atento',
  curieux: 'Curioso',
  excite: 'Animado',
  fier: 'Orgulhoso',
  timide: 'Tímido',
  mefiant: 'Desconfiado',
  blase: 'Entediado',
  somnolent: 'Sonolento',
}

export const ESTADO_BROTO: Record<EstadoAgente, string> = {
  parado: 'idle',
  pensando: 'pensando',
  trabalhando: 'trabalhando',
  esperando: 'esperando',
  respondeu: 'respondeu',
  falhou: 'falhou',
  dormindo: 'dormindo',
}

export type Provedor = 'demo' | 'anthropic' | 'openai' | 'ollama' | 'claude-code'

export const PROVEDORES: { id: Provedor; nome: string; local: boolean; modelos: string[] }[] = [
  { id: 'ollama', nome: 'Ollama (local)', local: true, modelos: ['llama3.2', 'qwen2.5', 'mistral'] },
  { id: 'claude-code', nome: 'Claude Code (local)', local: true, modelos: ['padrão'] },
  {
    id: 'anthropic',
    nome: 'Anthropic',
    local: false,
    modelos: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'],
  },
  { id: 'openai', nome: 'OpenAI ou compatível', local: false, modelos: ['gpt-5', 'gpt-5-mini'] },
  { id: 'demo', nome: 'Demonstração (sem IA)', local: true, modelos: ['demo'] },
]

export type Esforco = 'baixo' | 'medio' | 'alto'

/** Nível de acesso a uma ferramenta, igual para todas: sem acesso, ler, ler e escrever. */
export type Acesso = 'nenhum' | 'ler' | 'escrever'

export interface Agente {
  id: Id
  workspaceId: Id
  nome: string
  funcao: string
  cor: string
  /** expressão de repouso do Broto: a personalidade do agente */
  expressao: string
  instrucoes: string
  provedor: Provedor
  modelo: string
  esforco: Esforco
  /** cérebro de reserva: entra quando o principal falha (sem chave, fora do ar) */
  reserva: { provedor: Provedor; modelo: string } | null
  /** acesso por grupo de ferramentas (arquivos, comandos, web, tarefas…) */
  acessos: Record<string, Acesso>
  /** ferramentas que nunca pedem aprovação para este agente */
  sempreAprovado: string[]
  /** modo e regras só deste agente; o que não define, herda do setor e do workspace */
  autonomia: PoliticaAutonomia
  estado: EstadoAgente
  estadoDesde: number
  /** o que está fazendo agora, em uma linha */
  atividade: string
  /** a pessoa que cuida dele: recebe os pedidos de ok e os avisos de gasto */
  responsavelId: Id | null
  /** o setor (área) do agente; null: sem setor */
  setorId: Id | null
  /** o agente a quem este presta contas (só organização, não dá permissão) */
  respondeA: Id | null
  /** quem pode conversar com ele */
  quemFala: QuemFala
  /** quem criou */
  criadoPor: Id | null
  /** a máquina onde ele trabalha (tela, navegador, comandos); null: só a pasta no servidor */
  maquinaId: Id | null
  /** pausado: não responde nem roda rotinas até voltar */
  pausado: boolean
  /** somente local: nunca cai para a nuvem, nem como reserva nem em falha do provedor local */
  somenteLocal: boolean
  /** reservas em ordem (até 3): entram quando o principal pausa ou falha; conta opcional */
  modeloReserva: { provedor: Provedor; modelo: string; contaId?: string | null }[]
  /** o que fazer ao trocar: perguntar (padrão), automatico ou nunca */
  politicaTroca: 'perguntar' | 'automatico' | 'nunca'
  /** teto de gasto do mês deste agente em US$; null: sem teto */
  limiteMensal: number | null
  /** teto de execuções do mês deste agente; null: sem teto */
  limiteExecucoes: number | null
  /** sites que o navegador do agente pode abrir (domínios); null: qualquer um */
  sitesLiberados: string[] | null
  arquivado: boolean
  criadoEm: number
}

export type TipoConversa = 'canal' | 'direta'

/** Como um agente responde num canal: só quando chamado com @, a toda mensagem, ou nunca. */
export type ModoResposta = 'chamado' | 'sempre' | 'nunca'

export interface Conversa {
  id: Id
  workspaceId: Id
  tipo: TipoConversa
  nome: string
  descricao: string
  /** numa conversa direta com agente, o agente */
  agenteId: Id | null
  /** exceções de permissão neste canal (por cargo, pessoa ou todos) */
  permissoes?: ExcecaoCanal[]
  /** canal arquivado: sai da lista e não recebe mensagens, mas volta ao desarquivar */
  arquivada?: boolean
  /** modo de resposta por agente (agenteId); sem entrada vale 'chamado' */
  respostas?: Record<Id, ModoResposta>
  criadoEm: number
  naoLidas?: number
  ultimaEm?: number
  /** a última mensagem do topo, para a lista lateral */
  previa?: { texto: string; autorTipo: Mensagem['autorTipo']; autorId: Id | null } | null
}

export interface Participante {
  tipo: 'pessoa' | 'agente'
  id: Id
}

export type Parte =
  | { tipo: 'passos'; itens: Passo[] }
  | { tipo: 'entrega'; entregaId: Id; titulo: string; formato: string; resumo: string }
  | { tipo: 'aprovacao'; aprovacaoId: Id }
  | {
      tipo: 'mudanca'
      titulo: string
      antes: string
      depois: string
      motivo: string
      desfeita?: boolean
      /** a linha do histórico de mudanças, para desfazer pela conversa */
      mudancaId?: Id
      /** o que foi feito (sem: mudou, ou criou quando o título começa por agente/rotina) */
      acao?: 'criar' | 'alterar' | 'apagar'
    }
  | { tipo: 'proposta'; propostaId: Id }
  | { tipo: 'cartao'; cartaoId: Id; cartao: Cartao }
  | { tipo: 'erro'; texto: string }
  | { tipo: 'memoria'; memoriaId: Id; texto: string }
  | { tipo: 'pagina'; paginaId: Id; titulo: string; nova: boolean }
  | { tipo: 'delegacao'; delegacaoId: Id }

export interface Passo {
  texto: string
  estado: 'feito' | 'rodando' | 'falhou' | 'esperando'
  em: number
  /**
   * passo da busca de ferramentas (ADR 0041): a consulta e o que ficou liberado, só nome e app
   * (nunca a descrição, que vem do servidor do app). Vazia quando nada foi achado.
   */
  busca?: { consulta: string; liberadas: { nome: string; app: string }[] }
  /**
   * passo que diz quantas ferramentas a execução começou com (carregadas) e quantas ficaram
   * para a busca (sob demanda). Só aparece quando alguma ficou sob demanda.
   */
  kit?: { carregadas: number; sobDemanda: number }
}

/**
 * Quantas ferramentas a execução carregou no início e quantas ficaram sob demanda. null quando
 * nada ficou sob demanda (ou a execução é anterior a isso).
 */
export function kitDaExecucao(
  e: Pick<Execucao, 'passos'>,
): { carregadas: number; sobDemanda: number } | null {
  return e.passos.find((p) => p.kit)?.kit ?? null
}

export interface Mensagem {
  id: Id
  conversaId: Id
  threadId: Id | null
  autorTipo: 'pessoa' | 'agente' | 'sistema'
  autorId: Id | null
  texto: string
  partes: Parte[]
  execucaoId: Id | null
  criadoEm: number
  respostas?: number
}

export type EstadoExecucao = 'na_fila' | 'rodando' | 'esperando' | 'pronta' | 'falhou' | 'parada'

export interface Execucao {
  id: Id
  workspaceId: Id
  agenteId: Id
  conversaId: Id | null
  threadId: Id | null
  tarefaId: Id | null
  rotinaId: Id | null
  /** a pessoa por quem o trabalho conta (quem pediu; rotinas: quem cuida do agente) */
  pessoaId: Id | null
  pedido: string
  titulo: string
  estado: EstadoExecucao
  passos: Passo[]
  tokensEntrada: number
  tokensSaida: number
  erro: string | null
  /** a delegação que esta execução atende (outro agente pediu) */
  delegacaoId: Id | null
  /** novas tentativas depois de erro temporário (limite de uso, rede, provedor fora do ar) */
  tentativas: number
  /** não roda antes disto (espera entre tentativas) */
  tentarEm: number | null
  /**
   * conversa de outra pessoa: só id, estado e agente vão para quem não participa (#662); pedido,
   * título, passos, erro e conversa saem vazios
   */
  reservada?: boolean
  /** o cérebro que atendeu (guardado ao criar; execuções antigas ficam sem) */
  provedor: Provedor | null
  modelo: string | null
  /** a conta de IA usada, quando o motor a registra */
  contaId: Id | null
  criadoEm: number
  atualizadoEm: number
}

/**
 * Um evento na caixa de entrada de um agente: mensagem, webhook, rotina, tarefa. Tudo que acorda
 * um agente passa por aqui: com chave, não se repete; vários seguidos viram uma execução só.
 */
export type TipoEvento = 'mensagem' | 'webhook' | 'rotina' | 'tarefa' | 'continuar' | 'refazer'
export type EstadoEventoEntrada = 'pendente' | 'processando' | 'feito' | 'falhou' | 'descartado'

export interface EventoEntrada {
  id: Id
  workspaceId: Id
  agenteId: Id
  tipo: TipoEvento
  /** chave de quem mandou (id da mensagem, do webhook, da rotina e horário): não entra duas vezes */
  chave: string | null
  conversaId: Id | null
  threadId: Id | null
  pessoaId: Id | null
  tarefaId: Id | null
  rotinaId: Id | null
  texto: string
  titulo: string
  estado: EstadoEventoEntrada
  execucaoId: Id | null
  /** não vira execução antes disto (junta mensagens seguidas) */
  prontoEm: number
  criadoEm: number
}

/**
 * Um pedido de um agente a outro, com ciclo de vida próprio (como uma tarefa do protocolo A2A):
 * enviada → trabalhando → precisa_info (o outro espera uma pessoa) → concluida | falhou |
 * expirou | cancelada. Quem pediu pode esperar a resposta e continua de onde parou.
 */
export type EstadoDelegacao =
  | 'enviada'
  | 'trabalhando'
  | 'precisa_info'
  | 'concluida'
  | 'falhou'
  | 'expirou'
  | 'cancelada'

export const DELEGACAO_ABERTA: EstadoDelegacao[] = ['enviada', 'trabalhando', 'precisa_info']

export interface Delegacao {
  id: Id
  workspaceId: Id
  deAgenteId: Id
  paraAgenteId: Id
  /** a execução de quem pediu e a chamada de ferramenta que espera a resposta */
  origemExecucaoId: Id
  chamadaId: string
  /** a execução de quem atende */
  execucaoId: Id | null
  conversaId: Id | null
  pedido: string
  /** o que quem pediu achou que o outro precisa saber */
  contexto: string
  /** quem pediu fica parado esperando a resposta */
  espera: boolean
  estado: EstadoDelegacao
  resultado: string
  erro: string | null
  /** 0 = pedido direto de uma pessoa a quem chamou; cresce a cada repasse */
  profundidade: number
  /** os agentes no caminho até aqui, para barrar ciclos */
  cadeia: Id[]
  prazoEm: number
  criadoEm: number
  atualizadoEm: number
}

export type Risco = 'baixo' | 'medio' | 'alto'

export interface Aprovacao {
  id: Id
  /**
   * versão do pedido, calculada pelo servidor sobre o que vai rodar e o que a pessoa vê; a
   * decisão leva id e versão, e versão velha é ignorada (#533)
   */
  versao?: string
  workspaceId: Id
  execucaoId: Id
  agenteId: Id
  conversaId: Id | null
  ferramenta: string
  argumentos: Record<string, unknown>
  titulo: string
  resumo: string
  risco: Risco
  /** por que pediu: a regra ou o modo que decidiu */
  motivo: string
  /** "aprovar e liberar sempre" resolve (nenhuma regra de perguntar no caminho) */
  liberavel: boolean
  /**
   * conversa de outra pessoa e quem lê não decide o pedido: ferramenta, argumentos, título, resumo,
   * motivo e conversa saem vazios (#662)
   */
  reservada?: boolean
  /** decidido só pelo servidor: ação que não volta (apagar, dinheiro, enviar); pede "segurar para aprovar" */
  irreversivel?: boolean
  estado: 'pendente' | 'aprovada' | 'recusada' | 'expirada'
  /** quem decidiu; null quando ninguém decidiu (expirada) */
  decididaPor: Id | null
  /** quando saiu de pendente; em 'expirada', a hora em que expirou */
  decididaEm: number | null
  /** onde a pessoa decidiu; ausente em pedidos antigos e nos expirados */
  decididaOnde?: LugarDecisao | null
  /** como a pessoa decidiu (rastro) */
  decididaMetodo?: MetodoDecisao | null
  /** quanto tempo segurou o botão, em ms (só em ação irreversível aprovada) */
  segurouMs?: number | null
  /** hora em que expirou (só em 'expirada') */
  expiradaEm?: number | null
  criadoEm: number
}

/** Onde a pessoa decidiu; 'notch' é o painel do Mac (#655). */
export type LugarDecisao = 'conversa' | 'caixa' | 'celular' | 'notch'

export type MetodoDecisao = 'toque' | 'segurar' | 'segurar_teclado' | 'dois_passos'

/** Tempo mínimo segurando o botão para aprovar uma ação irreversível. */
export const SEGURAR_MIN_MS = 1000

export type EstadoTarefa = 'a_fazer' | 'fazendo' | 'revisao' | 'feita'

export interface Tarefa {
  id: Id
  workspaceId: Id
  numero: number
  titulo: string
  descricao: string
  estado: EstadoTarefa
  agenteId: Id | null
  criadaPor: Id | null
  conversaId: Id | null
  /** prazo (meia-noite do dia, no fuso do workspace); null: sem prazo */
  prazo: number | null
  prioridade: Prioridade
  /** concluída e tirada do quadro */
  arquivada: boolean
  comentarios: ComentarioTarefa[]
  /** o plano do agente: itens que só ficam feitos depois de verificados */
  plano: ItemPlano[]
  /** o diário de progresso: o que foi feito e o que vem depois, para a próxima sessão retomar */
  progresso: RegistroProgresso[]
  /** o agente continua sozinho enquanto houver item aberto (até o limite de voltas) */
  continuar: boolean
  /** quantas vezes o agente já voltou sozinho a esta tarefa */
  voltas: number
  criadoEm: number
  atualizadoEm: number
}

export interface ItemPlano {
  id: Id
  texto: string
  feito: boolean
  /** como o agente conferiu que ficou pronto */
  verificacao: string
}

export interface RegistroProgresso {
  em: number
  texto: string
}

/**
 * Um efeito de uma ferramenta que escreve (mandar e-mail, criar tarefa, chamar API): anotado
 * antes de rodar e fechado depois. Numa retomada, o que já foi feito não se repete, e o que
 * caiu no meio fica marcado como incerto.
 */
export interface Efeito {
  id: Id
  execucaoId: Id
  chamadaId: string
  ferramenta: string
  estado: 'fazendo' | 'feito' | 'falhou'
  resultado: string
  criadoEm: number
  atualizadoEm: number
}

/** Duas lembranças dizem a mesma coisa: iguais sem acento e pontuação, ou uma contém a outra. */
export function mesmaLembranca(a: string, b: string) {
  const norma = (t: string) =>
    t
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
  const x = norma(a)
  const y = norma(b)
  if (!x || !y) return false
  return x === y || (Math.min(x.length, y.length) >= 12 && (x.includes(y) || y.includes(x)))
}

/** Voltas sozinho numa tarefa antes de parar para uma pessoa olhar. */
export const MAX_VOLTAS_TAREFA = 8

export type Prioridade = 'baixa' | 'normal' | 'alta'

export interface ComentarioTarefa {
  id: Id
  autorTipo: 'pessoa' | 'agente'
  autorId: Id | null
  texto: string
  em: number
}

export interface Rotina {
  id: Id
  workspaceId: Id
  agenteId: Id
  nome: string
  /** expressão cron de 5 campos, no fuso do workspace */
  quando: string
  instrucao: string
  conversaId: Id | null
  ativa: boolean
  proximaEm: number | null
  ultimaEm: number | null
  ultimoEstado: EstadoExecucao | null
  /** agenda (cron ou uma vez) ou webhook (um POST no endereço da rotina) */
  gatilho: 'agenda' | 'webhook'
  /** segredo do endereço do webhook */
  token: string | null
  criadoEm: number
}

export interface Entrega {
  id: Id
  workspaceId: Id
  agenteId: Id
  execucaoId: Id | null
  titulo: string
  formato: string
  caminho: string
  tamanho: number
  /** fixada na biblioteca */
  fixada: boolean
  criadoEm: number
}

/** Algo que o agente guarda entre conversas: uma preferência, um fato, um jeito de fazer. */
export interface Memoria {
  id: Id
  workspaceId: Id
  agenteId: Id
  texto: string
  /** quem escreveu: o próprio agente (aprendeu) ou uma pessoa */
  origem: 'agente' | 'pessoa'
  /** sugerida: o agente quer lembrar, mas espera alguém revisar */
  estado: 'ativa' | 'sugerida'
  criadoEm: number
}

/** Um jeito de fazer salvo, chamado com /nome na conversa ou por uma rotina. */
export interface Habilidade {
  id: Id
  workspaceId: Id
  /** só para este agente; null vale para todos */
  agenteId: Id | null
  /** o que vem depois da barra: /resumo-semanal */
  nome: string
  titulo: string
  descricao: string
  instrucao: string
  /** proposta (nasce de uma gravação) não é usada por agente nenhum até a pessoa aprovar */
  estado?: 'proposta' | 'ativa'
  versao?: number
  usos: number
  criadoEm: number
  atualizadoEm: number
}

/** Página da wiki do time: o que todo mundo (pessoas e agentes) precisa saber. */
export interface PaginaWiki {
  id: Id
  workspaceId: Id
  /** endereço curto, único no workspace: guia-de-estilo */
  slug: string
  titulo: string
  /** markdown, em seções ## */
  corpo: string
  /** o tipo da nota no cérebro (processo, regra, adr…); "nota" para as sem tipo */
  tipo: string
  /** uma linha: é o que o agente vê na busca e no índice antes de abrir */
  resumo: string
  tags: string[]
  /** só os agentes deste setor (e as pessoas) veem; null: todo o time */
  setorId: Id | null
  /** sugerida: um agente propôs e espera uma pessoa; arquivada: fora do índice */
  estado: 'ativa' | 'sugerida' | 'arquivada'
  /** última vez que alguém confirmou que ainda vale */
  revisadaEm: number
  /** mudança proposta por um agente numa nota que pede revisão */
  proposta: PropostaNota | null
  autorTipo: 'pessoa' | 'agente'
  autorId: Id | null
  /** quem mexeu por último */
  editorTipo: 'pessoa' | 'agente'
  editorId: Id | null
  fixada: boolean
  criadoEm: number
  atualizadoEm: number
}

export interface PropostaNota {
  titulo: string
  resumo: string
  corpo: string
  motivo: string
  agenteId: Id
  em: number
}

/**
 * Uma máquina onde agentes trabalham: este servidor, um contêiner Docker, um computador ou VPS
 * conectado, ou (depois) uma máquina na nuvem do broto.chat. Todas rodam o mesmo programa
 * (`apps/maquina`), que liga para o servidor e obedece às ordens dele.
 */
export interface Maquina {
  id: Id
  workspaceId: Id
  nome: string
  tipo: 'servidor' | 'docker' | 'conectada' | 'nuvem'
  estado: 'nova' | 'ligada' | 'desligada' | 'erro'
  /** o que a máquina contou ao ligar */
  sistema: {
    so: string
    host: string
    cpus: number
    memoriaMb: number
    /** tem tela (área de trabalho virtual) */
    tela: boolean
    /** tem navegador */
    navegador: boolean
    versao: string
  } | null
  ultimoSinal: number | null
  erro: string | null
  /** tipo nuvem: onde a VPS foi criada */
  nuvem: NuvemDaMaquina | null
  criadoEm: number
}

/** Uma VPS criada pelo broto.chat na conta da pessoa num provedor de nuvem. */
export interface NuvemDaMaquina {
  provedor: 'digitalocean' | 'hetzner'
  idExterno: string
  regiao: string
  tamanho: string
  ip: string | null
}

/** Quem está com a tela de um agente: ninguém (o agente usa) ou uma pessoa (assumiu). */
export interface EstadoTela {
  maquinaId: Id
  agenteId: Id
  assumidaPor: Id | null
  /** quantas pessoas assistem agora */
  assistindo: number
}

/** Um uso da tela de um agente (vindo da máquina), com o título só se a pessoa pode ver a conversa. */
export interface UsoDaTelaVisto {
  conversaId: Id | null
  /** omitido quando a pessoa não participa da conversa */
  conversaTitulo?: string
  agenteId: Id
  em: number
  acoes: number
}

/** Quem está usando a tela de um agente: o uso atual (dentro da janela) e os recentes. */
export interface UsosDaTelaVistos {
  /** hora do servidor, em ms: a tela calcula "há quanto tempo" com ela, não com o relógio local */
  agora: number
  janelaMs: number
  atual: UsoDaTelaVisto | null
  ultimo: UsoDaTelaVisto | null
  recentes: UsoDaTelaVisto[]
}

/** Um item do cofre: um login de site ou uma chave. O valor nunca sai do servidor para a tela. */
export interface ItemCofre {
  id: Id
  workspaceId: Id
  tipo: 'login' | 'chave'
  /** nome da chave (GITHUB_TOKEN) ou do login (GitHub da empresa) */
  nome: string
  /** login: endereço do site onde pode ser digitado */
  site: string
  /** login: usuário (aparece, não é segredo) */
  usuario: string
  descricao: string
  /** quem pode usar; null: todos os agentes */
  agentes: Id[] | null
  criadoPor: Id | null
  criadoEm: number
  atualizadoEm: number
  usadoEm: number | null
  /** depois disso o agente não usa mais e o cofre avisa; null: não vence */
  expiraEm: number | null
}

/** Runtime local de uma conta de IA (ADR 0028). */
export type RuntimeLocal = 'ollama' | 'lmstudio' | 'outro'

/** Estado de uma conta de IA (ADR 0028). */
export type EstadoContaIa = 'ativa' | 'limite' | 'invalida' | 'desativada'

/**
 * Uma conta de IA do workspace (ADR 0028). A credencial fica no cofre de segredos e nunca sai
 * daqui: a conta só mostra os 4 últimos caracteres.
 */
export interface ContaIa {
  id: Id
  workspaceId: Id
  provedor: Provedor
  /** nome que a pessoa dá (renomeável) */
  apelido: string
  /** e-mail ou rótulo da conta no provedor */
  email: string
  /** plano informado pela pessoa, nunca presumido */
  plano: string
  /** posição na ordem de uso, da primeira (0) em diante */
  ordem: number
  estado: EstadoContaIa
  /** se estado é "limite": até quando */
  limiteAte: number | null
  /** 4 últimos caracteres da credencial, para a pessoa reconhecer */
  ultimos4: string
  /** conta local (Ollama, LM Studio): rótulo do runtime para a tela */
  runtime?: RuntimeLocal | ''
  /** conta local: endereço compatível com OpenAI, ex. http://localhost:11434/v1 */
  enderecoBase?: string
  /** conta local: modelo padrão já baixado */
  modelo?: string
  criadoPor: Id | null
  criadoEm: number
  atualizadoEm: number
  /** conta removida que ainda pode voltar; null: não foi removida */
  removidaEm: number | null
}

/**
 * O que iniciou a ação do rastro (#317). Só o servidor preenche; o modelo nunca define.
 * `nao_registrado` são os eventos de antes da coluna: nunca se afirma o que não se sabe.
 */
export const INICIADORES = [
  'pessoa',
  'rotina',
  'passagem',
  'meta',
  'memoria',
  'sistema',
  'nao_registrado',
] as const
export type IniciadorEvento = (typeof INICIADORES)[number]

/** Iniciadores em que ninguém estava olhando na hora ("o que rodou em meu nome enquanto eu estava fora"). */
export const INICIADORES_SEM_OLHAR: readonly IniciadorEvento[] = ['rotina', 'passagem', 'meta', 'memoria']

export interface Evento {
  id: Id
  workspaceId: Id
  tipo: string
  atorTipo: 'pessoa' | 'agente' | 'sistema'
  atorId: Id | null
  iniciador: IniciadorEvento
  /** quem ou o que iniciou: a pessoa, a rotina, a delegação ou o agente da memória */
  iniciadorId: Id | null
  resumo: string
  dados: Record<string, unknown>
  criadoEm: number
}

/**
 * Uma conexão com um app por MCP (Model Context Protocol): um servidor remoto (HTTP) ou um
 * programa local (stdio). As ferramentas dele viram ferramentas dos agentes que têm acesso.
 */
export interface Conexao {
  id: Id
  workspaceId: Id
  /** id do catálogo (github, notion…) ou "mcp" para um servidor próprio */
  app: string
  nome: string
  /** prefixo das ferramentas: github__create_issue */
  slug: string
  transporte: 'http' | 'stdio'
  /** http: endereço do servidor; stdio: o comando */
  url: string
  args: string[]
  /** como entra: nada, um token (cabeçalho Authorization) ou OAuth */
  autenticacao: 'nenhuma' | 'token' | 'oauth'
  estado: 'nova' | 'ligada' | 'precisa-entrar' | 'erro' | 'desligada'
  erro: string | null
  ferramentas: FerramentaApp[]
  criadoEm: number
  atualizadoEm: number
}

export interface FerramentaApp {
  nome: string
  titulo: string
  descricao: string
  parametros: Record<string, unknown>
  /** o servidor diz que só lê */
  soLeitura: boolean
  /** o servidor diz que pode apagar ou mudar algo de vez */
  destrutiva: boolean
  /** impressão (hash) da definição que o servidor mandou; sem ela, a ferramenta conta como alterada */
  impressao?: string
  /** decisão da pessoa: vale como só leitura (a do servidor é só sugestão, ADR 0047) */
  leituraDaPessoa?: boolean
  /** a definição mudou desde que a pessoa a viu: marcação e "liberar sempre" caíram */
  alterada?: boolean
}

export interface AppCatalogo {
  id: string
  nome: string
  descricao: string
  categoria: 'trabalho' | 'código' | 'dados' | 'local'
  transporte: Conexao['transporte']
  url: string
  args?: string[]
  autenticacao: Conexao['autenticacao']
  /** como conseguir o token, quando a autenticação é por token */
  ajudaToken?: string
  /** OAuth sem registro automático: precisa de client ID e secret, e como conseguir */
  precisaCliente?: string
  /** página de documentação do servidor */
  docs: string
  /** letra e cor do ícone */
  cor: string
}

/** Servidores MCP oficiais conferidos em dez/2026 e alguns locais de referência. */
export const CATALOGO_APPS: AppCatalogo[] = [
  {
    id: 'github',
    nome: 'GitHub',
    descricao: 'Issues, pull requests, código e Actions dos seus repositórios.',
    categoria: 'código',
    transporte: 'http',
    url: 'https://api.githubcopilot.com/mcp/',
    autenticacao: 'token',
    ajudaToken:
      'Crie um token pessoal em github.com › Settings › Developer settings › Personal access tokens.',
    docs: 'https://github.com/github/github-mcp-server',
    cor: '#8b949e',
  },
  {
    id: 'slack',
    nome: 'Slack',
    descricao: 'Buscar e ler canais e threads, mandar mensagens com o seu ok.',
    categoria: 'trabalho',
    transporte: 'http',
    url: 'https://mcp.slack.com/mcp',
    autenticacao: 'token',
    ajudaToken:
      'O Slack não aceita registro automático: crie um app em api.slack.com/apps, ligue o MCP e cole aqui o token de usuário (xoxp-).',
    docs: 'https://docs.slack.dev/ai/slack-mcp-server/',
    cor: '#e01e5a',
  },
  {
    id: 'notion',
    nome: 'Notion',
    descricao: 'Buscar, ler e criar páginas e bancos de dados.',
    categoria: 'trabalho',
    transporte: 'http',
    url: 'https://mcp.notion.com/mcp',
    autenticacao: 'oauth',
    docs: 'https://developers.notion.com/docs/mcp',
    cor: '#d9d9d9',
  },
  {
    id: 'linear',
    nome: 'Linear',
    descricao: 'Issues, projetos e ciclos.',
    categoria: 'trabalho',
    transporte: 'http',
    url: 'https://mcp.linear.app/mcp',
    autenticacao: 'oauth',
    docs: 'https://linear.app/docs/mcp',
    cor: '#7c83f0',
  },
  {
    id: 'atlassian',
    nome: 'Jira e Confluence',
    descricao: 'Issues do Jira e páginas do Confluence (Atlassian Rovo).',
    categoria: 'trabalho',
    transporte: 'http',
    url: 'https://mcp.atlassian.com/v2/mcp',
    autenticacao: 'oauth',
    docs: 'https://support.atlassian.com/atlassian-rovo-mcp-server/docs/getting-started-with-the-atlassian-remote-mcp-server/',
    cor: '#3b82f6',
  },
  {
    id: 'asana',
    nome: 'Asana',
    descricao: 'Tarefas e projetos.',
    categoria: 'trabalho',
    transporte: 'http',
    url: 'https://mcp.asana.com/v2/mcp',
    autenticacao: 'oauth',
    precisaCliente:
      'A Asana não faz registro automático: crie um app MCP em app.asana.com/0/my-apps e cole o client ID e o client secret.',
    docs: 'https://developers.asana.com/docs/using-asanas-mcp-server',
    cor: '#f06a6a',
  },
  {
    id: 'sentry',
    nome: 'Sentry',
    descricao: 'Erros, desempenho e o que quebrou depois do último deploy.',
    categoria: 'código',
    transporte: 'http',
    url: 'https://mcp.sentry.dev/mcp',
    autenticacao: 'oauth',
    docs: 'https://docs.sentry.io/ai/mcp/',
    cor: '#a78bfa',
  },
  {
    id: 'context7',
    nome: 'Context7',
    descricao: 'Documentação atual de bibliotecas, para o agente não inventar API.',
    categoria: 'código',
    transporte: 'http',
    url: 'https://mcp.context7.com/mcp',
    autenticacao: 'nenhuma',
    docs: 'https://github.com/upstash/context7',
    cor: '#34d399',
  },
  {
    id: 'playwright',
    nome: 'Navegador (Playwright)',
    descricao: 'Um navegador na sua máquina que o agente controla: abre páginas, clica, preenche.',
    categoria: 'local',
    transporte: 'stdio',
    url: 'npx',
    args: ['-y', '@playwright/mcp@latest'],
    autenticacao: 'nenhuma',
    docs: 'https://github.com/microsoft/playwright-mcp',
    cor: '#2ead33',
  },
  {
    id: 'arquivos',
    nome: 'Pasta do computador',
    descricao: 'Dá acesso a uma pasta sua além do computador do agente.',
    categoria: 'local',
    transporte: 'stdio',
    url: 'npx',
    args: ['-y', '@modelcontextprotocol/server-filesystem', '~/Documentos'],
    autenticacao: 'nenhuma',
    docs: 'https://github.com/modelcontextprotocol/servers/tree/main/src/filesystem',
    cor: '#f2c94c',
  },
]

/** Acesso de um agente a uma conexão fica em acessos["app:<id>"]. */
export const chaveApp = (conexaoId: Id) => `app:${conexaoId}`

/** O que o servidor empurra pelo SSE. O front só refaz a busca do que mudou. */
export type Aviso =
  | { tipo: 'mensagem'; conversaId: Id; mensagem: Mensagem }
  | { tipo: 'mensagem-alterada'; conversaId: Id; mensagem: Mensagem }
  | { tipo: 'agente'; agente: Agente }
  | { tipo: 'execucao'; execucao: Execucao }
  | { tipo: 'aprovacao'; aprovacao: Aprovacao }
  | { tipo: 'delegacao'; delegacao: Delegacao }
  | { tipo: 'tarefa'; tarefa: Tarefa }
  | { tipo: 'rotina'; rotina: Rotina }
  | { tipo: 'conversa'; conversa: Conversa; removida?: boolean }
  | { tipo: 'memoria'; memoria: Memoria; removida?: boolean }
  | { tipo: 'habilidade'; habilidade: Habilidade; removida?: boolean }
  | { tipo: 'entrega'; entrega: Entrega }
  | { tipo: 'conexao'; conexao: Conexao; removida?: boolean }
  | { tipo: 'pagina'; pagina: PaginaWiki; removida?: boolean }
  | { tipo: 'maquina'; maquina: Maquina; removida?: boolean }
  | { tipo: 'tela'; tela: EstadoTela }
  /** o uso da tela de um agente mudou (a tela relê o uso; o aviso não leva título) */
  | { tipo: 'tela_uso'; maquinaId: Id; agenteId: Id; em: number }
  | { tipo: 'cofre'; item: ItemCofre; removido?: boolean }
  | { tipo: 'contas_ia'; workspaceId: Id }
  | { tipo: 'setor'; setor: Setor; removido?: boolean }
  | { tipo: 'cargoTime'; cargo: CargoTime; removido?: boolean }
  | { tipo: 'membros' }
  /** os ajustes mudaram: cada um relê o painel (o que vê depende das permissões dela) */
  | { tipo: 'workspace' }
  | { tipo: 'proposta'; proposta: Proposta }
  | { tipo: 'mudanca'; mudanca: Mudanca }
  /** o escopo de um agente nesta conversa mudou (a tela relê; o aviso não leva o escopo) */
  | { tipo: 'escopo'; conversaId: Id; agenteId: Id }

/**
 * Preço de tabela por milhão de tokens (entrada, saída), em dólares, da página de preços da
 * Anthropic em dez/2026. Haiku usa a faixa de até 100 mil tokens. Modelos locais custam zero;
 * modelos sem preço aqui aparecem só em tokens.
 */
export const PRECOS: Record<string, [number, number]> = {
  'claude-opus-5-5': [4, 20],
  'claude-sonnet-5-5': [2, 10],
  'claude-haiku-5-5': [0.1, 0.5],
}

/** Versão da tabela `PRECOS`: muda junto com ela, para um número de custo dizer de que preço veio. */
export const VERSAO_PRECOS = '2026-12'

/** Custo em dólares, ou null quando o modelo não tem preço conhecido. */
export function custo(
  provedor: Provedor,
  modelo: string,
  entrada: number,
  saida: number,
  precos?: AjustesWorkspace['precos'],
): number | null {
  if (provedor === 'ollama' || provedor === 'demo') return 0
  const proprio = precos?.[modelo]
  if (proprio) return (entrada * proprio.entrada + saida * proprio.saida) / 1_000_000
  const p = PRECOS[modelo]
  return p ? (entrada * p[0] + saida * p[1]) / 1_000_000 : null
}

/** Os modelos que o broto.chat sabe quanto custam (para pedir o preço só dos outros). */
export const temPreco = (provedor: Provedor, modelo: string) =>
  provedor === 'ollama' || provedor === 'demo' || modelo in PRECOS

/** Grupos de ferramentas e o acesso padrão de um agente novo. */
export const GRUPOS_FERRAMENTAS: { id: string; nome: string; descricao: string; padrao: Acesso }[] = [
  {
    id: 'arquivos',
    nome: 'Arquivos do computador',
    descricao: 'Pasta própria do agente na sua máquina',
    padrao: 'escrever',
  },
  { id: 'comandos', nome: 'Terminal', descricao: 'Rodar comandos na pasta do agente', padrao: 'nenhum' },
  { id: 'web', nome: 'Internet', descricao: 'Abrir páginas e chamar APIs públicas', padrao: 'ler' },
  {
    id: 'tarefas',
    nome: 'Tarefas e rotinas',
    descricao: 'Criar tarefas e marcar retornos',
    padrao: 'escrever',
  },
  {
    id: 'memoria',
    nome: 'Memória',
    descricao: 'Lembrar preferências e fatos entre conversas',
    padrao: 'escrever',
  },
  {
    id: 'computador',
    nome: 'Computador e navegador',
    descricao: 'Ver a tela da máquina do agente, usar mouse, teclado e o navegador dela',
    padrao: 'escrever',
  },
  {
    id: 'cofre',
    nome: 'Cofre',
    descricao: 'Ler: ver os nomes e pedir um login ou chave a você. Escrever: usar, sem ver os valores',
    padrao: 'ler',
  },
  {
    id: 'wiki',
    nome: 'Wiki do time',
    descricao: 'Ler e escrever as páginas que todo o time consulta',
    padrao: 'escrever',
  },
  {
    id: 'conversas',
    nome: 'Conversas',
    descricao: 'Escrever em canais e chamar outros agentes',
    padrao: 'escrever',
  },
  {
    id: 'gestao',
    nome: 'Gestão do time',
    descricao:
      'Ler: ver todos os agentes, ajustes e o histórico. Escrever: criar e mudar agentes, ajustes e rotinas, sempre com o limite de quem pediu',
    padrao: 'nenhum',
  },
]

/** Grupos que só existem por escolha: ficam fora do padrão de um agente novo. */
const SO_POR_ESCOLHA = new Set(['gestao'])

export const ACESSOS_PADRAO: Record<string, Acesso> = Object.fromEntries(
  GRUPOS_FERRAMENTAS.filter((g) => !SO_POR_ESCOLHA.has(g.id)).map((g) => [g.id, g.padrao]),
)

/**
 * O acesso que vale num grupo. A gestão do time é do agente principal (o braço direito) sem
 * precisar marcar nada; nos outros, só se alguém der.
 */
export function acessoEfetivo(
  agente: Pick<Agente, 'id' | 'acessos'>,
  grupo: string,
  principalId: Id | null,
): Acesso {
  const definido = agente.acessos[grupo]
  if (definido) return definido
  if (grupo === 'gestao') return agente.id === principalId ? 'escrever' : 'nenhum'
  return GRUPOS_FERRAMENTAS.find((g) => g.id === grupo)?.padrao ?? 'nenhum'
}

/** Cores do Broto que um agente pode ter (nomes do motor do mascote). */
export const CORES_BROTO = ['ouro', 'orange', 'rose', 'violet', 'bleu', 'turquoise', 'vert', 'ambre'] as const
export type CorBroto = (typeof CORES_BROTO)[number]

/** Habilidades prontas: as três primeiras entram em todo workspace novo; as outras ficam na Loja. */
export const HABILIDADES_PRONTAS: Pick<Habilidade, 'nome' | 'titulo' | 'descricao' | 'instrucao'>[] = [
  {
    nome: 'o-que-ha-de-novo',
    titulo: 'O que há de novo',
    descricao: 'Resumo do que o time fez nas últimas 24 horas',
    instrucao:
      '1. Comece pelo que espera a pessoa (aprovações, perguntas).\n2. Depois, o que cada agente terminou, em uma linha cada.\n3. Termine com o que está em andamento e quando deve acabar.',
  },
  {
    nome: 'ata',
    titulo: 'Ata de reunião',
    descricao: 'Decisões, responsáveis e próximos passos',
    instrucao:
      '1. Leia a conversa ou as notas indicadas.\n2. Escreva ata.md com: Decisões, Responsáveis (quem faz o quê até quando) e Pendências.\n3. Entregue o arquivo.',
  },
  {
    nome: 'plano-da-semana',
    titulo: 'Plano da semana',
    descricao: 'Organiza as tarefas abertas em dias',
    instrucao:
      '1. Veja as tarefas a fazer e em andamento.\n2. Distribua de segunda a sexta, no máximo 3 por dia, o mais importante primeiro.\n3. Escreva plano-da-semana.md e entregue.',
  },
  {
    nome: 'revisar-texto',
    titulo: 'Revisar texto',
    descricao: 'Corrige, encurta e mantém o tom',
    instrucao:
      '1. Corrija ortografia e gramática.\n2. Corte o que repete; frases curtas.\n3. Mantenha o tom de quem escreveu.\n4. Devolva o texto revisado e, embaixo, a lista do que mudou.',
  },
  {
    nome: 'pesquisa-rapida',
    titulo: 'Pesquisa rápida',
    descricao: 'Três a cinco fontes, com links, fato separado de opinião',
    instrucao:
      '1. Busque de 3 a 5 fontes recentes.\n2. Para cada uma: o que diz, em uma linha, e o link.\n3. Separe fatos de opiniões.\n4. Termine com a conclusão em duas frases.',
  },
  {
    nome: 'responder-cliente',
    titulo: 'Responder cliente',
    descricao: 'Rascunho de resposta educada e direta',
    instrucao:
      '1. Entenda o pedido do cliente.\n2. Escreva um rascunho curto: agradecimento, resposta, próximo passo.\n3. Não envie: deixe o rascunho para a pessoa aprovar.',
  },
]

export * from './ambiente'
export * from './autonomia'
export * from './caixa'
export * from './cartao'
export * from './cerebro'
export * from './computador'
export * from './equipe'
export * from './escopoConversa'
export * from './gestao'
export * from './gravacao'
export * from './logSeguro'
export * from './maquina'
export * from './notch'
export * from './skill'
export * from './visibilidade'

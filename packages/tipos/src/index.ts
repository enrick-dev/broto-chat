/**
 * Tipos compartilhados entre banco, servidor, motor e front. Só tipos e constantes puras:
 * nada aqui importa Bun, Node ou o DOM.
 */

export type Id = string

export interface Pessoa {
  id: Id
  email: string
  nome: string
  criadoEm: number
}

export type Cargo = 'dono' | 'admin' | 'membro'

export interface Workspace {
  id: Id
  nome: string
  criadoEm: number
  ajustes: AjustesWorkspace
}

export interface AjustesWorkspace {
  /** o que pede aprovação: só o arriscado (padrão), tudo o que escreve, ou nada */
  aprovacoes: 'arriscado' | 'escrita' | 'nada'
  /** "simples" evita termos técnicos nas respostas */
  linguagem: 'simples' | 'tecnica'
  /** "Como fiz" já aberto nas mensagens */
  comoFizAberto: boolean
  fuso: string
  /** o agente principal: responde no Início e resume o que os outros fizeram */
  principalId: Id | null
}

export const AJUSTES_PADRAO: AjustesWorkspace = {
  aprovacoes: 'arriscado',
  linguagem: 'simples',
  comoFizAberto: false,
  fuso: 'America/Sao_Paulo',
  principalId: null,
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
  estado: EstadoAgente
  estadoDesde: number
  /** o que está fazendo agora, em uma linha */
  atividade: string
  responsavelId: Id | null
  arquivado: boolean
  criadoEm: number
}

export type TipoConversa = 'canal' | 'direta'

export interface Conversa {
  id: Id
  workspaceId: Id
  tipo: TipoConversa
  nome: string
  descricao: string
  /** numa conversa direta com agente, o agente */
  agenteId: Id | null
  criadoEm: number
  naoLidas?: number
  ultimaEm?: number
}

export interface Participante {
  tipo: 'pessoa' | 'agente'
  id: Id
}

export type Parte =
  | { tipo: 'passos'; itens: Passo[] }
  | { tipo: 'entrega'; entregaId: Id; titulo: string; formato: string; resumo: string }
  | { tipo: 'aprovacao'; aprovacaoId: Id }
  | { tipo: 'mudanca'; titulo: string; antes: string; depois: string; motivo: string; desfeita?: boolean }
  | { tipo: 'erro'; texto: string }
  | { tipo: 'memoria'; memoriaId: Id; texto: string }

export interface Passo {
  texto: string
  estado: 'feito' | 'rodando' | 'falhou' | 'esperando'
  em: number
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
  pedido: string
  titulo: string
  estado: EstadoExecucao
  passos: Passo[]
  tokensEntrada: number
  tokensSaida: number
  erro: string | null
  criadoEm: number
  atualizadoEm: number
}

export type Risco = 'baixo' | 'medio' | 'alto'

export interface Aprovacao {
  id: Id
  workspaceId: Id
  execucaoId: Id
  agenteId: Id
  conversaId: Id | null
  ferramenta: string
  argumentos: Record<string, unknown>
  titulo: string
  resumo: string
  risco: Risco
  estado: 'pendente' | 'aprovada' | 'recusada'
  decididaPor: Id | null
  decididaEm: number | null
  criadoEm: number
}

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
  criadoEm: number
  atualizadoEm: number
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
  usos: number
  criadoEm: number
  atualizadoEm: number
}

export interface Evento {
  id: Id
  workspaceId: Id
  tipo: string
  atorTipo: 'pessoa' | 'agente' | 'sistema'
  atorId: Id | null
  resumo: string
  dados: Record<string, unknown>
  criadoEm: number
}

/** O que o servidor empurra pelo SSE. O front só refaz a busca do que mudou. */
export type Aviso =
  | { tipo: 'mensagem'; conversaId: Id; mensagem: Mensagem }
  | { tipo: 'mensagem-alterada'; conversaId: Id; mensagem: Mensagem }
  | { tipo: 'agente'; agente: Agente }
  | { tipo: 'execucao'; execucao: Execucao }
  | { tipo: 'aprovacao'; aprovacao: Aprovacao }
  | { tipo: 'tarefa'; tarefa: Tarefa }
  | { tipo: 'rotina'; rotina: Rotina }
  | { tipo: 'conversa'; conversa: Conversa }
  | { tipo: 'memoria'; memoria: Memoria; removida?: boolean }
  | { tipo: 'habilidade'; habilidade: Habilidade; removida?: boolean }
  | { tipo: 'entrega'; entrega: Entrega }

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

/** Custo em dólares, ou null quando o modelo não tem preço conhecido. */
export function custo(provedor: Provedor, modelo: string, entrada: number, saida: number): number | null {
  if (provedor === 'ollama' || provedor === 'demo') return 0
  const p = PRECOS[modelo]
  return p ? (entrada * p[0] + saida * p[1]) / 1_000_000 : null
}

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
    id: 'conversas',
    nome: 'Conversas',
    descricao: 'Escrever em canais e chamar outros agentes',
    padrao: 'escrever',
  },
]

export const ACESSOS_PADRAO: Record<string, Acesso> = Object.fromEntries(
  GRUPOS_FERRAMENTAS.map((g) => [g.id, g.padrao]),
)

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

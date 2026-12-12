import { z } from 'zod'
import raiz from '../../../package.json'

/** Versão do produto: vem do package.json da raiz, que o `bun build --compile` embute no binário (`npm_package_version` some lá). O desktop e a tag de release precisam bater com ela. */
export const VERSAO: string = raiz.version

/**
 * Todas as variáveis de ambiente do broto.chat, num lugar só. Nenhum outro pacote lê
 * `process.env` direto: lê `config()`.
 */
export const esquema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  /** onde escutar: 0.0.0.0 (rede toda) ou 127.0.0.1 (só este computador, como no app) */
  HOST: z.string().default('0.0.0.0'),
  /**
   * token do app de computador que ligou este servidor: abre as rotas de sistema (cópia do
   * banco, se há agente trabalhando). Sem ele, essas rotas não existem.
   */
  APP_TOKEN: z.string().min(32).optional(),
  /** endereço público, usado em links e cookies */
  PUBLIC_URL: z.url().default('http://localhost:3000'),
  /** como as máquinas deste servidor falam com ele (padrão: http://localhost:PORT) */
  ENDERECO_INTERNO: z.url().optional(),
  /** canal de atualização deste servidor, mostrado na tela Servidor */
  CANAL: z.enum(['estavel', 'beta']).default('estavel'),
  /** pasta dos dados locais: banco SQLite, segredo e o "computador" de cada agente */
  DATA_DIR: z.string().default('.broto'),
  /** segredo-mestre: as chaves de cifra derivam dele; sem ele, um é gerado em DATA_DIR */
  BROTO_SECRET: z.string().min(32).optional(),
  /** o programa da máquina já compilado (app de computador, VPS): liga as máquinas "neste servidor" */
  MAQUINA_BIN: z.string().optional(),
  /** pasta do front já compilado, servida pelo servidor em produção */
  WEB_DIR: z.string().optional(),
  /** chaves de provedores usadas quando o workspace não cadastrou as suas */
  ANTHROPIC_API_KEY: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_BASE_URL: z.url().optional(),
  /** Ollama local, o provedor sem nuvem */
  OLLAMA_URL: z.url().default('http://localhost:11434'),
  /** comando do Claude Code CLI, para agentes que rodam com ele */
  CLAUDE_BIN: z.string().default('claude'),
  /**
   * servidor de e-mail para convites e avisos: smtps://usuario:senha@host:465 (TLS direto) ou
   * smtp://host:25 (sem cifra, só em rede local). Sem ele, convites viram só link.
   */
  SMTP_URL: z
    .string()
    .regex(/^smtps?:\/\//, 'use smtp:// ou smtps://')
    .optional(),
  /** webhook que recebe a auditoria exportada (JSON Lines). Sem ele, só o download existe */
  AUDITORIA_WEBHOOK_URL: z.url().optional(),
  /** remetente dos e-mails */
  SMTP_DE: z.string().default('broto.chat <naoresponda@broto.chat>'),
  /**
   * o servidor está atrás de um proxy de confiança (tailscale funnel, nginx): só então o IP vem
   * de X-Forwarded-For. Sem isso o cabeçalho é ignorado, para ninguém forjar o IP e fugir do limite.
   */
  TRUST_PROXY: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  /** nível mínimo dos logs do servidor */
  LOG_NIVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  /** formato dos logs: json (uma linha por evento, para servidor) ou texto */
  LOG_FORMATO: z.enum(['json', 'texto']).default('texto'),
  /** token que abre GET /api/metricas (mínimo 32 caracteres). Sem ele, as métricas ficam fechadas */
  METRICAS_TOKEN: z.string().min(32, 'precisa de pelo menos 32 caracteres').optional(),
  /** falhas por IP (ou por e-mail) na janela antes de responder 429 */
  LIMITE_TENTATIVAS: z.coerce.number().int().positive().default(10),
  /** janela do limite de tentativas, em segundos */
  LIMITE_JANELA_S: z.coerce.number().int().positive().default(900),
  /** teto de contas de IA em uso por workspace */
  MAX_CONTAS_IA: z.coerce.number().int().positive().default(50),
  /** aceita contas de IA locais em rede privada (10/8, 172.16/12, 192.168/16). Link-local nunca. */
  CONTAS_IA_REDE_PRIVADA: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  /**
   * hosts (ou host:porta) da rede interna que as conexões MCP por HTTP podem alcançar (#527),
   * separados por vírgula. Ex.: "localhost:8765,10.0.0.7". Com HOST em loopback, localhost já vale.
   */
  CONEXOES_REDE_INTERNA: z
    .string()
    .default('')
    .transform((v) =>
      v
        .split(',')
        .map((h) => h.trim().toLowerCase())
        .filter(Boolean),
    ),
  /**
   * "Entrar neste computador" sem senha (#356): desligado por padrão. Só funciona com HOST em
   * loopback, APP_TOKEN definido e pedido vindo do próprio computador, sem proxy.
   */
  ENTRAR_NESTE_COMPUTADOR: z.enum(['ligado', 'desligado']).default('desligado'),
  /**
   * conexões com apps por comando local (MCP stdio), que rodam no processo do servidor (#691, ADR
   * 0044). Sem valor: ligadas só quando o servidor escuta em loopback e o endereço público também é
   * deste computador (app de computador); num servidor exposto ficam desligadas.
   */
  CONEXOES_STDIO: z.enum(['ligado', 'desligado']).optional(),
  /** busca por embeddings na memória: desligada por padrão, só por escolha da pessoa */
  MEMORIA_EMBEDDINGS: z.enum(['ligado', 'desligado']).default('desligado'),
  /** modelo de embedding do Ollama usado na busca por similaridade da memória */
  MEMORIA_EMBEDDING_MODELO: z.string().default('nomic-embed-text'),
  /**
   * cadastro sem convite depois do primeiro acesso. Sem valor: aberto só quando o endereço é
   * local (localhost, 127.x, rede privada); em endereço público (funnel, VPS) fica fechado.
   */
  CADASTRO_ABERTO: z.enum(['true', 'false']).optional(),
  /** tempo máximo de um comando do agente, em segundos (padrão 60, no máximo 600) */
  COMANDO_TIMEOUT_S: z.coerce.number().int().min(1).max(600).default(60),
  /** saída máxima de um comando do agente, em KB; passou disso, o comando é encerrado (padrão 256) */
  COMANDO_MAX_SAIDA_KB: z.coerce.number().int().min(1).max(10_240).default(256),
  /** repetições de uma chamada ao provedor em erro transitório (429, 5xx, rede); 0 desliga (padrão 2) */
  PROVEDOR_REPETICOES: z.coerce.number().int().min(0).max(10).default(2),
  /** espera antes da primeira repetição, em ms; dobra a cada uma (padrão 1000) */
  PROVEDOR_RECUO_MS: z.coerce.number().int().min(0).max(600_000).default(1000),
  /** teto da espera entre repetições, em ms (padrão 30000) */
  PROVEDOR_RECUO_MAX_MS: z.coerce.number().int().min(0).max(600_000).default(30_000),
  /**
   * acima de quantas ferramentas as dos apps conectados saem da lista inicial e o agente as acha
   * por busca (ADR 0041); 0 desliga e manda todas (padrão 60)
   */
  FERRAMENTAS_LIMITE: z.coerce.number().int().min(0).max(10_000).default(60),
  /** intervalo do agendador de rotinas, em ms */
  AGENDADOR_MS: z.coerce.number().int().positive().default(30_000),
})

export type Config = z.infer<typeof esquema>

function mensagem(i: z.core.$ZodIssue): string {
  switch (i.code) {
    case 'invalid_type':
      return `valor inválido, esperava ${tipoPt(i.expected)}`
    case 'too_small':
      return i.origin === 'string'
        ? `precisa de pelo menos ${i.minimum} caracteres`
        : `precisa ser maior ou igual a ${i.minimum}`
    case 'invalid_format':
      if (i.format === 'url') return 'precisa ser um endereço completo (ex.: https://exemplo.com)'
      return i.format === 'regex' ? i.message : 'formato inválido'
    case 'invalid_value':
      return `use um destes valores: ${i.values.map(String).join(', ')}`
    default:
      return i.message
  }
}

function tipoPt(t: string): string {
  return t === 'number' ? 'um número' : t === 'int' ? 'um número inteiro' : 'texto'
}

/** Uma linha por variável, em português, sem repetir o valor (pode ser senha). */
export function descreveErros(erro: z.ZodError): string {
  return erro.issues.map((i) => `- ${i.path.join('.') || 'config'}: ${mensagem(i)}`).join('\n')
}

/** O endereço aponta para este computador ou para a rede local (nada exposto à internet)? */
export function enderecoLocal(url: string): boolean {
  let h: string
  try {
    h = new URL(url).hostname
  } catch {
    return false
  }
  if (h === 'localhost' || h.endsWith('.local') || h === '[::1]') return true
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h)
  if (!m) return false
  const [a, b, c, d] = m.slice(1).map(Number) as [number, number, number, number]
  if ([a, b, c, d].some((n) => n > 255)) return false
  return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31)
}

/** Quem não tem convite pode criar conta? Sempre pode no primeiro acesso (decidido na rota). */
export function cadastroAberto(c: Pick<Config, 'CADASTRO_ABERTO' | 'PUBLIC_URL'>): boolean {
  return c.CADASTRO_ABERTO ? c.CADASTRO_ABERTO === 'true' : enderecoLocal(c.PUBLIC_URL)
}

/** O nome aponta só para este computador (loopback)? Rede privada não conta. */
export function soEsteComputador(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, '').toLowerCase()
  return h === 'localhost' || h === '::1' || /^127(\.\d{1,3}){3}$/.test(h)
}

/**
 * Conexões por comando local podem rodar? Com `CONEXOES_STDIO` vale o que foi escolhido. Sem ele,
 * só quando o servidor escuta em loopback e o endereço público também é deste computador: um túnel
 * (funnel) ou um proxy expõem o servidor mesmo com HOST em loopback.
 */
export function conexoesStdio(c: Pick<Config, 'CONEXOES_STDIO' | 'HOST' | 'PUBLIC_URL'>): boolean {
  if (c.CONEXOES_STDIO) return c.CONEXOES_STDIO === 'ligado'
  let publico: string
  try {
    publico = new URL(c.PUBLIC_URL).hostname
  } catch {
    return false
  }
  return soEsteComputador(c.HOST) && soEsteComputador(publico)
}

let cache: Config | undefined

export function config(env: Record<string, string | undefined> = process.env): Config {
  if (cache && env === process.env) return cache
  const lido = esquema.safeParse(env)
  if (!lido.success) {
    throw new Error(`Configuração inválida:\n${descreveErros(lido.error)}`)
  }
  if (env === process.env) cache = lido.data
  return lido.data
}

export { VERSAO_MINIMA_APP, VERSAO_MINIMA_SERVIDOR } from '@broto/tipos/versoes'

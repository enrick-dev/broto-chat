import { z } from 'zod'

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
  /** remetente dos e-mails */
  SMTP_DE: z.string().default('broto.chat <naoresponda@broto.chat>'),
  /**
   * cadastro sem convite depois do primeiro acesso. Sem valor: aberto só quando o endereço é
   * local (localhost, 127.x, rede privada); em endereço público (funnel, VPS) fica fechado.
   */
  CADASTRO_ABERTO: z.enum(['true', 'false']).optional(),
  /** intervalo do agendador de rotinas, em ms */
  AGENDADOR_MS: z.coerce.number().int().positive().default(30_000),
})

export type Config = z.infer<typeof esquema>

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

let cache: Config | undefined

export function config(env: Record<string, string | undefined> = process.env): Config {
  if (cache && env === process.env) return cache
  const lido = esquema.safeParse(env)
  if (!lido.success) {
    throw new Error(`Configuração inválida:\n${z.prettifyError(lido.error)}`)
  }
  if (env === process.env) cache = lido.data
  return lido.data
}

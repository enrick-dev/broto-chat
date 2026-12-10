import { z } from 'zod'

/**
 * Todas as variáveis de ambiente do broto.chat, num lugar só. Nenhum outro pacote lê
 * `process.env` direto: lê `config()`.
 */
export const esquema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  /** endereço público, usado em links e cookies */
  PUBLIC_URL: z.url().default('http://localhost:3000'),
  /** como as máquinas deste servidor falam com ele (padrão: http://localhost:PORT) */
  ENDERECO_INTERNO: z.url().optional(),
  /** pasta dos dados locais: banco SQLite, segredo e o "computador" de cada agente */
  DATA_DIR: z.string().default('.broto'),
  /** segredo-mestre: as chaves de cifra derivam dele; sem ele, um é gerado em DATA_DIR */
  BROTO_SECRET: z.string().min(32).optional(),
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
  /** intervalo do agendador de rotinas, em ms */
  AGENDADOR_MS: z.coerce.number().int().positive().default(30_000),
})

export type Config = z.infer<typeof esquema>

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

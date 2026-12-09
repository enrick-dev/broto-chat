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
  /** Postgres com pgvector; vazio nos testes, que usam PGlite em memória */
  DATABASE_URL: z.string().optional(),
  /** segredo-mestre: as chaves de cifra derivam dele */
  BROTO_SECRET: z.string().min(32).optional(),
  /** pasta do front já compilado, servida pelo servidor em produção */
  WEB_DIR: z.string().optional(),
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

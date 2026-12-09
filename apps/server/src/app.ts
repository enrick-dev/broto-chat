import { config } from '@broto/config'
import { Hono } from 'hono'
import { serveStatic } from 'hono/bun'

/**
 * O servidor do broto.chat: API em /api, tempo real (depois) em /ws e, em produção, o front
 * compilado. Um processo só, para o self-host ser simples.
 */
export function criaApp(c = config()) {
  const app = new Hono()

  app.get('/api/health', (ctx) => ctx.json({ ok: true, versao: process.env.npm_package_version ?? 'dev' }))

  if (c.WEB_DIR) {
    app.use('/*', serveStatic({ root: c.WEB_DIR }))
    // a SPA cuida das rotas: tudo o que não é arquivo vai para o index
    app.get('*', serveStatic({ path: `${c.WEB_DIR}/index.html` }))
  }

  return app
}

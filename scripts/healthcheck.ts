/**
 * Healthcheck da imagem Docker (sem curl na imagem slim).
 * Falha se /api/health não responder 200 com o campo publico, ou se a ponte MCP sumir (404).
 * A ponte sem credencial responde 401, e isso é o esperado: só 404 indica rota ausente.
 */
const base = `http://127.0.0.1:${process.env.PORT ?? 3000}`
const limite = () => AbortSignal.timeout(4000)

try {
  const h = await fetch(`${base}/api/health`, { signal: limite() })
  const corpo = (await h.json()) as { publico?: unknown }
  if (!h.ok || typeof corpo.publico !== 'string' || corpo.publico === '') {
    console.error(`health inválido (${h.status})`)
    process.exit(1)
  }
  const p = await fetch(`${base}/api/mcp/ponte`, { method: 'POST', signal: limite() })
  if (p.status === 404) {
    console.error('ponte MCP ausente (404)')
    process.exit(1)
  }
} catch (e) {
  console.error(`healthcheck falhou: ${e instanceof Error ? e.message : String(e)}`)
  process.exit(1)
}

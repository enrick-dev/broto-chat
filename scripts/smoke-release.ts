#!/usr/bin/env bun
/**
 * Smoke test de release: sobe o servidor compilado com dados temporários e confere
 * /api/health (campo publico), /api/mcp/ponte (diferente de 404) e o nome da agente principal.
 * Uso: bun scripts/smoke-release.ts <caminho do binário broto-servidor> [pasta da interface]
 * Nunca dê zip ou binário como bom sem passar por aqui.
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const binario = process.argv[2]
const web = process.argv[3]
if (!binario) {
  console.error('uso: bun scripts/smoke-release.ts <binário do servidor> [pasta da interface]')
  process.exit(2)
}

const NOME_ESPERADO = 'Seiva'
const porta = 20000 + Math.floor(Math.random() * 20000)
const base = `http://127.0.0.1:${porta}`
const dados = mkdtempSync(join(tmpdir(), 'broto-smoke-'))
const proc = Bun.spawn([binario], {
  env: {
    PATH: process.env.PATH ?? '',
    PORT: String(porta),
    DATA_DIR: dados,
    ...(web ? { WEB_DIR: web } : {}),
  },
  stdout: 'ignore',
  stderr: 'pipe',
})

const falhas: string[] = []
const confere = (ok: boolean, msg: string) => {
  console.log(`${ok ? 'ok   ' : 'FALHA'} ${msg}`)
  if (!ok) falhas.push(msg)
}

try {
  let health: Record<string, unknown> | null = null
  for (let i = 0; i < 60 && !health; i++) {
    try {
      const r = await fetch(`${base}/api/health`)
      if (r.ok) health = (await r.json()) as Record<string, unknown>
    } catch {
      await Bun.sleep(500)
    }
  }
  confere(health !== null, 'servidor subiu e /api/health respondeu 200')
  if (health) {
    confere(typeof health.publico === 'string' && health.publico !== '', 'health tem o campo publico')
    confere(health.app === 'broto.chat', 'health.app é broto.chat')
    confere(health.versao !== 'dev', `health.versao não é "dev" (${String(health.versao)})`)
  }

  const ponte = await fetch(`${base}/api/mcp/ponte`, { method: 'POST' })
  confere(ponte.status !== 404, `/api/mcp/ponte não é 404 (${ponte.status})`)

  // o front servido tem que ser o da main: o Broto da interface traz as reações (#416)
  const MARCAS_FRONT = ['acompanha-digitacao', 'espiadinha', 'le-mensagem']
  const pet = await fetch(`${base}/broto-pet.js`)
  const petTexto = pet.ok ? await pet.text() : ''
  for (const m of MARCAS_FRONT) confere(petTexto.includes(m), `broto-pet.js servido contém "${m}"`)

  const cad = await fetch(`${base}/api/conta/cadastro`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ nome: 'Smoke', email: 'smoke@example.com', senha: 'smoke-12345678' }),
  })
  confere(cad.status === 201, `cadastro respondeu 201 (${cad.status})`)
  if (cad.status === 201) {
    const cookie = (cad.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
    const ws = ((await cad.json()) as { workspaces: { id: string }[] }).workspaces[0]?.id
    const w = await fetch(`${base}/api/w/${ws}`, { headers: { cookie } })
    const nome = ((await w.json()) as { agentes: { nome: string }[] }).agentes?.[0]?.nome
    confere(nome === NOME_ESPERADO, `agente principal se chama ${NOME_ESPERADO} (veio: ${nome})`)
  }
} finally {
  proc.kill()
  rmSync(dados, { recursive: true, force: true })
}

if (falhas.length) {
  console.error(`\nsmoke test falhou: ${falhas.length} item(ns)`)
  process.exit(1)
}
console.log('\nsmoke test ok')

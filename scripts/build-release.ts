#!/usr/bin/env bun
/**
 * Build único do binário do servidor para a máquina atual, com checagem no fim.
 * Faz: build da interface, compila o servidor, roda o smoke test (/api/health e ponte MCP).
 * Não publica nada, não cria tag nem release.
 * Uso: bun scripts/build-release.ts [pasta de saída, padrão build/release]
 */
import { mkdirSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { $ } from 'bun'

const raiz = resolve(import.meta.dir, '..')
const saida = resolve(process.argv[2] ?? join(raiz, 'build', 'release'))
const exe = process.platform === 'win32' ? '.exe' : ''
const binario = join(saida, `broto-servidor${exe}`)
const web = join(raiz, 'apps', 'web', 'dist')

const passo = (t: string) => console.log(`\n==> ${t}`)

passo('interface')
await $`bun run --filter '@broto/web' build`.cwd(raiz)

passo('servidor')
rmSync(saida, { recursive: true, force: true })
mkdirSync(saida, { recursive: true })
await $`bun build --compile --minify ${join(raiz, 'apps', 'server', 'src', 'main.ts')} --outfile ${binario}`.cwd(
  raiz,
)

passo('smoke test (health, ponte MCP e nome da Seiva)')
await $`bun ${join(raiz, 'scripts', 'smoke-release.ts')} ${binario} ${web}`.cwd(raiz)

console.log(`\nbinário pronto e conferido: ${binario}\n(nada foi publicado)`)

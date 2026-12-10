#!/usr/bin/env bun
import { homedir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { conectaMaquina } from './conecta'

/**
 * A máquina do broto.chat: liga este computador (ou VPS, ou contêiner) a um servidor do
 * broto.chat para os agentes trabalharem nele.
 *
 *   bunx @broto/maquina --servidor https://meu.broto.chat --token <token>
 *   bunx @broto/maquina ... --computador   (a tela e o mouse de verdade deste computador)
 *
 * Também lê BROTO_SERVIDOR, BROTO_TOKEN e BROTO_RAIZ do ambiente.
 */
const { values } = parseArgs({
  options: {
    servidor: { type: 'string' },
    token: { type: 'string' },
    raiz: { type: 'string' },
    computador: { type: 'boolean' },
  },
})
const servidor = values.servidor ?? process.env.BROTO_SERVIDOR
const token = values.token ?? process.env.BROTO_TOKEN
if (!servidor || !token) {
  console.error('uso: broto-maquina --servidor <endereço> --token <token>')
  process.exit(1)
}
const raiz = values.raiz ?? process.env.BROTO_RAIZ ?? join(homedir(), '.broto-maquina')
// no modo computador, o app que ligou esta máquina lê as linhas "@uso" para mostrar quem está usando
const m = conectaMaquina({
  servidor,
  token,
  raiz,
  computador: Boolean(values.computador),
  usa: (agente, acao) => console.log(`@uso ${JSON.stringify({ agente, acao, em: Date.now() })}`),
  log: (s) => console.log(`[broto-maquina] ${s}`),
})
const sai = () => {
  m.para()
  process.exit(0)
}
process.on('SIGINT', sai)
process.on('SIGTERM', sai)

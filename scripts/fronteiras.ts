// Fronteiras entre pacotes: cada app e pacote só importa o que a tabela abaixo deixa.
// A regra está escrita no AGENTS.md ("Fronteiras entre pacotes"). Sem rede, sem dependência.
// Uso: bun scripts/fronteiras.ts   (sai com 1 se achar import fora da regra)
import { readFileSync } from 'node:fs'
import { dirname, join, normalize } from 'node:path'

// Quem pode importar quem, pelo diretório do workspace. O que não está na lista é proibido.
export const PERMITIDO: Record<string, string[]> = {
  'packages/tipos': [],
  'packages/tokens': [],
  'packages/config': ['packages/tipos'],
  'packages/db': ['packages/tipos', 'packages/config'],
  'packages/motor': ['packages/tipos', 'packages/config', 'packages/db'],
  'apps/server': ['packages/tipos', 'packages/config', 'packages/db', 'packages/motor', 'packages/tokens'],
  'apps/web': ['packages/tipos', 'packages/tokens'],
  'apps/desktop': ['packages/tipos', 'packages/config'],
  'apps/maquina': ['packages/tipos', 'packages/config'],
  'apps/broto': ['apps/maquina', 'packages/tipos', 'packages/config'],
}

// Exceções conhecidas, arquivo importado por arquivo. Cada uma precisa de motivo e de issue para sair.
export const EXCECOES: { de: string; para: string; motivo: string }[] = [
  {
    de: 'apps/web/',
    para: 'packages/motor/src/cron',
    motivo: 'cron é função pura sem import; mudar para packages/tipos (issue aberta para o dono do motor)',
  },
  {
    de: 'apps/server/src/maquinas.test.ts',
    para: 'apps/maquina/src/',
    motivo: 'teste de ponta a ponta do servidor com o cliente da máquina de verdade',
  },
]

// `para` termina em / quando vale para a pasta inteira; senão é o arquivo, sem extensão.
const casa = (alvo: string, para: string) => (para.endsWith('/') ? alvo.startsWith(para) : alvo === para)

const NOMES: Record<string, string> = {
  '@broto/tipos': 'packages/tipos',
  '@broto/tokens': 'packages/tokens',
  '@broto/config': 'packages/config',
  '@broto/db': 'packages/db',
  '@broto/motor': 'packages/motor',
  '@broto/server': 'apps/server',
  '@broto/web': 'apps/web',
  '@broto/desktop': 'apps/desktop',
  '@broto/maquina': 'apps/maquina',
  '@broto/cli': 'apps/broto',
}

export type Violacao = { arquivo: string; linha: number; importa: string; destino: string }

export const workspaceDe = (arquivo: string): string | undefined => {
  const m = /^(apps|packages)\/[^/]+/.exec(arquivo)
  return m ? m[0] : undefined
}

// Só o que é import de verdade: import/export ... from '...' (também a linha "} from" de import
// em várias linhas), import '...', import('...') e require('...').
const IMPORT =
  /^\s*(?:import|export|\})[^'"]*?\bfrom\s*['"]([^'"]+)['"]|^\s*import\s*['"]([^'"]+)['"]|\b(?:import|require)\s*\(\s*['"]([^'"]+)['"]/

export function destinoDe(arquivo: string, especificador: string): string | undefined {
  if (especificador.startsWith('@broto/')) {
    const nome = especificador.split('/').slice(0, 2).join('/')
    return NOMES[nome] ?? nome
  }
  if (!especificador.startsWith('.')) return undefined
  return normalize(join(dirname(arquivo), especificador))
}

export function verificar(arquivo: string, texto: string): Violacao[] {
  const origem = workspaceDe(arquivo)
  if (!origem) return []
  const permitidos = PERMITIDO[origem]
  const violacoes: Violacao[] = []
  texto.split('\n').forEach((linha, i) => {
    const m = IMPORT.exec(linha)
    const especificador = m?.[1] ?? m?.[2] ?? m?.[3]
    if (!especificador) return
    const caminho = destinoDe(arquivo, especificador)
    if (!caminho) return
    // package.json (versão) pode ser lido de qualquer lugar.
    if (caminho.endsWith('package.json')) return
    const destino = workspaceDe(caminho) ?? (especificador.startsWith('@broto/') ? caminho : undefined)
    if (!destino || destino === origem) return
    if (permitidos?.includes(destino)) return
    const alvo = caminho.replace(/\.tsx?$/, '')
    if (EXCECOES.some((e) => arquivo.startsWith(e.de) && casa(alvo, e.para))) return
    violacoes.push({ arquivo, linha: i + 1, importa: especificador, destino })
  })
  return violacoes
}

if (import.meta.main) {
  const lista = Bun.spawnSync(['git', 'ls-files', '-z', 'apps', 'packages'])
    .stdout.toString()
    .split('\0')
    .filter((f) => /\.(ts|tsx|mts|js|mjs)$/.test(f))
  const desconhecidos = new Set<string>()
  const violacoes: Violacao[] = []
  for (const f of lista) {
    const ws = workspaceDe(f)
    if (ws && !(ws in PERMITIDO)) desconhecidos.add(ws)
    violacoes.push(...verificar(f, readFileSync(f, 'utf8')))
  }
  for (const ws of desconhecidos) console.error(`${ws}: pacote novo fora da tabela de fronteiras`)
  for (const v of violacoes) console.error(`${v.arquivo}:${v.linha} importa ${v.importa} (${v.destino})`)
  if (violacoes.length || desconhecidos.size) {
    console.error(
      '\nFora da regra de fronteiras (AGENTS.md). Ajuste o import ou a tabela em scripts/fronteiras.ts.',
    )
    process.exit(1)
  }
  console.log(`Fronteiras ok em ${lista.length} arquivos.`)
}

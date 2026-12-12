// Licenças das dependências instaladas, compatíveis com a AGPL-3.0 do broto.chat.
// Lê o package.json de cada pacote em node_modules/.bun (instalação isolada do bun). Sem rede.
// Uso: bun install && bun scripts/licencas.ts   (sai com 1 em licença fora da lista)
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

// Permissivas e copyleft que a AGPL-3.0 aceita dentro do mesmo programa.
export const PERMITIDAS = new Set([
  'MIT',
  'MIT-0',
  'ISC',
  '0BSD',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'Apache-2.0',
  'BlueOak-1.0.0',
  'Unlicense',
  'CC0-1.0',
  'CC-BY-4.0',
  'Python-2.0',
  'Zlib',
  'MPL-2.0',
  'LGPL-2.1-or-later',
  'LGPL-3.0',
  'LGPL-3.0-only',
  'LGPL-3.0-or-later',
  'GPL-3.0',
  'GPL-3.0-only',
  'GPL-3.0-or-later',
  'AGPL-3.0',
  'AGPL-3.0-only',
  'AGPL-3.0-or-later',
])

// Pacote liberado à mão, com o motivo. Só com justificativa na issue que trouxe a dependência.
export const LIBERADOS: Record<string, string> = {}

// Expressão SPDX simples: "A OR B" passa se uma passa; "A AND B" só se todas passam.
export function aceita(expressao: string): boolean {
  const e = expressao.trim().replace(/^\((.*)\)$/, '$1')
  if (!e) return false
  if (/\sOR\s/i.test(e)) return e.split(/\s+OR\s+/i).some(aceita)
  if (/\sAND\s/i.test(e)) return e.split(/\s+AND\s+/i).every(aceita)
  return PERMITIDAS.has(e.replace(/\s+WITH\s+.*/i, '').replace(/\+$/, '-or-later'))
}

// package.json antigo usa { type } ou licenses: [{ type }].
export function licencaDe(pacote: { license?: unknown; licenses?: unknown }): string {
  const l = pacote.license ?? pacote.licenses
  if (typeof l === 'string') return l
  if (Array.isArray(l))
    return l
      .map((x) => (typeof x === 'string' ? x : ((x as { type?: string })?.type ?? '')))
      .filter(Boolean)
      .join(' OR ')
  if (l && typeof l === 'object' && 'type' in l) return String((l as { type: unknown }).type)
  return ''
}

export type Pacote = { nome: string; versao: string; licenca: string }

export function instalados(raiz = 'node_modules/.bun'): Pacote[] {
  const lista: Pacote[] = []
  for (const pasta of readdirSync(raiz)) {
    if (pasta.startsWith('.') || pasta === 'node_modules') continue
    // "@escopo+nome@1.2.3" ou "nome@1.2.3" (pode ter sufixo +hash depois da versão)
    const nome = pasta.startsWith('@')
      ? `@${pasta.slice(1).split('@')[0]?.replace('+', '/')}`
      : (pasta.split('@')[0] as string)
    const arquivo = join(raiz, pasta, 'node_modules', nome, 'package.json')
    if (!existsSync(arquivo)) continue
    const j = JSON.parse(readFileSync(arquivo, 'utf8'))
    lista.push({ nome: j.name ?? nome, versao: j.version ?? '', licenca: licencaDe(j) })
  }
  return lista
}

export const recusados = (lista: Pacote[]) =>
  lista.filter((p) => !(p.nome in LIBERADOS) && !aceita(p.licenca))

if (import.meta.main) {
  if (!existsSync('node_modules/.bun')) {
    console.error('Sem node_modules/.bun: rode bun install antes.')
    process.exit(1)
  }
  const lista = instalados()
  const fora = recusados(lista)
  for (const p of fora)
    console.error(`${p.nome}@${p.versao}: licença "${p.licenca || 'nenhuma'}" fora da lista`)
  if (fora.length) {
    console.error(
      '\nLicença não compatível com AGPL-3.0 (ou não declarada). Troque a dependência ou justifique na issue.',
    )
    process.exit(1)
  }
  console.log(`Licenças ok em ${lista.length} pacotes.`)
}

/**
 * Assinatura do app de Mac de dentro para fora (ADR 0039): cada peça com código (bibliotecas,
 * executáveis soltos, frameworks, os ajudantes do Electron e o ajudante do notch) é assinada
 * antes de quem a contém, e o app por último. Não usa `codesign --deep` para assinar: a Apple o
 * desaconselha e ele esconde erros. O `--deep` só entra na conferência final.
 */
import { closeSync, lstatSync, openSync, readdirSync, readSync } from 'node:fs'
import { basename, dirname, join, relative, sep } from 'node:path'
import { $ } from 'bun'

export type TipoPeca = 'pacote' | 'biblioteca' | 'executavel'
export interface Peca {
  caminho: string
  tipo: TipoPeca
}

/** Nome do binário do ajudante do notch dentro de Contents/Resources. */
export const AJUDANTE_NOTCH = 'broto-notch'

const PACOTES = ['.app', '.framework', '.appex', '.xpc', '.bundle']
// FEEDFACE, FEEDFACF (32/64 bits, nas duas ordens de bytes) e CAFEBABE (universal)
const MAGICOS = new Set([0xfeedface, 0xfeedfacf, 0xcefaedfe, 0xcffaedfe, 0xcafebabe, 0xbebafeca])

const ehPacote = (nome: string) => PACOTES.some((ext) => nome.endsWith(ext))

function ehMachO(arquivo: string): boolean {
  const fd = openSync(arquivo, 'r')
  try {
    const b = Buffer.alloc(4)
    if (readSync(fd, b, 0, 4, 0) < 4) return false
    return MAGICOS.has(b.readUInt32BE(0))
  } finally {
    closeSync(fd)
  }
}

/**
 * O executável principal de um pacote (Contents/MacOS/x de um .app, Versions/A/Nome de um
 * .framework) é assinado junto com o pacote, não à parte.
 */
function ehPrincipalDoPacote(arquivo: string): boolean {
  const pasta = dirname(arquivo)
  if (basename(pasta) === 'MacOS' && basename(dirname(pasta)) === 'Contents') return true
  const versoes = dirname(pasta)
  if (basename(versoes) !== 'Versions') return false
  return basename(dirname(versoes)) === `${basename(arquivo)}.framework`
}

/** Tudo o que tem código dentro do app, sem seguir links simbólicos (os frameworks têm vários). */
export function pecasDoApp(app: string): Peca[] {
  const pecas: Peca[] = []
  const anda = (pasta: string) => {
    for (const nome of readdirSync(pasta)) {
      const caminho = join(pasta, nome)
      const info = lstatSync(caminho)
      if (info.isSymbolicLink()) continue
      if (info.isDirectory()) {
        anda(caminho)
        if (ehPacote(nome)) pecas.push({ caminho, tipo: 'pacote' })
      } else if (info.isFile() && ehMachO(caminho) && !ehPrincipalDoPacote(caminho)) {
        pecas.push({
          caminho,
          tipo: nome.endsWith('.dylib') || nome.endsWith('.so') ? 'biblioteca' : 'executavel',
        })
      }
    }
  }
  anda(join(app, 'Contents'))
  return ordemDeAssinatura(app, pecas)
}

/**
 * De dentro para fora: o mais fundo primeiro. Uma peça nunca vem depois de quem a contém, e o
 * app fecha a lista. Empate de profundidade segue a ordem alfabética, para o resultado ser estável.
 */
export function ordemDeAssinatura(app: string, pecas: Peca[]): Peca[] {
  const fundura = (p: Peca) => relative(app, p.caminho).split(sep).length
  const ordenadas = pecas
    .filter((p) => p.caminho !== app)
    .sort((a, b) => fundura(b) - fundura(a) || a.caminho.localeCompare(b.caminho))
  return [...ordenadas, { caminho: app, tipo: 'pacote' }]
}

/**
 * Quem recebe os entitlements do app: o Electron e o Bun (servidor e máquina) precisam de JIT, e
 * a assinatura ad-hoc não tem Team ID, então a validação de biblioteca fica desligada. Bibliotecas
 * e frameworks não têm entitlements, e o ajudante do notch não pede nenhum: menos poder, menos risco.
 */
export function levaEntitlements(p: Peca): boolean {
  if (p.tipo === 'biblioteca') return false
  if (p.tipo === 'pacote' && p.caminho.endsWith('.framework')) return false
  return basename(p.caminho) !== AJUDANTE_NOTCH
}

/**
 * Os entitlements de cada assinatura: o ad-hoc desliga a validação de biblioteca (não há Team ID);
 * o Developer ID a deixa ligada (ADR 0043).
 */
export function entitlementsPara(recursos: string, identidade: string): string {
  return join(recursos, identidade === '-' ? 'entitlements.mac.plist' : 'entitlements.mac.devid.plist')
}

export interface OpcoesAssinatura {
  /** "-" é ad-hoc; um "Developer ID Application: …" quando houver conta (ADR 0020). */
  identidade: string
  entitlements: string
}

export async function assinaApp(app: string, { identidade, entitlements }: OpcoesAssinatura) {
  const adhoc = identidade === '-'
  const pecas = pecasDoApp(app)
  for (const p of pecas) {
    const extras = [
      ...(levaEntitlements(p) ? ['--entitlements', entitlements] : []),
      ...(adhoc ? [] : ['--timestamp']),
    ]
    await $`codesign --force --options runtime --sign ${identidade} ${extras} ${p.caminho}`.quiet()
  }
  console.log(`  ${pecas.length} peças assinadas, de dentro para fora`)
  await $`codesign --verify --deep --strict --verbose=2 ${app}`
  // o Gatekeeper só aceita Developer ID notarizado: com ad-hoc ele recusa sempre, e isso é esperado
  if (!adhoc) await $`spctl --assess --type execute --verbose ${app}`
}

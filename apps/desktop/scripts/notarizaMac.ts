/**
 * Notariza os apps de Mac já assinados com Developer ID (ADR 0043). Roda no job `mac` do
 * lançamento, depois do empacota.ts, só quando há os segredos da Apple. Para cada app em
 * build/pacote/broto.chat-darwin-<arch>/:
 *
 *   1. manda o zip ao `notarytool` e espera a resposta da Apple;
 *   2. recusado: mostra o relatório da Apple e falha (nada é publicado sem notarização);
 *   3. aceito: grampeia o ticket no app (`stapler`), confere (`stapler validate`, `spctl`,
 *      `codesign --verify --deep --strict`) e refaz o zip com o app grampeado.
 *
 * O ajudante do notch vai dentro do app (Contents/Resources) e é notarizado junto com ele.
 *
 *   ASC_KEY_P8=/caminho/AuthKey.p8 ASC_KEY_ID=… ASC_ISSUER_ID=… bun run scripts/notarizaMac.ts
 *
 * A chave da API fica num arquivo temporário do job: este script nunca imprime o caminho nem o
 * conteúdo dela.
 */
import { existsSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { $ } from 'bun'
import { AJUDANTE_NOTCH } from './assinaturaMac'

export interface AppDoMac {
  arch: string
  app: string
  zip: string
}

/** As arquiteturas que o lançamento publica para o Mac: todas têm que ser notarizadas. */
export const ARCHS_MAC = ['arm64', 'x64'] as const

/**
 * Os apps de Mac do build e o zip de cada um, com o mesmo nome que o empacota.ts usa. Falha se
 * faltar o app ou o zip de alguma arquitetura, ou se houver um zip de Mac sem o app dele: um zip
 * assinado e não notarizado nunca pode ir para o lançamento.
 */
export function appsDoMac(build: string, versao: string): AppDoMac[] {
  const apps = ARCHS_MAC.map((arch) => ({
    arch,
    app: join(build, 'pacote', `broto.chat-darwin-${arch}`, 'broto.chat.app'),
    zip: join(build, `broto.chat-${versao}-mac-${arch}.zip`),
  }))
  const faltam = apps.filter((a) => !existsSync(a.app) || !existsSync(a.zip)).map((a) => a.arch)
  if (faltam.length > 0)
    throw new Error(`falta o app ou o zip de Mac ${faltam.join(' e ')}: rode o empacota.ts das duas`)
  const esperados = new Set(apps.map((a) => a.zip))
  const sobrando = (existsSync(build) ? readdirSync(build) : [])
    .filter((nome) => /^broto\.chat-.*-mac-.*\.zip$/.test(nome))
    .map((nome) => join(build, nome))
    .filter((zip) => !esperados.has(zip))
  if (sobrando.length > 0) throw new Error(`zip de Mac sem app para notarizar: ${sobrando.join(', ')}`)
  return apps
}

/** Lê a resposta do `notarytool submit --output-format json`. */
export function resultadoDaNotarizacao(json: string): { id: string; aceito: boolean; status: string } {
  let r: { id?: unknown; status?: unknown }
  try {
    r = JSON.parse(json)
  } catch {
    throw new Error('o notarytool não respondeu em JSON')
  }
  const id = typeof r.id === 'string' ? r.id : ''
  const status = typeof r.status === 'string' ? r.status : 'desconhecido'
  return { id, aceito: status === 'Accepted', status }
}

async function notariza({ arch, app, zip }: AppDoMac, chave: string[]) {
  console.log(`\n· ${arch}: enviando para a notarização da Apple`)
  if (!existsSync(join(app, 'Contents', 'Resources', AJUDANTE_NOTCH)))
    throw new Error(`o app ${arch} saiu sem o ajudante do notch`)

  const saida = await $`xcrun notarytool submit ${zip} ${chave} --wait --timeout 1h --output-format json`
    .nothrow()
    .quiet()
  const r = resultadoDaNotarizacao(saida.stdout.toString())
  console.log(`  ${arch}: ${r.status}${r.id ? ` (${r.id})` : ''}`)
  if (!r.aceito) {
    // o relatório lista cada arquivo recusado e o motivo; não tem segredo
    if (r.id) await $`xcrun notarytool log ${r.id} ${chave}`.nothrow()
    throw new Error(`a Apple não notarizou o app ${arch} (${r.status})`)
  }

  await $`xcrun stapler staple ${app}`
  await $`xcrun stapler validate ${app}`
  await $`codesign --verify --deep --strict --verbose=2 ${app}`
  await $`spctl --assess --type execute --verbose=2 ${app}`
  // o zip enviado não tem o ticket grampeado: refaz com o app de agora
  rmSync(zip, { force: true })
  await $`ditto -c -k --keepParent ${app} ${zip}`
  console.log(`  ${arch}: notarizado, grampeado e zip refeito`)
}

if (import.meta.main) {
  const { ASC_KEY_P8, ASC_KEY_ID, ASC_ISSUER_ID } = process.env
  if (!ASC_KEY_P8 || !ASC_KEY_ID || !ASC_ISSUER_ID || !existsSync(ASC_KEY_P8))
    throw new Error('faltam ASC_KEY_P8, ASC_KEY_ID ou ASC_ISSUER_ID para a notarização')
  const chave = ['--key', ASC_KEY_P8, '--key-id', ASC_KEY_ID, '--issuer', ASC_ISSUER_ID]
  const raiz = join(import.meta.dir, '..')
  const versao = (await Bun.file(join(raiz, 'package.json')).json()).version as string
  const apps = appsDoMac(join(raiz, 'build'), versao)
  for (const a of apps) await notariza(a, chave)
}

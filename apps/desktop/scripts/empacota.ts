/**
 * Empacota o broto.chat para Mac, Windows ou Linux, de qualquer sistema: compila a interface, o
 * servidor e a máquina (o que deixa os agentes usarem o computador) em executáveis para o alvo
 * (sem precisar de Bun no computador da pessoa), monta o app com o Electron e fecha um .zip.
 *
 *   bun run --filter @broto/desktop build                     Mac, Apple Silicon
 *   PLATAFORMA=windows ARCH=x64 bun run scripts/empacota.ts   Windows
 *   PLATAFORMA=linux ARCH=x64 bun run scripts/empacota.ts     Linux
 *   bun run scripts/empacota.ts --servidor                    só o servidor para Linux (VPS)
 *   bun run scripts/empacota.ts --so-js                       só o main e os preloads (desenvolvimento)
 *
 * Variáveis opcionais:
 *   ELECTRON_ZIP_DIR  pasta com electron-v<versão>-<so>-<arch>.zip já baixado (sem internet)
 *   RCODESIGN         caminho do rcodesign, para assinar ad-hoc o app de Mac fora do Mac
 *   MAC_IDENTIDADE    identidade do codesign no Mac (padrão "-", ad-hoc; ADR 0020 e 0039)
 */
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { packager } from '@electron/packager'
import { $ } from 'bun'
import { AJUDANTE_NOTCH, assinaApp, entitlementsPara } from './assinaturaMac'
import { montaNotchWeb, PASTA_NOTCH_WEB } from './notchWeb'

const aqui = resolve(import.meta.dir, '..')
const raiz = resolve(aqui, '..', '..')
const build = join(aqui, 'build')
const pkg = JSON.parse(readFileSync(join(aqui, 'package.json'), 'utf8')) as {
  version: string
  productName: string
  devDependencies: Record<string, string>
}
const passo = (t: string) => console.log(`\n▸ ${t}`)

type Plataforma = 'mac' | 'windows' | 'linux'
const plataforma = (process.env.PLATAFORMA ?? 'mac') as Plataforma
const arch = (process.env.ARCH ??
  (plataforma === 'mac' && !process.argv.includes('--servidor') ? 'arm64' : 'x64')) as 'arm64' | 'x64'
const SO = { mac: 'darwin', windows: 'win32', linux: 'linux' } as const
const BUN = { mac: 'darwin', windows: 'windows', linux: 'linux' } as const
const alvoBun = `bun-${BUN[plataforma]}-${arch}`
const exe = plataforma === 'windows' ? '.exe' : ''

/** O main e os preloads do Electron, e o Broto das boas-vindas. */
async function js(destino: string) {
  mkdirSync(destino, { recursive: true })
  for (const f of ['main', 'preload', 'preloadInicio'])
    await $`bun build src/${f}.ts --target node --format cjs --external electron --outfile ${join(destino, `${f}.cjs`)}`.cwd(
      aqui,
    )
  // o Broto e, ao lado dele, o módulo 3D e as malhas dos chapéus
  for (const f of ['broto-pet.js', 'chapeu3d.js', 'chapeus'])
    cpSync(join(raiz, 'apps', 'web', 'public', f), join(aqui, 'recursos', 'inicio', f), { recursive: true })
  // as cores das páginas de início vêm dos tokens, as mesmas do app (nada de cor própria)
  cpSync(
    join(raiz, 'packages', 'tokens', 'src', 'tokens.css'),
    join(aqui, 'recursos', 'inicio', 'tokens.css'),
  )
}

const compila = (entrada: string, saida: string, alvo = alvoBun) =>
  $`bun build --compile --minify --target=${alvo} ${entrada} --outfile ${saida}`

if (process.argv.includes('--so-js')) {
  await js(join(aqui, 'dist'))
  process.exit(0)
}

if (process.argv.includes('--servidor')) {
  // o servidor sozinho para uma VPS Linux: o executável e a interface, num .tar.gz
  const alvo = `bun-linux-${arch}`
  const pasta = join(build, `servidor-linux-${arch}`)
  rmSync(pasta, { recursive: true, force: true })
  mkdirSync(pasta, { recursive: true })
  passo('interface')
  await $`bun run --filter @broto/web build`.cwd(raiz)
  cpSync(join(raiz, 'apps', 'web', 'dist'), join(pasta, 'web'), { recursive: true })
  passo(`servidor (${alvo})`)
  await compila(join(raiz, 'apps', 'server', 'src', 'main.ts'), join(pasta, 'broto-servidor'), alvo)
  await compila(join(raiz, 'apps', 'maquina', 'src', 'main.ts'), join(pasta, 'broto-maquina'), alvo)
  const tar = join(build, `broto-servidor-linux-${arch}.tar.gz`)
  await $`tar -czf ${tar} -C ${pasta} .`
  console.log(`\npronto: ${tar}`)
  process.exit(0)
}

rmSync(join(build, 'app'), { recursive: true, force: true })
// só a pasta deste sistema e arquitetura: o lançamento empacota arm64 e x64 em seguida, e o
// notarizaMac.ts precisa dos dois apps depois (ADR 0043)
rmSync(join(build, 'pacote', `${pkg.productName}-${SO[plataforma]}-${arch}`), {
  recursive: true,
  force: true,
})
mkdirSync(join(build, 'app', 'dist'), { recursive: true })

passo('interface')
await $`bun run --filter @broto/web build`.cwd(raiz)
rmSync(join(build, 'web'), { recursive: true, force: true })
cpSync(join(raiz, 'apps', 'web', 'dist'), join(build, 'web'), { recursive: true })

passo(`servidor e máquina (${alvoBun})`)
rmSync(join(build, 'servidor'), { recursive: true, force: true })
mkdirSync(join(build, 'servidor'), { recursive: true })
await compila(join(raiz, 'apps', 'server', 'src', 'main.ts'), join(build, 'servidor', `broto-servidor${exe}`))
await compila(join(raiz, 'apps', 'maquina', 'src', 'main.ts'), join(build, 'servidor', `broto-maquina${exe}`))

// só dá para subir o binário quando ele roda nesta máquina (mesmo sistema e arquitetura)
const sistemaDoAlvo = { mac: 'darwin', windows: 'win32', linux: 'linux' }[plataforma]
if (sistemaDoAlvo === process.platform && arch === process.arch) {
  passo('smoke test do servidor compilado')
  await $`bun ${join(raiz, 'scripts', 'smoke-release.ts')} ${join(build, 'servidor', `broto-servidor${exe}`)} ${join(build, 'web')}`
} else {
  console.log(
    `\n(smoke test pulado: o alvo ${plataforma}/${arch} não roda aqui; rode 'bun run smoke:release' na máquina certa)`,
  )
}

passo('app (main, preloads e boas-vindas)')
await js(join(build, 'app', 'dist'))
writeFileSync(
  join(build, 'app', 'package.json'),
  JSON.stringify({
    name: 'broto-chat',
    productName: pkg.productName,
    version: pkg.version,
    main: 'dist/main.cjs',
  }),
)

/**
 * O ajudante do notch (ADR 0039): Swift só compila no Mac. Um binário universal (arm64 e x86_64)
 * serve aos dois zips do Mac. Fora do Mac o app sai sem ele, e funciona igual, só sem o notch.
 */
async function ajudanteNotch(): Promise<string | undefined> {
  if (plataforma !== 'mac') return undefined
  if (process.platform !== 'darwin') {
    console.log('\n(ajudante do notch pulado: o Swift só compila no Mac; o app sai sem o notch)')
    return undefined
  }
  passo('ajudante do notch (universal)')
  const pasta = join(aqui, 'notch')
  const arquiteturas = ['--arch', 'arm64', '--arch', 'x86_64']
  await $`swift build -c release ${arquiteturas}`.cwd(pasta)
  const bin = (await $`swift build -c release ${arquiteturas} --show-bin-path`.cwd(pasta).text()).trim()
  const binario = join(bin, AJUDANTE_NOTCH)
  const archs = (await $`lipo -archs ${binario}`.text()).trim().split(/\s+/)
  for (const a of ['arm64', 'x86_64'])
    if (!archs.includes(a)) throw new Error(`ajudante do notch sem ${a} (lipo -archs: ${archs.join(' ')})`)
  console.log(`  ${binario} (${archs.join(' ')})`)
  return binario
}
const notch = await ajudanteNotch()
// a página do notch (broto-pet.js e tokens) vai ao lado do binário, em Contents/Resources
const notchWeb = notch ? montaNotchWeb(raiz, join(build, PASTA_NOTCH_WEB)) : undefined

passo(`empacotando para ${plataforma} ${arch}`)
const versaoElectron = pkg.devDependencies.electron as string
const recursos = join(aqui, 'recursos')
// o ícone do Windows pede o rcedit (wine fora do Windows): só lá ele entra no .exe
const icone =
  plataforma === 'mac'
    ? join(recursos, 'broto.icns')
    : plataforma === 'windows' && process.platform === 'win32' && existsSync(join(recursos, 'broto.ico'))
      ? join(recursos, 'broto.ico')
      : undefined
const [saida] = await packager({
  dir: join(build, 'app'),
  out: join(build, 'pacote'),
  name: pkg.productName,
  platform: SO[plataforma],
  arch,
  electronVersion: versaoElectron,
  ...(process.env.ELECTRON_ZIP_DIR ? { electronZipDir: process.env.ELECTRON_ZIP_DIR } : {}),
  appVersion: pkg.version,
  buildVersion: pkg.version,
  appBundleId: 'chat.broto.app',
  appCategoryType: 'public.app-category.productivity',
  appCopyright: 'broto.chat · AGPL-3.0',
  ...(icone ? { icon: icone } : {}),
  asar: true,
  overwrite: true,
  extraResource: [
    join(build, 'servidor'),
    join(build, 'web'),
    join(recursos, 'inicio'),
    join(recursos, 'icone.png'),
    join(recursos, 'trayTemplate.png'),
    join(recursos, 'trayTemplate@2x.png'),
    ...(notch ? [notch] : []),
    ...(notchWeb ? [notchWeb] : []),
  ],
  extendInfo: {
    NSMicrophoneUsageDescription: 'Para ditar mensagens aos agentes.',
    NSAppleEventsUsageDescription: 'Para os agentes usarem os apps deste Mac quando você deixar.',
    LSMinimumSystemVersion: '12.0',
    NSHumanReadableCopyright: 'broto.chat · AGPL-3.0',
  },
  win32metadata: { CompanyName: 'broto.chat', ProductName: 'broto.chat', FileDescription: 'broto.chat' },
})
if (!saida) throw new Error('o empacotador não gerou nada')

const zip = join(build, `broto.chat-${pkg.version}-${plataforma}-${arch}.zip`)
rmSync(zip, { force: true })
if (plataforma === 'mac') {
  const appPath = join(saida, `${pkg.productName}.app`)
  // sem assinatura, o macOS em Apple Silicon recusa abrir; ad-hoc basta para rodar, mas o
  // Gatekeeper pede confirmação. Com Developer ID, o scripts/notarizaMac.ts notariza depois (ADR 0043)
  const identidade = process.env.MAC_IDENTIDADE || '-'
  passo(identidade === '-' ? 'assinatura ad-hoc, de dentro para fora' : 'assinatura, de dentro para fora')
  const rcodesign = process.env.RCODESIGN
  if (process.platform === 'darwin')
    await assinaApp(appPath, { identidade, entitlements: entitlementsPara(recursos, identidade) })
  else if (rcodesign && existsSync(rcodesign)) await $`${rcodesign} sign ${appPath}`
  else console.log('  sem assinador: no Mac, rode  codesign --force --deep --sign - "broto.chat.app"')
  passo('zip')
  // -y guarda os links simbólicos dos frameworks do Electron (sem eles o app não abre)
  if (process.platform === 'darwin') await $`ditto -c -k --keepParent ${appPath} ${zip}`
  else await $`zip -qry ${zip} ${pkg.productName}.app`.cwd(saida)
} else {
  passo('zip')
  // a pasta inteira (broto.chat-win32-x64, broto.chat-linux-x64): é o que a atualização troca
  const pasta = saida.split(/[\\/]/).pop() as string
  await $`zip -qry ${zip} ${pasta}`.cwd(join(saida, '..'))
}
console.log(`\npronto: ${zip}`)

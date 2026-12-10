/**
 * Empacota o broto.chat para Mac (Apple Silicon), de qualquer sistema: compila a interface,
 * compila o servidor num executável para darwin-arm64 (sem precisar de Bun no Mac), monta o
 * .app com o Electron, assina ad-hoc e fecha um .zip.
 *
 *   bun run --filter @broto/desktop build
 *
 * Variáveis opcionais:
 *   ELECTRON_ZIP_DIR  pasta com electron-v<versão>-darwin-arm64.zip já baixado (sem internet)
 *   RCODESIGN         caminho do rcodesign, para assinar ad-hoc fora do Mac
 *   ARCH              arm64 (padrão) ou x64, para Macs com Intel
 */
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { packager } from '@electron/packager'
import { $ } from 'bun'

const aqui = resolve(import.meta.dir, '..')
const raiz = resolve(aqui, '..', '..')
const build = join(aqui, 'build')
const pkg = JSON.parse(readFileSync(join(aqui, 'package.json'), 'utf8')) as {
  version: string
  productName: string
  devDependencies: Record<string, string>
}
const arch = (process.env.ARCH ?? 'arm64') as 'arm64' | 'x64'
const alvoBun = arch === 'arm64' ? 'bun-darwin-arm64' : 'bun-darwin-x64'
const passo = (t: string) => console.log(`\n▸ ${t}`)

rmSync(build, { recursive: true, force: true })
mkdirSync(join(build, 'app', 'dist'), { recursive: true })

passo('interface')
await $`bun run --filter @broto/web build`.cwd(raiz)
cpSync(join(raiz, 'apps', 'web', 'dist'), join(build, 'web'), { recursive: true })

passo(`servidor (${alvoBun})`)
mkdirSync(join(build, 'servidor'), { recursive: true })
await $`bun build --compile --minify --target=${alvoBun} ${join(raiz, 'apps', 'server', 'src', 'main.ts')} --outfile ${join(build, 'servidor', 'broto-servidor')}`

passo('app (main e preload)')
await $`bun build src/main.ts --target node --format cjs --external electron --outfile ${join(build, 'app', 'dist', 'main.cjs')}`.cwd(
  aqui,
)
await $`bun build src/preload.ts --target node --format cjs --external electron --outfile ${join(build, 'app', 'dist', 'preload.cjs')}`.cwd(
  aqui,
)
writeFileSync(
  join(build, 'app', 'package.json'),
  JSON.stringify({
    name: 'broto-chat',
    productName: pkg.productName,
    version: pkg.version,
    main: 'dist/main.cjs',
  }),
)

passo('empacotando o .app')
const versaoElectron = pkg.devDependencies.electron as string
const [saida] = await packager({
  dir: join(build, 'app'),
  out: join(build, 'pacote'),
  name: pkg.productName,
  platform: 'darwin',
  arch,
  electronVersion: versaoElectron,
  ...(process.env.ELECTRON_ZIP_DIR ? { electronZipDir: process.env.ELECTRON_ZIP_DIR } : {}),
  appVersion: pkg.version,
  buildVersion: pkg.version,
  appBundleId: 'chat.broto.app',
  appCategoryType: 'public.app-category.productivity',
  appCopyright: 'broto.chat · AGPL-3.0',
  icon: join(aqui, 'recursos', 'broto.icns'),
  asar: true,
  overwrite: true,
  extraResource: [
    join(build, 'servidor'),
    join(build, 'web'),
    join(aqui, 'recursos', 'trayTemplate.png'),
    join(aqui, 'recursos', 'trayTemplate@2x.png'),
  ],
  extendInfo: {
    NSMicrophoneUsageDescription: 'Para ditar mensagens aos agentes.',
    LSMinimumSystemVersion: '12.0',
    NSHumanReadableCopyright: 'broto.chat · AGPL-3.0',
  },
})
if (!saida) throw new Error('o empacotador não gerou nada')
const appPath = join(saida, `${pkg.productName}.app`)

passo('assinatura ad-hoc')
// sem assinatura, o macOS em Apple Silicon recusa abrir; ad-hoc basta para rodar neste Mac
// (não é notarização: na primeira vez o Gatekeeper pede confirmação)
const rcodesign = process.env.RCODESIGN
if (process.platform === 'darwin') {
  await $`codesign --force --deep --sign - ${appPath}`
} else if (rcodesign && existsSync(rcodesign)) {
  await $`${rcodesign} sign ${appPath}`
} else {
  console.log('  sem assinador: no Mac, rode  codesign --force --deep --sign - "broto.chat.app"')
}

passo('zip')
const zip = join(build, `broto.chat-${pkg.version}-mac-${arch}.zip`)
// -y guarda os links simbólicos dos frameworks do Electron (sem eles o app não abre)
if (process.platform === 'darwin') await $`ditto -c -k --keepParent ${appPath} ${zip}`
else await $`zip -qry ${zip} ${pkg.productName}.app`.cwd(saida)
console.log(`\npronto: ${zip}`)

/**
 * A pasta `notch-web` do ajudante do notch (ADR 0039, passo 3): a página do notch, os tokens e o
 * broto-pet.js (com o chapéu 3D), tudo local, para o WKWebView abrir sem rede. O empacotador a põe
 * em Contents/Resources, ao lado do binário. Para testar à mão:
 * `bun apps/desktop/scripts/notchWeb.ts <pasta>` e `broto-notch --web <pasta>`.
 */
import { cpSync, mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'

export const PASTA_NOTCH_WEB = 'notch-web'

export function montaNotchWeb(raiz: string, destino: string): string {
  rmSync(destino, { recursive: true, force: true })
  mkdirSync(destino, { recursive: true })
  const web = join(raiz, 'apps', 'desktop', 'notch', 'web')
  for (const f of ['notch.html', 'notch.css', 'notch.js']) cpSync(join(web, f), join(destino, f))
  // as cores vêm de packages/tokens, não de uma cópia nossa
  cpSync(join(raiz, 'packages', 'tokens', 'src', 'tokens.css'), join(destino, 'tokens.css'))
  const publico = join(raiz, 'apps', 'web', 'public')
  for (const f of ['broto-pet.js', 'chapeu3d.js', 'chapeus'])
    cpSync(join(publico, f), join(destino, f), { recursive: true })
  return destino
}

if (import.meta.main) {
  const destino = process.argv[2]
  if (!destino) throw new Error('uso: bun apps/desktop/scripts/notchWeb.ts <pasta>')
  console.log(montaNotchWeb(join(import.meta.dir, '..', '..', '..'), destino))
}

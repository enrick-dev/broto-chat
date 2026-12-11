// Gera o SBOM (CycloneDX 1.5, JSON) do broto.chat a partir do bun.lock, sem rede.
// Uso: bun scripts/sbom.ts [saida.cdx.json]  (padrão: broto-chat.cdx.json)
// O lançamento anexa o arquivo à release e o inclui no SHA256SUMS (#246).

type Entrada = [string, ...unknown[]]
export type Lock = { packages: Record<string, Entrada> }

type Componente = {
  type: 'library'
  'bom-ref': string
  name: string
  version: string
  purl: string
  hashes?: { alg: 'SHA-512'; content: string }[]
}

// "@babel/core@7.29.0" → ["@babel/core", "7.29.0"]
export function separar(id: string): [string, string] {
  const i = id.lastIndexOf('@')
  if (i <= 0) return [id, '']
  return [id.slice(0, i), id.slice(i + 1)]
}

export function purl(nome: string, versao: string): string {
  return `pkg:npm/${nome.replaceAll('@', '%40')}@${encodeURIComponent(versao)}`
}

export function componentes(lock: Lock): Componente[] {
  const vistos = new Map<string, Componente>()
  for (const entrada of Object.values(lock.packages)) {
    const [nome, versao] = separar(String(entrada[0]))
    // Pacotes do próprio repositório (workspace:, link:, file:) não são de terceiros.
    if (!versao || /^(workspace|link|file|git|github):/.test(versao)) continue
    const ref = purl(nome, versao)
    if (vistos.has(ref)) continue
    const c: Componente = { type: 'library', 'bom-ref': ref, name: nome, version: versao, purl: ref }
    const integ = entrada.find((x) => typeof x === 'string' && x.startsWith('sha512-'))
    if (typeof integ === 'string') {
      c.hashes = [{ alg: 'SHA-512', content: Buffer.from(integ.slice(7), 'base64').toString('hex') }]
    }
    vistos.set(ref, c)
  }
  return [...vistos.values()].sort((a, b) => a['bom-ref'].localeCompare(b['bom-ref']))
}

export function gerarSbom(lock: Lock, versao: string, agora: Date) {
  return {
    bomFormat: 'CycloneDX',
    specVersion: '1.5',
    version: 1,
    metadata: {
      timestamp: agora.toISOString(),
      tools: { components: [{ type: 'application', name: 'broto-chat/scripts/sbom.ts' }] },
      component: {
        type: 'application',
        'bom-ref': 'broto-chat',
        name: 'broto-chat',
        version: versao,
        licenses: [{ license: { id: 'AGPL-3.0-only' } }],
      },
    },
    components: componentes(lock),
  }
}

if (import.meta.main) {
  const saida = process.argv[2] ?? 'broto-chat.cdx.json'
  const raiz = `${import.meta.dir}/..`
  // O Bun lê o bun.lock (JSONC) direto no import.
  const lock = (await import(`${raiz}/bun.lock`)).default as Lock
  const { version } = await Bun.file(`${raiz}/package.json`).json()
  const sbom = gerarSbom(lock, version, new Date())
  await Bun.write(saida, `${JSON.stringify(sbom, null, 2)}\n`)
  console.log(`SBOM com ${sbom.components.length} componentes em ${saida}`)
}

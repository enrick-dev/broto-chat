/**
 * Alcançar o broto.chat deste computador de fora (celular, outro computador, o time): pelo
 * Tailscale, uma rede privada entre os aparelhos da pessoa e do time, ou por um endereço que a
 * pessoa já tem (um túnel que leva até aqui). Sem nenhum dos dois, só este computador abre.
 */
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { ehBroto, pathDoTerminal } from './servidorLocal'

const CANDIDATOS =
  process.platform === 'darwin'
    ? ['tailscale', '/Applications/Tailscale.app/Contents/MacOS/Tailscale', '/usr/local/bin/tailscale']
    : process.platform === 'win32'
      ? ['tailscale', 'C:\\Program Files\\Tailscale\\tailscale.exe']
      : ['tailscale']

export const DOWNLOAD_TAILSCALE = 'https://tailscale.com/download'

function roda(bin: string, args: string[]): Promise<string> {
  return pathDoTerminal().then(
    (PATH) =>
      new Promise((ok, falha) =>
        execFile(bin, args, { env: { ...process.env, PATH }, timeout: 20_000 }, (e, saida, erro) =>
          e
            ? falha(
                new Error(
                  String(erro || e.message)
                    .trim()
                    .slice(0, 300),
                ),
              )
            : ok(String(saida)),
        ),
      ),
  )
}

let binario: string | null | undefined
async function acha(): Promise<string | null> {
  for (const c of CANDIDATOS) {
    if (c.includes('/') || c.includes('\\')) {
      if (existsSync(c)) return c
      continue
    }
    try {
      await roda(c, ['version'])
      return c
    } catch {}
  }
  return null
}
async function tailscale(): Promise<string | null> {
  if (binario === undefined) binario = await acha()
  return binario
}

interface StatusTs {
  BackendState?: string
  Self?: { DNSName?: string }
  Peer?: Record<string, { DNSName?: string; Online?: boolean; HostName?: string; OS?: string }>
}

async function status(): Promise<StatusTs | null> {
  const bin = await tailscale()
  if (!bin) return null
  try {
    return JSON.parse(await roda(bin, ['status', '--json'])) as StatusTs
  } catch {
    return null
  }
}

const semPonto = (d?: string) => (d ?? '').replace(/\.$/, '')

export interface EstadoTailscale {
  instalado: boolean
  ligado: boolean
  /** o nome deste computador na rede (mac.tailnet.ts.net) */
  nome: string | null
}

export async function estadoTailscale(): Promise<EstadoTailscale> {
  const bin = await tailscale()
  if (!bin) return { instalado: false, ligado: false, nome: null }
  const s = await status()
  return { instalado: true, ligado: s?.BackendState === 'Running', nome: semPonto(s?.Self?.DNSName) || null }
}

/**
 * Publica o servidor local na rede do Tailscale, com HTTPS (o próprio Tailscale cuida do
 * certificado). Só quem está na mesma rede alcança.
 */
export async function ligaTailscale(porta: number, internet = false): Promise<string> {
  const bin = await tailscale()
  if (!bin) throw new Error('o Tailscale não está instalado')
  const s = await status()
  if (s?.BackendState !== 'Running') throw new Error('abra o Tailscale e entre na sua conta antes')
  try {
    // funnel: o mesmo endereço, aberto para a internet (o Claude na nuvem, um webhook)
    await roda(bin, [internet ? 'funnel' : 'serve', '--bg', '--https=443', `http://127.0.0.1:${porta}`])
  } catch (e) {
    const m = (e as Error).message
    if (/funnel/i.test(m) && /not enabled|not allowed|policy|attribute/i.test(m))
      throw new Error('ligue o Funnel no painel do Tailscale (Access controls › Funnel) e tente de novo')
    if (/https/i.test(m) && /enable|disabled|not enabled/i.test(m))
      throw new Error('ligue o HTTPS no painel do Tailscale (DNS › HTTPS Certificates) e tente de novo')
    throw new Error(`o Tailscale recusou: ${m}`)
  }
  return `https://${semPonto(s.Self?.DNSName)}`
}

export async function desligaTailscale() {
  const bin = await tailscale()
  if (!bin) return
  await roda(bin, ['funnel', '--https=443', 'off']).catch(() => {})
  await roda(bin, ['serve', '--https=443', 'off']).catch(() => {})
}

/** Servidores do broto.chat na rede do Tailscale (outros computadores, uma VPS do time). */
export async function servidoresNaRede(): Promise<{ nome: string; endereco: string }[]> {
  const s = await status()
  if (!s?.Peer || s.BackendState !== 'Running') return []
  const pares = Object.values(s.Peer)
    .filter((p) => p.Online && p.DNSName)
    .slice(0, 30)
  const achados = await Promise.all(
    pares.map(async (p) => {
      const endereco = `https://${semPonto(p.DNSName)}`
      return (await ehBroto(endereco, 2000)) ? { nome: p.HostName ?? semPonto(p.DNSName), endereco } : null
    }),
  )
  return achados.filter((x): x is { nome: string; endereco: string } => Boolean(x))
}

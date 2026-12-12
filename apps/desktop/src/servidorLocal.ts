/**
 * O servidor do broto.chat rodando neste computador (modo "usar aqui"): compilado, sem precisar
 * de Bun instalado. Escuta só em 127.0.0.1; quem vem de fora passa pelo Tailscale ou por um
 * túnel da pessoa. Cai, liga de novo (até 5 vezes seguidas).
 */
import { type ChildProcess, execFile, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { homedir } from 'node:os'
import { delimiter, join } from 'node:path'
import type { SaudeServidor } from '@broto/tipos/versoes'
import { app, safeStorage } from 'electron'
import { config } from './config'
import { confiaNoProxy, entradaLocalLigada } from './proxy'

export const PORTA_PREFERIDA = 47821

const empacotado = app.isPackaged
const pastaDoApp = app.getAppPath()
export const recursos = empacotado ? process.resourcesPath : join(pastaDoApp, 'recursos')
export const raizRepo = join(pastaDoApp, '..', '..')
export const dados = join(app.getPath('userData'), 'dados')
export const registros = app.getPath('logs')
const exe = process.platform === 'win32' ? '.exe' : ''

/** Um programa que vai junto com o app (o servidor, a máquina) ou, em desenvolvimento, o código. */
export function programa(nome: 'broto-servidor' | 'broto-maquina', codigo: string): [string, string[]] {
  return empacotado
    ? [join(recursos, 'servidor', `${nome}${exe}`), []]
    : ['bun', [join(raizRepo, 'apps', codigo, 'src', 'main.ts')]]
}

let servidor: ChildProcess | null = null
let porta = 0
let saindo = false
let quedas = 0
/** o token que só o app conhece, para as rotas de sistema (cópias, se há trabalho) */
export const tokenDoApp = randomBytes(32).toString('base64url')

export const endereco = () => (porta ? `http://localhost:${porta}` : '')
export const rodando = () => Boolean(servidor)

/** Endereço com que o servidor se apresenta (links de convite, retorno de login). */
export function enderecoPublico(): string {
  const a = config().alcance
  if (a.tipo === 'endereco') return a.endereco.replace(/\/$/, '')
  if ((a.tipo === 'tailscale' || a.tipo === 'funnel') && enderecoTailscale) return enderecoTailscale
  return endereco()
}
let enderecoTailscale = ''
export const defineEnderecoTailscale = (e: string) => {
  enderecoTailscale = e
}

function portaLivre(preferida: number): Promise<number> {
  const tenta = (p: number) =>
    new Promise<number>((ok, falha) => {
      const s = createServer()
      s.once('error', falha)
      s.listen(p, '127.0.0.1', () => {
        const q = (s.address() as { port: number }).port
        s.close(() => ok(q))
      })
    })
  return tenta(preferida).catch(() => tenta(0))
}

/**
 * Apps abertos pelo Finder (ou pelo menu do Windows) recebem um PATH mínimo. Os agentes precisam
 * do PATH do terminal da pessoa para achar o Claude Code, o git e o Ollama.
 */
let pathCache = ''
export function pathDoTerminal(): Promise<string> {
  if (pathCache) return Promise.resolve(pathCache)
  if (process.platform === 'win32') {
    pathCache = process.env.PATH ?? ''
    return Promise.resolve(pathCache)
  }
  const extras = [
    '/opt/homebrew/bin',
    '/opt/homebrew/sbin',
    '/usr/local/bin',
    join(homedir(), '.bun', 'bin'),
    join(homedir(), '.local', 'bin'),
    join(homedir(), '.npm-global', 'bin'),
  ]
  const junta = (...listas: string[]) =>
    [...new Set(listas.flatMap((l) => l.split(delimiter)).filter(Boolean))].join(delimiter)
  return new Promise((ok) => {
    const sh = process.env.SHELL || '/bin/zsh'
    execFile(sh, ['-ilc', 'printf "%s" "$PATH"'], { timeout: 4000 }, (erro, saida) => {
      pathCache = junta(
        erro ? '' : (String(saida).trim().split('\n').pop() ?? ''),
        process.env.PATH ?? '',
        extras.join(delimiter),
      )
      ok(pathCache)
    })
  })
}

/** O segredo que cifra chaves e senhas do banco fica no cofre do sistema, não num arquivo solto. */
function segredoMestre(): string | undefined {
  if (existsSync(join(dados, 'segredo'))) return undefined
  const guardado = join(app.getPath('userData'), 'segredo.keychain')
  if (!safeStorage.isEncryptionAvailable()) return undefined
  if (existsSync(guardado)) return safeStorage.decryptString(readFileSync(guardado))
  const novo = randomBytes(32).toString('base64url')
  writeFileSync(guardado, safeStorage.encryptString(novo), { mode: 0o600 })
  return novo
}

export async function ligaServidor(aoCair: (erro: string) => void): Promise<string> {
  saindo = false
  mkdirSync(dados, { recursive: true })
  mkdirSync(registros, { recursive: true })
  porta = await portaLivre(porta || PORTA_PREFERIDA)
  const segredo = segredoMestre()
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PATH: await pathDoTerminal(),
    NODE_ENV: 'production',
    PORT: String(porta),
    HOST: config().alcance.tipo === 'endereco' ? '0.0.0.0' : '127.0.0.1',
    PUBLIC_URL: enderecoPublico(),
    ...(confiaNoProxy(config().alcance.tipo) ? { TRUST_PROXY: 'true' } : {}),
    ENTRAR_NESTE_COMPUTADOR: entradaLocalLigada(config().alcance.tipo) ? 'ligado' : 'desligado',
    ENDERECO_INTERNO: endereco(),
    DATA_DIR: dados,
    APP_TOKEN: tokenDoApp,
    ...(empacotado ? { MAQUINA_BIN: join(recursos, 'servidor', `broto-maquina${exe}`) } : {}),
    WEB_DIR: empacotado ? join(recursos, 'web') : join(raizRepo, 'apps', 'web', 'dist'),
    ...(segredo ? { BROTO_SECRET: segredo } : {}),
  }
  const [cmd, args] = programa('broto-servidor', 'server')
  const log = createWriteStream(join(registros, 'servidor.log'), { flags: 'a' })
  log.write(`\n--- ${new Date().toISOString()} ligando em ${endereco()}\n`)
  const s = spawn(cmd, args, { env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
  servidor = s
  s.stdout?.pipe(log, { end: false })
  s.stderr?.pipe(log, { end: false })
  s.on('exit', (codigo, sinal) => {
    log.write(`--- servidor saiu (código ${codigo}, sinal ${sinal})\n`)
    if (servidor === s) servidor = null
    if (saindo) return
    quedas++
    if (quedas > 5) {
      aoCair(
        `O servidor caiu ${quedas} vezes seguidas. O registro está em ${join(registros, 'servidor.log')}.`,
      )
      return
    }
    setTimeout(() => ligaServidor(aoCair).catch((e) => aoCair((e as Error).message)), 1000 * quedas)
  })
  await esperaPronto(endereco())
  quedas = 0
  return endereco()
}

export async function esperaPronto(base: string, limiteMs = 30_000) {
  const fim = Date.now() + limiteMs
  while (Date.now() < fim) {
    try {
      const r = await fetch(`${base}/api/health`)
      if (r.ok) return
    } catch {}
    if (!servidor) throw new Error('o servidor não ligou')
    await new Promise((r) => setTimeout(r, 200))
  }
  throw new Error('o servidor demorou demais para ligar')
}

export function paraServidor(): Promise<void> {
  saindo = true
  const s = servidor
  if (!s) return Promise.resolve()
  return new Promise((ok) => {
    const prazo = setTimeout(() => {
      s.kill('SIGKILL')
      ok()
    }, 5000)
    s.once('exit', () => {
      clearTimeout(prazo)
      ok()
    })
    s.kill('SIGTERM')
  })
}

/** Rotas que só o app abre (cópia do banco, se há agente trabalhando). */
export async function sistema<T>(caminho: string, corpo?: unknown): Promise<T> {
  const r = await fetch(`${endereco()}/api/sistema/${caminho}`, {
    method: corpo ? 'POST' : 'GET',
    headers: { 'x-broto-app': tokenDoApp, ...(corpo ? { 'content-type': 'application/json' } : {}) },
    ...(corpo ? { body: JSON.stringify(corpo) } : {}),
  })
  if (!r.ok) throw new Error(`o servidor recusou (${r.status})`)
  return (await r.json()) as T
}

/** Algum servidor do broto.chat responde neste endereço? Devolve a versão. */
export async function ehBroto(base: string, ms = 2500): Promise<string | null> {
  try {
    const r = await fetch(`${base.replace(/\/$/, '')}/api/health`, { signal: AbortSignal.timeout(ms) })
    if (!r.ok) return null
    const j = (await r.json()) as { ok?: boolean; versao?: string }
    return j.ok ? (j.versao ?? 'dev') : null
  } catch {
    return null
  }
}

/** A saúde completa do servidor (versão e mínima de app), ou null se não é um broto. */
export async function saudeDoBroto(base: string, ms = 2500): Promise<SaudeServidor | null> {
  try {
    const r = await fetch(`${base.replace(/\/$/, '')}/api/health`, { signal: AbortSignal.timeout(ms) })
    if (!r.ok) return null
    const j = (await r.json()) as { ok?: boolean } & SaudeServidor
    return j.ok ? j : null
  } catch {
    return null
  }
}

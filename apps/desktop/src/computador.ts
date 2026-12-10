/**
 * Este computador para os agentes: as permissões do sistema (no Mac, Gravação de tela,
 * Acessibilidade, Acesso total ao disco), as ferramentas que o PATH tem, as máquinas que o app
 * liga para cada workspace (os agentes usam a tela, o mouse e o teclado daqui), quem está usando
 * agora, a atividade do app e o "não dormir enquanto os agentes trabalham".
 */
import { type ChildProcess, execFile, spawn } from 'node:child_process'
import { mkdirSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { app, desktopCapturer, Notification, powerSaveBlocker, shell, systemPreferences } from 'electron'
import { config, decifra, type MaquinaDoApp, salva } from './config'
import { pathDoTerminal, programa } from './servidorLocal'

export type EstadoPermissao = 'sim' | 'nao' | 'talvez'

export interface Permissao {
  id: string
  nome: string
  para: string
  estado: EstadoPermissao
  /** o que fazer quando falta (Linux: o comando para instalar) */
  dica?: string
}

// ---- atividade e avisos para a página

export interface Atividade {
  em: number
  tipo: 'app' | 'uso' | 'servidor' | 'copia' | 'atualizacao' | 'erro'
  texto: string
  agente?: string
  workspaceId?: string
}

const atividade: Atividade[] = []
let avisaPagina: () => void = () => {}
export const aoMudar = (f: () => void) => {
  avisaPagina = f
}
export function registra(a: Omit<Atividade, 'em'>) {
  atividade.unshift({ ...a, em: Date.now() })
  atividade.length = Math.min(atividade.length, 300)
  avisaPagina()
}
export const atividadeRecente = () => atividade.slice(0, 200)

// ---- permissões

const MAC_AJUSTES: Record<string, string> = {
  tela: 'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture',
  acessibilidade: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility',
  disco: 'x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles',
  microfone: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone',
  notificacoes: 'x-apple.systempreferences:com.apple.preference.notifications',
  login: 'x-apple.systempreferences:com.apple.preferences.users',
}

const status = (s: string): EstadoPermissao =>
  s === 'granted' ? 'sim' : s === 'not-determined' ? 'talvez' : 'nao'

function temDisco(): EstadoPermissao {
  // sem o Acesso total ao disco, o macOS não deixa nem listar a pasta do Safari
  try {
    readdirSync(join(homedir(), 'Library', 'Safari'))
    return 'sim'
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'ENOENT' ? 'talvez' : 'nao'
  }
}

let ferramentas: { nome: string; caminho: string | null }[] = []
const PROGRAMAS = [
  'claude',
  'git',
  'gh',
  'node',
  'bun',
  'python3',
  'ollama',
  'docker',
  'tailscale',
  'xdotool',
  'import',
]

export async function atualizaFerramentas() {
  const path = await pathDoTerminal()
  const acha = (p: string) =>
    new Promise<string | null>((ok) =>
      execFile(
        process.platform === 'win32' ? 'where' : 'which',
        [p],
        { env: { ...process.env, PATH: path } },
        (e, s) => ok(e ? null : String(s).trim().split(/\r?\n/)[0] || null),
      ),
    )
  const lista = PROGRAMAS.filter((p) => process.platform === 'linux' || !['xdotool', 'import'].includes(p))
  ferramentas = await Promise.all(lista.map(async (nome) => ({ nome, caminho: await acha(nome) })))
  return ferramentas
}
export const ferramentasConhecidas = () => ferramentas

export function permissoes(): Permissao[] {
  if (process.platform === 'darwin')
    return [
      {
        id: 'tela',
        nome: 'Gravação de tela',
        para: 'Os agentes veem a tela para usar os apps deste Mac',
        estado: status(systemPreferences.getMediaAccessStatus('screen')),
      },
      {
        id: 'acessibilidade',
        nome: 'Acessibilidade',
        para: 'Os agentes mexem no mouse e no teclado',
        estado: systemPreferences.isTrustedAccessibilityClient(false) ? 'sim' : 'nao',
      },
      {
        id: 'disco',
        nome: 'Acesso total ao disco',
        para: 'Os agentes leem arquivos fora das pastas que você deu',
        estado: temDisco(),
      },
      {
        id: 'notificacoes',
        nome: 'Notificações',
        para: 'Avisos de quem pede você, com a janela fechada',
        estado: Notification.isSupported() ? 'talvez' : 'nao',
      },
      {
        id: 'microfone',
        nome: 'Microfone',
        para: 'Ditar mensagens aos agentes',
        estado: status(systemPreferences.getMediaAccessStatus('microphone')),
      },
    ]
  if (process.platform === 'linux') {
    const x11 = Boolean(process.env.DISPLAY) && process.env.XDG_SESSION_TYPE !== 'wayland'
    const tem = (n: string) => Boolean(ferramentas.find((f) => f.nome === n)?.caminho)
    return [
      {
        id: 'x11',
        nome: 'Sessão X11',
        para: 'No Wayland, os agentes não veem a tela nem mexem nela',
        estado: x11 ? 'sim' : 'nao',
        ...(x11 ? {} : { dica: 'Na tela de login, escolha a sessão "Xorg" ou "X11".' }),
      },
      {
        id: 'xdotool',
        nome: 'xdotool e ImageMagick',
        para: 'Os agentes mexem no mouse e no teclado e veem a tela',
        estado: tem('xdotool') && tem('import') ? 'sim' : 'nao',
        dica: 'sudo apt install xdotool imagemagick',
      },
    ]
  }
  // no Windows, ver a tela e mexer não pedem permissão ao sistema
  return []
}

export async function pedePermissao(id: string) {
  if (process.platform !== 'darwin') return
  if (id === 'tela') {
    // a primeira tentativa de ver a tela faz o macOS perguntar e pôr o app na lista
    await desktopCapturer
      .getSources({ types: ['screen'], thumbnailSize: { width: 1, height: 1 } })
      .catch(() => {})
    if (systemPreferences.getMediaAccessStatus('screen') !== 'granted')
      await shell.openExternal(MAC_AJUSTES.tela as string)
  } else if (id === 'acessibilidade') {
    if (!systemPreferences.isTrustedAccessibilityClient(true))
      await shell.openExternal(MAC_AJUSTES.acessibilidade as string)
  } else if (id === 'microfone') {
    const ok = await systemPreferences.askForMediaAccess('microphone')
    if (!ok) await shell.openExternal(MAC_AJUSTES.microfone as string)
  } else if (id === 'notificacoes') {
    new Notification({ title: 'broto.chat', body: 'Assim chegam os avisos de quem pede você.' }).show()
  } else if (MAC_AJUSTES[id]) await shell.openExternal(MAC_AJUSTES[id] as string)
  registra({ tipo: 'app', texto: `Pediu a permissão: ${permissoes().find((p) => p.id === id)?.nome ?? id}` })
}

export const abreAjustesDoSistema = (id: string) =>
  process.platform === 'darwin' && MAC_AJUSTES[id] ? shell.openExternal(MAC_AJUSTES[id] as string) : undefined

// ---- máquinas: os agentes de um workspace usam este computador

const conectores = new Map<string, ChildProcess>()
const ultimoUso = new Map<string, { agente: string; acao: string; em: number }>()
const chave = (m: Pick<MaquinaDoApp, 'servidor' | 'workspaceId'>) => `${m.servidor}|${m.workspaceId}`
const raizComputador = () => join(app.getPath('userData'), 'computador')

/** Quem está usando este computador agora (uma ação nos últimos 15 segundos). */
export function emUso() {
  const agora = Date.now()
  return [...ultimoUso.entries()]
    .filter(([, u]) => agora - u.em < 15_000)
    .map(([k, u]) => ({ workspaceId: k.split('|')[1] as string, ...u }))
}

export async function ligaConector(m: MaquinaDoApp) {
  desligaConector(m)
  const raiz = raizComputador()
  mkdirSync(raiz, { recursive: true })
  const [cmd, base] = programa('broto-maquina', 'maquina')
  const p = spawn(cmd, [...base, '--servidor', m.servidor, '--raiz', raiz, '--computador'], {
    env: { ...process.env, PATH: await pathDoTerminal(), BROTO_TOKEN: decifra(m.token) },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  })
  conectores.set(chave(m), p)
  const linhas = createInterface({ input: p.stdout as NodeJS.ReadableStream })
  linhas.on('line', (l) => {
    if (!l.startsWith('@uso ')) return
    try {
      const u = JSON.parse(l.slice(5)) as { agente: string; acao: string; em: number }
      ultimoUso.set(chave(m), u)
      registra({ tipo: 'uso', texto: u.acao, agente: u.agente, workspaceId: m.workspaceId })
    } catch {}
  })
  p.stderr?.on('data', (d) => {
    const t = String(d).trim()
    if (t) registra({ tipo: 'erro', texto: `máquina de ${m.workspaceNome}: ${t.slice(0, 200)}` })
  })
  p.on('exit', (codigo) => {
    if (conectores.get(chave(m)) !== p) return
    conectores.delete(chave(m))
    registra({ tipo: 'app', texto: `A máquina de ${m.workspaceNome} parou (código ${codigo})` })
    // caiu sem ninguém pedir: tenta de novo em 10 s, se continuar ligada
    setTimeout(() => {
      const atual = config().maquinas.find((x) => chave(x) === chave(m))
      if (atual?.ligada && !conectores.has(chave(m))) ligaConector(atual).catch(() => {})
    }, 10_000)
  })
  registra({ tipo: 'app', texto: `Os agentes de ${m.workspaceNome} podem usar este computador` })
}

export function desligaConector(m: Pick<MaquinaDoApp, 'servidor' | 'workspaceId'>) {
  const p = conectores.get(chave(m))
  conectores.delete(chave(m))
  ultimoUso.delete(chave(m))
  p?.kill()
}

export const conectorLigado = (m: MaquinaDoApp) => conectores.has(chave(m))

export async function ligaMaquinasSalvas() {
  for (const m of config().maquinas) if (m.ligada) await ligaConector(m).catch(() => {})
}

/** Para todos os agentes neste computador de uma vez (o botão de emergência da barra de menu). */
export function paraTodas() {
  const ms = config().maquinas.map((m) => ({ ...m, ligada: false }))
  for (const m of ms) desligaConector(m)
  salva({ maquinas: ms })
  registra({ tipo: 'app', texto: 'Você parou os agentes neste computador' })
}

export function guardaMaquina(m: MaquinaDoApp) {
  const outras = config().maquinas.filter((x) => chave(x) !== chave(m))
  salva({ maquinas: [...outras, m] })
  if (m.ligada) return ligaConector(m)
  desligaConector(m)
  return Promise.resolve()
}

export function esqueceMaquina(servidor: string, workspaceId: string) {
  desligaConector({ servidor, workspaceId })
  salva({ maquinas: config().maquinas.filter((x) => chave(x) !== chave({ servidor, workspaceId })) })
}

export const encerraConectores = () => {
  for (const p of conectores.values()) p.kill()
  conectores.clear()
}

// ---- não dormir enquanto os agentes trabalham

let bloqueio: number | null = null
export function naoDorme(trabalhando: boolean) {
  const quer = config().naoDormir && (trabalhando || emUso().length > 0)
  if (quer && bloqueio === null) bloqueio = powerSaveBlocker.start('prevent-app-suspension')
  else if (!quer && bloqueio !== null) {
    powerSaveBlocker.stop(bloqueio)
    bloqueio = null
  }
}
export const acordado = () => bloqueio !== null

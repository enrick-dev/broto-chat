import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import type { Socket } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { type Subprocess, spawn, spawnSync } from 'bun'
import { type AcaoPagina, naPagina, portaDoPerfil } from './pagina'

/**
 * O computador de verdade de uma pessoa (o Mac, o Windows ou o Linux onde o app do broto.chat
 * está aberto), em vez de uma tela virtual por agente. Os agentes veem a tela inteira e mexem no
 * mouse e no teclado da pessoa; por isso:
 *
 * - um agente de cada vez: uma ação espera a outra terminar;
 * - cada ação é contada ao app (`@uso` na saída), que mostra quem está usando o computador e
 *   deixa parar tudo com um clique;
 * - no Mac, cada coisa pede a permissão do sistema (Gravação de tela, Acessibilidade): sem ela,
 *   o erro diz o que falta.
 *
 * Cada agente ainda tem a sua pasta (os comandos rodam nela) e o seu perfil do navegador.
 */

type Mouse = {
  acao: string
  x?: number | undefined
  y?: number | undefined
  ate?: { x: number; y: number } | undefined
  direcao?: string | undefined
  quantidade?: number | undefined
}

const so = process.platform

export const tem = (prog: string) =>
  so === 'win32'
    ? spawnSync(['where', prog]).exitCode === 0
    : spawnSync(['sh', '-c', `command -v ${prog}`]).exitCode === 0

/** O que este computador consegue: ver a tela, mexer, abrir o navegador. */
export function recursosDoComputador() {
  const navegador = acharNavegador()
  if (so === 'darwin') return { tela: true, navegador, janelas: 'macOS' }
  if (so === 'win32') return { tela: true, navegador, janelas: 'Windows' }
  const x11 = Boolean(process.env.DISPLAY) && process.env.XDG_SESSION_TYPE !== 'wayland'
  return { tela: x11 && tem('xdotool') && tem('import'), navegador, janelas: x11 ? 'X11' : null }
}

function acharNavegador(): string | null {
  const opcoes =
    so === 'darwin'
      ? [
          '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
          '/Applications/Chromium.app/Contents/MacOS/Chromium',
          '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
        ]
      : so === 'win32'
        ? [
            `${process.env.PROGRAMFILES}\\Google\\Chrome\\Application\\chrome.exe`,
            `${process.env['PROGRAMFILES(X86)']}\\Google\\Chrome\\Application\\chrome.exe`,
            `${process.env.LOCALAPPDATA}\\Google\\Chrome\\Application\\chrome.exe`,
            `${process.env['PROGRAMFILES(X86)']}\\Microsoft\\Edge\\Application\\msedge.exe`,
          ]
        : []
  const achado = opcoes.find((c) => c && existsSync(c))
  if (achado) return achado
  if (so === 'linux')
    return ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'].find(tem) ?? null
  return null
}

const roda = (cmd: string[], entrada?: string) => {
  const p = spawnSync(cmd, { ...(entrada !== undefined ? { stdin: Buffer.from(entrada) } : {}) })
  if (p.exitCode !== 0) throw new Error(p.stderr.toString().trim().slice(0, 300) || `${cmd[0]} falhou`)
  return p.stdout.toString()
}

// ---- Mac: foto com screencapture, mouse e teclado com eventos do CoreGraphics (via JXA)

const jxa = (script: string) => roda(['osascript', '-l', 'JavaScript', '-e', script])

const MAC_PERMISSAO =
  'o macOS não deixou. Abra o broto.chat › Este computador e dê a permissão de Acessibilidade.'

/** Teclas com nome (como no xdotool) → código de tecla do Mac (teclado ABNT/US). */
const TECLA_MAC: Record<string, number> = {
  return: 36,
  enter: 36,
  tab: 48,
  space: 49,
  backspace: 51,
  delete: 117,
  escape: 53,
  esc: 53,
  left: 123,
  right: 124,
  down: 125,
  up: 126,
  home: 115,
  end: 119,
  page_up: 116,
  prior: 116,
  page_down: 121,
  next: 121,
  f1: 122,
  f2: 120,
  f3: 99,
  f4: 118,
  f5: 96,
  f6: 97,
  f7: 98,
  f8: 100,
  f9: 101,
  f10: 109,
  f11: 103,
  f12: 111,
  a: 0,
  s: 1,
  d: 2,
  f: 3,
  h: 4,
  g: 5,
  z: 6,
  x: 7,
  c: 8,
  v: 9,
  b: 11,
  q: 12,
  w: 13,
  e: 14,
  r: 15,
  y: 16,
  t: 17,
  1: 18,
  2: 19,
  3: 20,
  4: 21,
  6: 22,
  5: 23,
  9: 25,
  7: 26,
  8: 28,
  0: 29,
  o: 31,
  u: 32,
  i: 34,
  p: 35,
  l: 37,
  j: 38,
  k: 40,
  n: 45,
  m: 46,
  minus: 27,
  equal: 24,
  comma: 43,
  period: 47,
  slash: 44,
}
const MOD_MAC: Record<string, number> = {
  cmd: 0x100000,
  super: 0x100000,
  command: 0x100000,
  meta: 0x100000,
  shift: 0x20000,
  ctrl: 0x40000,
  control: 0x40000,
  alt: 0x80000,
  option: 0x80000,
}

const mac = {
  tamanho(): { largura: number; altura: number } {
    const [l, a] = jxa(
      "ObjC.import('AppKit'); var f = $.NSScreen.mainScreen.frame; Math.round(f.size.width) + 'x' + Math.round(f.size.height)",
    )
      .trim()
      .split('x')
      .map(Number)
    return { largura: l || 1440, altura: a || 900 }
  },
  foto() {
    const arq = join(tmpdir(), `broto-tela-${process.pid}.png`)
    rmSync(arq, { force: true })
    roda(['screencapture', '-x', '-C', '-t', 'png', arq])
    if (!existsSync(arq))
      throw new Error('o macOS não deixou ver a tela. Dê a permissão de Gravação de tela ao broto.chat.')
    // a foto vem em pixels de verdade (Retina é o dobro); o mouse anda em pontos
    const t = mac.tamanho()
    spawnSync(['sips', '-z', String(t.altura), String(t.largura), arq])
    const png = readFileSync(arq).toString('base64')
    rmSync(arq, { force: true })
    return { png, ...t }
  },
  eventos(linhas: string[]) {
    try {
      jxa(`ObjC.import('CoreGraphics'); ObjC.import('stdlib');
        function m(t, x, y, b, n) { var e = $.CGEventCreateMouseEvent(null, t, $.CGPointMake(x, y), b);
          if (n) $.CGEventSetIntegerValueField(e, 1, n); $.CGEventPost(0, e); $.usleep(20000) }
        function k(c, f, baixo) { var e = $.CGEventCreateKeyboardEvent(null, c, baixo);
          if (f) $.CGEventSetFlags(e, f); $.CGEventPost(0, e); $.usleep(8000) }
        ${linhas.join(';\n')}`)
    } catch (e) {
      throw new Error(
        /not allowed|-1719|assistive/i.test((e as Error).message) ? MAC_PERMISSAO : (e as Error).message,
      )
    }
  },
  mouse(o: Mouse) {
    const p = (x?: number, y?: number) => `${Math.round(x ?? 0)}, ${Math.round(y ?? 0)}`
    const onde = o.x !== undefined && o.y !== undefined ? p(o.x, o.y) : null
    const aqui = onde ?? 'pos().x, pos().y'
    const pos = 'function pos() { var e = $.CGEventCreate(null); return $.CGEventGetLocation(e) }'
    const l: string[] = [pos]
    if (o.acao === 'mover') l.push(`m(5, ${aqui}, 0)`)
    else if (o.acao === 'clicar') l.push(`m(5, ${aqui}, 0)`, `m(1, ${aqui}, 0, 1)`, `m(2, ${aqui}, 0, 1)`)
    else if (o.acao === 'duplo')
      l.push(`m(1, ${aqui}, 0, 1)`, `m(2, ${aqui}, 0, 1)`, `m(1, ${aqui}, 0, 2)`, `m(2, ${aqui}, 0, 2)`)
    else if (o.acao === 'direito') l.push(`m(3, ${aqui}, 1, 1)`, `m(4, ${aqui}, 1, 1)`)
    else if (o.acao === 'arrastar' && o.ate)
      l.push(`m(1, ${aqui}, 0, 1)`, `m(6, ${p(o.ate.x, o.ate.y)}, 0)`, `m(2, ${p(o.ate.x, o.ate.y)}, 0, 1)`)
    else if (o.acao === 'rolar') {
      // rolar vira setas: o evento de rolagem não passa pelo JXA
      const c = { cima: 126, baixo: 125, esquerda: 123, direita: 124 }[o.direcao ?? 'baixo'] ?? 125
      if (onde) l.push(`m(5, ${aqui}, 0)`)
      for (let i = 0; i < Math.min(30, Math.max(1, o.quantidade ?? 5)); i++)
        l.push(`k(${c}, 0, true)`, `k(${c}, 0, false)`)
    } else throw new Error(`ação de mouse desconhecida: ${o.acao}`)
    mac.eventos(l)
  },
  teclas(combos: string[]) {
    const l: string[] = []
    for (const combo of combos) {
      const partes = combo.toLowerCase().split('+')
      const tecla = partes.pop() as string
      const flags = partes.reduce((f, m) => f | (MOD_MAC[m] ?? 0), 0)
      const cod = TECLA_MAC[tecla]
      if (cod === undefined) throw new Error(`tecla desconhecida no Mac: ${tecla}`)
      l.push(`k(${cod}, ${flags}, true)`, `k(${cod}, ${flags}, false)`)
    }
    mac.eventos(l)
  },
  /** Texto vai pela área de transferência (qualquer acento e emoji), que depois volta ao que era. */
  texto(t: string) {
    const antes = spawnSync(['pbpaste']).stdout.toString()
    roda(['pbcopy'], t)
    mac.teclas(['cmd+v'])
    Bun.sleepSync(150)
    roda(['pbcopy'], antes)
  },
}

// ---- Windows: PowerShell com System.Drawing e user32

const ps = (script: string) =>
  roda(['powershell', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script])

const USER32 = `Add-Type -Namespace B -Name U -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetProcessDPIAware(); [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y); [DllImport("user32.dll")] public static extern void mouse_event(int f, int x, int y, int d, int e);'; [B.U]::SetProcessDPIAware() | Out-Null;`

const TECLA_WIN: Record<string, string> = {
  return: '{ENTER}',
  enter: '{ENTER}',
  tab: '{TAB}',
  space: ' ',
  backspace: '{BACKSPACE}',
  delete: '{DELETE}',
  escape: '{ESC}',
  esc: '{ESC}',
  left: '{LEFT}',
  right: '{RIGHT}',
  up: '{UP}',
  down: '{DOWN}',
  home: '{HOME}',
  end: '{END}',
  page_up: '{PGUP}',
  page_down: '{PGDN}',
  f1: '{F1}',
  f2: '{F2}',
  f3: '{F3}',
  f4: '{F4}',
  f5: '{F5}',
  f6: '{F6}',
  f7: '{F7}',
  f8: '{F8}',
  f9: '{F9}',
  f10: '{F10}',
  f11: '{F11}',
  f12: '{F12}',
}
const MOD_WIN: Record<string, string> = { ctrl: '^', control: '^', shift: '+', alt: '%' }
const escapaSendKeys = (t: string) => t.replace(/[+^%~(){}[\]]/g, (c) => `{${c}}`)
const aspasPs = (t: string) => `'${t.replaceAll("'", "''")}'`

const win = {
  foto() {
    const saida = ps(`${USER32} Add-Type -AssemblyName System.Windows.Forms,System.Drawing;
      $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $i = New-Object System.Drawing.Bitmap $b.Width, $b.Height;
      $g = [System.Drawing.Graphics]::FromImage($i); $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size);
      $m = New-Object System.IO.MemoryStream; $i.Save($m, [System.Drawing.Imaging.ImageFormat]::Png);
      "$($b.Width)x$($b.Height)"; [Convert]::ToBase64String($m.ToArray())`)
    const [tam, png] = saida.trim().split(/\r?\n/)
    const [largura, altura] = (tam ?? '').split('x').map(Number)
    return { png: png ?? '', largura: largura ?? 0, altura: altura ?? 0 }
  },
  mouse(o: Mouse) {
    const vai =
      o.x !== undefined && o.y !== undefined
        ? `[B.U]::SetCursorPos(${Math.round(o.x)}, ${Math.round(o.y)}) | Out-Null;`
        : ''
    const ev = (f: number, d = 0) => `[B.U]::mouse_event(${f}, 0, 0, ${d}, 0);`
    let s = vai
    if (o.acao === 'mover') s += ''
    else if (o.acao === 'clicar') s += ev(2) + ev(4)
    else if (o.acao === 'duplo') s += ev(2) + ev(4) + ev(2) + ev(4)
    else if (o.acao === 'direito') s += ev(8) + ev(0x10)
    else if (o.acao === 'arrastar' && o.ate)
      s += `${ev(2)} Start-Sleep -Milliseconds 80; [B.U]::SetCursorPos(${Math.round(o.ate.x)}, ${Math.round(o.ate.y)}) | Out-Null; Start-Sleep -Milliseconds 80; ${ev(4)}`
    else if (o.acao === 'rolar') {
      const n = Math.min(30, Math.max(1, o.quantidade ?? 5))
      const lado = o.direcao === 'esquerda' || o.direcao === 'direita'
      const sinal = o.direcao === 'cima' || o.direcao === 'direita' ? 1 : -1
      s += ev(lado ? 0x1000 : 0x800, sinal * 120 * n)
    } else throw new Error(`ação de mouse desconhecida: ${o.acao}`)
    ps(`${USER32} ${s}`)
  },
  teclas(combos: string[]) {
    const codigo = combos
      .map((combo) => {
        const partes = combo.toLowerCase().split('+')
        const tecla = partes.pop() as string
        if (partes.some((m) => m === 'super' || m === 'cmd' || m === 'win'))
          throw new Error('a tecla Windows não passa pelo SendKeys')
        return partes.map((m) => MOD_WIN[m] ?? '').join('') + (TECLA_WIN[tecla] ?? escapaSendKeys(tecla))
      })
      .join('')
    ps(
      `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait(${aspasPs(codigo)})`,
    )
  },
  texto(t: string) {
    ps(
      `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait(${aspasPs(escapaSendKeys(t))})`,
    )
  },
}

// ---- Linux (X11): a tela que já está aberta, com xdotool e ImageMagick

const xdo = (args: string[]) => roda(['xdotool', ...args])
const linux = {
  foto() {
    const p = spawnSync(['import', '-window', 'root', 'png:-'])
    if (p.exitCode !== 0) throw new Error(`não deu para ver a tela: ${p.stderr.toString().slice(0, 200)}`)
    const [largura, altura] = roda(['xdotool', 'getdisplaygeometry']).trim().split(/\s+/).map(Number)
    return { png: Buffer.from(p.stdout).toString('base64'), largura: largura ?? 0, altura: altura ?? 0 }
  },
  mouse(o: Mouse) {
    const vai = (x?: number, y?: number) =>
      x !== undefined && y !== undefined
        ? ['mousemove', '--sync', String(Math.round(x)), String(Math.round(y))]
        : []
    const v = vai(o.x, o.y)
    if (o.acao === 'mover') xdo(v)
    else if (o.acao === 'clicar') xdo([...v, 'click', '1'])
    else if (o.acao === 'duplo') xdo([...v, 'click', '--repeat', '2', '1'])
    else if (o.acao === 'direito') xdo([...v, 'click', '3'])
    else if (o.acao === 'arrastar' && o.ate)
      xdo([...v, 'mousedown', '1', ...vai(o.ate.x, o.ate.y), 'mouseup', '1'])
    else if (o.acao === 'rolar') {
      const b = { cima: '4', baixo: '5', esquerda: '6', direita: '7' }[o.direcao ?? 'baixo'] ?? '5'
      xdo([...v, 'click', '--repeat', String(Math.min(30, Math.max(1, o.quantidade ?? 5))), b])
    } else throw new Error(`ação de mouse desconhecida: ${o.acao}`)
  },
  teclas(combos: string[]) {
    xdo(['key', '--', ...combos])
  },
  texto(t: string) {
    xdo(['type', '--delay', '8', '--', t])
  },
}

const driver = so === 'darwin' ? mac : so === 'win32' ? win : linux

export class Computador {
  private navegadores = new Map<string, Subprocess>()
  /** um agente de cada vez no mouse e no teclado */
  private fila: Promise<unknown> = Promise.resolve()

  constructor(
    private raiz: string,
    /** conta ao app quem está usando o computador agora */
    private usa: (agente: string, acao: string) => void = () => {},
  ) {}

  private vez<T>(agente: string, acao: string, f: () => T | Promise<T>): Promise<T> {
    const r = this.fila.then(() => {
      this.usa(agente, acao)
      return f()
    })
    this.fila = r.catch(() => {})
    return r
  }

  pasta(agente: string) {
    const p = join(this.raiz, 'agentes', agente.replace(/[^a-zA-Z0-9_-]/g, ''))
    mkdirSync(p, { recursive: true })
    return p
  }

  /** O computador real não tem display por agente: os comandos herdam o da pessoa. */
  display(_agente: string): number | null {
    return null
  }

  foto(agente: string) {
    return this.vez(agente, 'viu a tela', () => driver.foto())
  }

  mouse(agente: string, o: Mouse) {
    return this.vez(agente, `mouse: ${o.acao}`, () => {
      driver.mouse(o)
      return { ok: true }
    })
  }

  teclado(agente: string, o: { texto?: string | undefined; teclas?: string | undefined }) {
    return this.vez(agente, 'teclado', () => {
      if (o.texto) driver.texto(o.texto)
      if (o.teclas) driver.teclas(o.teclas.split(/\s+/).filter(Boolean))
      return { ok: true }
    })
  }

  /** Abre um endereço num navegador com o perfil do agente (os logins dele, não os da pessoa). */
  navegador(agente: string, url: string) {
    return this.vez(agente, `abriu ${url}`, async () => {
      const bin = acharNavegador()
      if (!bin) throw new Error('este computador não tem o Google Chrome (nem Chromium ou Edge)')
      const perfil = join(this.pasta(agente), '.navegador')
      const args = [
        bin,
        `--user-data-dir=${perfil}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--remote-debugging-port=0',
        '--remote-debugging-address=127.0.0.1',
        url,
      ]
      const aberto = this.navegadores.get(agente)
      if (aberto && aberto.exitCode === null) spawnSync(args)
      else {
        rmSync(join(perfil, 'DevToolsActivePort'), { force: true })
        this.navegadores.set(agente, spawn(args, { stdout: 'ignore', stderr: 'ignore' }))
        await Bun.sleep(1500)
      }
      return { ok: true }
    })
  }

  pagina(agente: string, a: AcaoPagina) {
    const porta = portaDoPerfil(join(this.pasta(agente), '.navegador'))
    if (!porta) throw new Error('o navegador não está aberto: abra uma página antes com navegador_abrir')
    return this.vez(agente, `página: ${a.acao}`, () => naPagina(porta, a))
  }

  async abreVnc(_agente: string): Promise<Socket> {
    throw new Error('no computador de uma pessoa não há tela ao vivo: os agentes trabalham por fotos')
  }

  desliga(agente: string) {
    this.navegadores.get(agente)?.kill()
    this.navegadores.delete(agente)
  }

  abertas() {
    return [...this.navegadores.values()].filter((n) => n.exitCode === null).length
  }

  desligaTudo() {
    for (const a of [...this.navegadores.keys()]) this.desliga(a)
  }
}

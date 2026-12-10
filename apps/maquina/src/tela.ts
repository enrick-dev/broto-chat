import { existsSync, mkdirSync, rmSync } from 'node:fs'
import { connect, type Socket } from 'node:net'
import { join } from 'node:path'
import { type Subprocess, spawn, spawnSync } from 'bun'
import { type AcaoPagina, naPagina, portaDoPerfil } from './pagina'

/**
 * A área de trabalho de cada agente: um Xtigervnc (servidor X e VNC num processo só) com um
 * gerenciador de janelas e o navegador do agente. O VNC escuta só num socket de arquivo, que só
 * este programa abre; quem assiste passa pelo servidor do broto.chat.
 */

const LARGURA = 1280
const ALTURA = 800

export const tem = (prog: string) => spawnSync(['sh', '-c', `command -v ${prog}`]).exitCode === 0

/** Os programas que a tela precisa; sem eles a máquina trabalha só com comandos. */
export function recursos() {
  const navegador =
    ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'].find(tem) ?? null
  return {
    tela: tem('Xtigervnc') && tem('xdotool') && tem('import'),
    navegador,
    janelas: ['openbox', 'xfwm4', 'fluxbox'].find(tem) ?? null,
  }
}

interface Desktop {
  display: number
  socket: string
  x: Subprocess
  janelas: Subprocess | null
  navegador: Subprocess | null
}

export class Telas {
  private telas = new Map<string, Desktop>()
  private proximo = 40
  constructor(private raiz: string) {}

  pasta(agente: string) {
    const p = join(this.raiz, 'agentes', agente.replace(/[^a-zA-Z0-9_-]/g, ''))
    mkdirSync(p, { recursive: true })
    return p
  }

  display(agente: string) {
    return this.telas.get(agente)?.display ?? null
  }

  /** Liga a tela do agente na primeira vez que alguém (ele ou uma pessoa) precisa dela. */
  async garante(agente: string): Promise<Desktop> {
    const ja = this.telas.get(agente)
    if (ja && ja.x.exitCode === null) return ja
    const r = recursos()
    if (!r.tela) throw new Error('esta máquina não tem tela (instale Xtigervnc, xdotool e ImageMagick)')
    let display = this.proximo++
    while (existsSync(`/tmp/.X11-unix/X${display}`) || existsSync(`/tmp/.X${display}-lock`))
      display = this.proximo++
    const socket = join(this.raiz, 'telas', `${agente.replace(/[^a-zA-Z0-9_-]/g, '')}.sock`)
    mkdirSync(join(this.raiz, 'telas'), { recursive: true })
    rmSync(socket, { force: true })
    const x = spawn(
      [
        'Xtigervnc',
        `:${display}`,
        '-geometry',
        `${LARGURA}x${ALTURA}`,
        '-depth',
        '24',
        '-rfbport',
        '-1',
        '-rfbunixpath',
        socket,
        '-rfbunixmode',
        '0600',
        '-SecurityTypes',
        'None',
        '-AlwaysShared',
        '-nolisten',
        'tcp',
        '-desktop',
        'broto',
      ],
      { stdout: 'ignore', stderr: 'ignore' },
    )
    for (let i = 0; i < 50 && !existsSync(socket); i++) await Bun.sleep(100)
    if (!existsSync(socket)) {
      x.kill()
      throw new Error('a tela não ligou')
    }
    const env = { ...process.env, DISPLAY: `:${display}`, HOME: this.pasta(agente) }
    if (tem('xsetroot')) spawnSync(['xsetroot', '-solid', '#2a2a2a'], { env })
    const janelas = r.janelas ? spawn([r.janelas], { env, stdout: 'ignore', stderr: 'ignore' }) : null
    const d: Desktop = { display, socket, x, janelas, navegador: null }
    this.telas.set(agente, d)
    return d
  }

  private env(d: Desktop, agente: string) {
    return { ...process.env, DISPLAY: `:${d.display}`, HOME: this.pasta(agente) }
  }

  /** Foto da tela, em PNG. */
  async foto(agente: string) {
    const d = await this.garante(agente)
    const p = spawnSync(['import', '-display', `:${d.display}`, '-window', 'root', 'png:-'], {
      env: this.env(d, agente),
    })
    if (p.exitCode !== 0) throw new Error(`não deu para ver a tela: ${p.stderr.toString().slice(0, 200)}`)
    return { png: Buffer.from(p.stdout).toString('base64'), largura: LARGURA, altura: ALTURA }
  }

  private xdo(d: Desktop, agente: string, args: string[]) {
    const p = spawnSync(['xdotool', ...args], { env: this.env(d, agente) })
    if (p.exitCode !== 0) throw new Error(p.stderr.toString().slice(0, 200) || 'xdotool falhou')
  }

  async mouse(
    agente: string,
    o: {
      acao: string
      x?: number | undefined
      y?: number | undefined
      ate?: { x: number; y: number } | undefined
      direcao?: string | undefined
      quantidade?: number | undefined
    },
  ) {
    const d = await this.garante(agente)
    const vai = (x?: number, y?: number) =>
      x !== undefined && y !== undefined
        ? ['mousemove', '--sync', String(Math.round(x)), String(Math.round(y))]
        : []
    const v = vai(o.x, o.y)
    if (o.acao === 'mover') this.xdo(d, agente, v)
    else if (o.acao === 'clicar') this.xdo(d, agente, [...v, ...(v.length ? [] : []), 'click', '1'])
    else if (o.acao === 'duplo') this.xdo(d, agente, [...v, 'click', '--repeat', '2', '1'])
    else if (o.acao === 'direito') this.xdo(d, agente, [...v, 'click', '3'])
    else if (o.acao === 'arrastar' && o.ate)
      this.xdo(d, agente, [...v, 'mousedown', '1', ...vai(o.ate.x, o.ate.y), 'mouseup', '1'])
    else if (o.acao === 'rolar') {
      const botao = { cima: '4', baixo: '5', esquerda: '6', direita: '7' }[o.direcao ?? 'baixo'] ?? '5'
      this.xdo(d, agente, [
        ...v,
        'click',
        '--repeat',
        String(Math.min(30, Math.max(1, o.quantidade ?? 5))),
        botao,
      ])
    } else throw new Error(`ação de mouse desconhecida: ${o.acao}`)
    return { ok: true }
  }

  async teclado(agente: string, o: { texto?: string | undefined; teclas?: string | undefined }) {
    const d = await this.garante(agente)
    if (o.texto) this.xdo(d, agente, ['type', '--delay', '8', '--', o.texto])
    if (o.teclas) this.xdo(d, agente, ['key', '--', ...o.teclas.split(/\s+/).filter(Boolean)])
    return { ok: true }
  }

  /** Abre um endereço no navegador do agente (um perfil só dele, que guarda os logins). */
  async navegador(agente: string, url: string) {
    const d = await this.garante(agente)
    const r = recursos()
    if (!r.navegador)
      throw new Error('esta máquina não tem navegador (instale o Google Chrome ou o Chromium)')
    const perfil = join(this.pasta(agente), '.navegador')
    const args = [
      r.navegador,
      `--user-data-dir=${perfil}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-dev-shm-usage',
      '--password-store=basic',
      '--test-type',
      '--disable-background-networking',
      '--disable-component-update',
      // depuração só em 127.0.0.1, numa porta livre que o Chrome escreve no perfil
      '--remote-debugging-port=0',
      '--remote-debugging-address=127.0.0.1',
      '--window-position=0,0',
      `--window-size=${LARGURA},${ALTURA}`,
      ...(process.getuid?.() === 0 ? ['--no-sandbox'] : []),
      url,
    ]
    if (d.navegador && d.navegador.exitCode === null) {
      // já aberto: o Chrome entrega o endereço à janela que existe e sai
      spawnSync(args, { env: this.env(d, agente) })
    } else {
      rmSync(join(perfil, 'DevToolsActivePort'), { force: true })
      d.navegador = spawn(args, { env: this.env(d, agente), stdout: 'ignore', stderr: 'ignore' })
      await Bun.sleep(1500)
    }
    return { ok: true }
  }

  /** Lê a página aberta no navegador do agente, ou clica e preenche por dentro dela. */
  async pagina(agente: string, a: AcaoPagina) {
    const d = this.telas.get(agente)
    const porta = portaDoPerfil(join(this.pasta(agente), '.navegador'))
    if (!d?.navegador || d.navegador.exitCode !== null || !porta)
      throw new Error('o navegador não está aberto: abra uma página antes com navegador_abrir')
    return naPagina(porta, a)
  }

  /** Um canal para o VNC do agente: quem assiste lê a tela; quem assumiu também manda teclado e mouse. */
  async abreVnc(agente: string): Promise<Socket> {
    const d = await this.garante(agente)
    return await new Promise((ok, falha) => {
      const s = connect(d.socket)
      s.once('connect', () => ok(s))
      s.once('error', falha)
    })
  }

  desliga(agente: string) {
    const d = this.telas.get(agente)
    if (!d) return
    d.navegador?.kill()
    d.janelas?.kill()
    d.x.kill()
    this.telas.delete(agente)
  }

  /** Quantos agentes estão com a tela ligada agora. */
  abertas() {
    return this.telas.size
  }

  desligaTudo() {
    for (const a of [...this.telas.keys()]) this.desliga(a)
  }
}

/**
 * Filtro do que vai de quem assiste para o VNC: no modo só ver, deixa passar o que pede a tela e
 * descarta teclado, mouse e área de transferência. Entende o começo da conversa RFB 3.8 sem
 * senha (versão, tipo de segurança, ClientInit) e depois mensagem por mensagem.
 */
/** O que quem só assiste pode mandar: formato, codificações, pedidos de tela e controle de fluxo. */
const VER = new Set([0, 2, 3, 150, 248])

export function filtroSomenteVer() {
  let inicio = 12 + 1 + 1
  let resto = Buffer.alloc(0)
  return (pedaco: Buffer): Buffer => {
    let buf = Buffer.concat([resto, pedaco])
    const sai: Buffer[] = []
    if (inicio > 0) {
      const n = Math.min(inicio, buf.length)
      sai.push(buf.subarray(0, n))
      buf = buf.subarray(n)
      inicio -= n
    }
    while (buf.length > 0) {
      const tipo = buf[0] as number
      let tam = 0
      if (tipo === 0)
        tam = 20 // SetPixelFormat
      else if (tipo === 2) {
        // SetEncodings
        if (buf.length < 4) break
        tam = 4 + 4 * buf.readUInt16BE(2)
      } else if (tipo === 3)
        tam = 10 // FramebufferUpdateRequest
      else if (tipo === 4)
        tam = 8 // KeyEvent
      else if (tipo === 5)
        tam = 6 // PointerEvent
      else if (tipo === 6) {
        // ClientCutText
        if (buf.length < 8) break
        tam = 8 + buf.readUInt32BE(4)
      } else if (tipo === 150)
        tam = 10 // EnableContinuousUpdates
      else if (tipo === 248) {
        // ClientFence
        if (buf.length < 9) break
        tam = 9 + (buf[8] as number)
      } else if (tipo === 251) {
        // SetDesktopSize
        if (buf.length < 7) break
        tam = 8 + 16 * (buf[6] as number)
      } else if (tipo === 250)
        tam = 4 // xvp
      else if (tipo === 255)
        tam = 12 // QEMU: tecla estendida
      else {
        // mensagem que não conhecemos: corta a conversa em vez de arriscar deixar passar algo
        return Buffer.concat(sai)
      }
      if (buf.length < tam) break
      // só ver: tela sim; teclado, mouse, área de transferência, tamanho da tela e afins não
      if (VER.has(tipo)) sai.push(buf.subarray(0, tam))
      buf = buf.subarray(tam)
    }
    resto = Buffer.from(buf)
    return Buffer.concat(sai)
  }
}

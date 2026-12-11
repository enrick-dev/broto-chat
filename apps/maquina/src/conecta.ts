import { statfs } from 'node:fs/promises'
import { cpus, freemem, hostname, loadavg, platform, release, totalmem, uptime } from 'node:os'
import { ambienteSeguro, type DaMaquina, type DoServidor, type Ordem, VERSAO_PROTOCOLO } from '@broto/tipos'
import { spawn } from 'bun'
import { Computador, recursosDoComputador } from './computador'
import { filtroSomenteVer, recursos, Telas } from './tela'

export interface OpcoesMaquina {
  /** endereço do servidor do broto.chat, como http://localhost:3000 */
  servidor: string
  /** o token que o servidor deu ao criar esta máquina */
  token: string
  /** onde ficam as pastas e as telas dos agentes */
  raiz: string
  /** avisos para o terminal */
  log?: (msg: string) => void
  /**
   * o computador de verdade de uma pessoa (o app de Mac, Windows ou Linux), em vez de uma tela
   * virtual por agente
   */
  computador?: boolean
  /** no modo computador: avisa quem está usando agora (o app mostra e deixa parar) */
  usa?: (agente: string, acao: string) => void
}

const LIMITE_SAIDA = 20_000
const ws = (http: string) => http.replace(/^http/, 'ws').replace(/\/$/, '')

/** Roda um comando na pasta do agente, com tempo-limite e saída cortada. */
async function exec(
  o: Extract<Ordem, { tipo: 'exec' }>,
  pasta: string,
  display: number | null,
  computador: boolean,
) {
  const cmd =
    process.platform === 'win32'
      ? ['powershell', '-NoProfile', '-NonInteractive', '-Command', o.comando]
      : ['bash', '-lc', o.comando]
  const p = spawn(cmd, {
    cwd: pasta,
    env: {
      ...ambienteSeguro(process.env),
      // no computador da pessoa o HOME continua o dela (os logins do git, do Claude Code…)
      ...(computador ? {} : { HOME: pasta }),
      ...(display !== null ? { DISPLAY: `:${display}` } : {}),
      ...(o.env ?? {}),
    },
    stdout: 'pipe',
    stderr: 'pipe',
  })
  let estouro: 'tempo' | 'saida' | undefined
  const encerra = (m: 'tempo' | 'saida') => {
    if (estouro) return
    estouro = m
    p.kill('SIGKILL')
  }
  const limite = setTimeout(() => encerra('tempo'), Math.min(600, o.segundos ?? 120) * 1000)
  const teto = Math.min(10_240, Math.max(1, o.maxSaidaKb ?? 256)) * 1024
  const orc = { resta: teto }
  const le = async (f: ReadableStream<Uint8Array>) => {
    const partes: Uint8Array[] = []
    const leitor = f.getReader()
    for (;;) {
      const { done, value } = await leitor.read()
      if (done) break
      if (orc.resta <= 0) continue
      const parte = value.length > orc.resta ? value.slice(0, orc.resta) : value
      orc.resta -= parte.length
      partes.push(parte)
      if (value.length > parte.length || orc.resta <= 0) encerra('saida')
    }
    return new TextDecoder().decode(Buffer.concat(partes))
  }
  const [saida, erro] = await Promise.all([le(p.stdout), le(p.stderr)])
  const codigo = await p.exited
  clearTimeout(limite)
  const tudo = `${saida}${erro ? `${saida ? '\n' : ''}${erro}` : ''}`
  return {
    saida: tudo.length > LIMITE_SAIDA ? `${tudo.slice(0, LIMITE_SAIDA)}\n… (cortado)` : tudo,
    codigo,
    ...(estouro ? { estouro } : {}),
  }
}

/**
 * Liga esta máquina ao servidor e obedece às ordens até alguém mandar parar. Reconecta sozinha
 * quando a conexão cai (o servidor reiniciou, a rede voltou).
 */
export function conectaMaquina(op: OpcoesMaquina) {
  const log = op.log ?? (() => {})
  const computador = Boolean(op.computador)
  const telas = computador ? new Computador(op.raiz, op.usa) : new Telas(op.raiz)
  const streams = new Map<string, { vnc: import('node:net').Socket; canal: WebSocket }>()
  let socket: WebSocket | null = null
  let parado = false
  let espera = 500
  let tentativa: ReturnType<typeof setTimeout> | undefined

  const manda = (m: DaMaquina) => socket?.readyState === WebSocket.OPEN && socket.send(JSON.stringify(m))

  const obedece = async (o: Ordem): Promise<unknown> => {
    switch (o.tipo) {
      case 'exec':
        op.usa?.(o.agente, `comando: ${o.comando.slice(0, 80)}`)
        return exec(o, telas.pasta(o.agente), telas.display(o.agente), computador)
      case 'tela':
        return telas.foto(o.agente)
      case 'mouse':
        return telas.mouse(o.agente, o)
      case 'teclado':
        return telas.teclado(o.agente, o)
      case 'navegador':
        return telas.navegador(o.agente, o.url)
      case 'pagina': {
        const { tipo: _, agente, ...acao } = o
        return telas.pagina(agente, acao)
      }
      case 'desliga-tela':
        telas.desliga(o.agente)
        return { ok: true }
      case 'saude': {
        const disco = await statfs(op.raiz).catch(() => null)
        const gb = (n: number) => Math.round((n / 1024 ** 3) * 10) / 10
        return {
          carga: Math.round(((loadavg()[0] ?? 0) / Math.max(1, cpus().length)) * 100) / 100,
          memoriaUsadaMb: Math.round((totalmem() - freemem()) / 1024 / 1024),
          memoriaMb: Math.round(totalmem() / 1024 / 1024),
          disco: disco
            ? {
                usadoGb: gb((disco.blocks - disco.bfree) * disco.bsize),
                totalGb: gb(disco.blocks * disco.bsize),
              }
            : null,
          ligadaHa: Math.round(uptime()),
          telas: telas.abertas(),
        }
      }
      case 'reinicia':
        // responde antes, fecha tudo e reconecta logo em seguida
        setTimeout(() => {
          log('reiniciando a pedido do servidor')
          for (const st of streams.values()) {
            st.vnc.destroy()
            st.canal.close()
          }
          streams.clear()
          telas.desligaTudo()
          socket?.close()
        }, 50)
        return { ok: true }
    }
  }

  const abreTela = async (sessao: string, agente: string, somenteVer: boolean) => {
    try {
      const vnc = await telas.abreVnc(agente)
      const canal = new WebSocket(
        `${ws(op.servidor)}/api/maquina/tela?sessao=${encodeURIComponent(sessao)}&token=${encodeURIComponent(op.token)}`,
      )
      canal.binaryType = 'arraybuffer'
      const filtro = somenteVer ? filtroSomenteVer() : null
      const fecha = () => {
        vnc.destroy()
        if (canal.readyState <= WebSocket.OPEN) canal.close()
        if (streams.delete(sessao)) manda({ t: 'tela-fechou', sessao })
      }
      const fila: Buffer[] = []
      vnc.on('data', (d: Buffer) => {
        if (canal.readyState === WebSocket.OPEN) canal.send(d)
        else fila.push(d)
      })
      canal.onopen = () => {
        for (const d of fila.splice(0)) canal.send(d)
      }
      canal.onmessage = (e) => {
        const d = Buffer.from(e.data as ArrayBuffer)
        const passa = filtro ? filtro(d) : d
        if (passa.length) vnc.write(passa)
      }
      canal.onclose = fecha
      vnc.on('close', fecha)
      vnc.on('error', fecha)
      streams.set(sessao, { vnc, canal })
    } catch (e) {
      log(`tela de ${agente}: ${(e as Error).message}`)
      manda({ t: 'tela-fechou', sessao })
    }
  }

  const liga = () => {
    if (parado) return
    const s = new WebSocket(`${ws(op.servidor)}/api/maquina/canal?token=${encodeURIComponent(op.token)}`)
    socket = s
    s.onopen = () => {
      espera = 500
      const r = computador ? recursosDoComputador() : recursos()
      manda({
        t: 'ola',
        versao: VERSAO_PROTOCOLO,
        sistema: {
          so: `${platform()} ${release()}`,
          host: hostname(),
          cpus: cpus().length,
          memoriaMb: Math.round(totalmem() / 1024 / 1024),
          tela: r.tela,
          navegador: Boolean(r.navegador),
          versao: '0.1.0',
        },
      })
      log(`ligada em ${op.servidor}`)
    }
    s.onmessage = async (e) => {
      let m: DoServidor
      try {
        m = JSON.parse(String(e.data)) as DoServidor
      } catch {
        return
      }
      if (m.t === 'pede') {
        try {
          manda({ t: 'resposta', id: m.id, ok: true, dados: await obedece(m.ordem) })
        } catch (erro) {
          manda({ t: 'resposta', id: m.id, ok: false, erro: (erro as Error).message })
        }
      } else if (m.t === 'abre-tela') abreTela(m.sessao, m.agente, m.somenteVer)
      else if (m.t === 'fecha-tela') {
        const st = streams.get(m.sessao)
        st?.vnc.destroy()
        st?.canal.close()
        streams.delete(m.sessao)
      } else if (m.t === 'tchau') {
        log(`o servidor desligou esta máquina: ${m.motivo}`)
        para()
      }
    }
    s.onclose = (e) => {
      if (parado) return
      // token recusado: não adianta tentar de novo
      if (e.code === 4001) {
        log('o servidor recusou o token desta máquina')
        parado = true
        return
      }
      tentativa = setTimeout(liga, espera)
      espera = Math.min(espera * 2, 15_000)
    }
    s.onerror = () => {}
  }

  const para = () => {
    parado = true
    clearTimeout(tentativa)
    for (const st of streams.values()) {
      st.vnc.destroy()
      st.canal.close()
    }
    streams.clear()
    socket?.close()
    telas.desligaTudo()
  }

  liga()
  return { para, telas }
}

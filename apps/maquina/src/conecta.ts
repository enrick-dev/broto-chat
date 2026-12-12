import { statfs } from 'node:fs/promises'
import { cpus, freemem, hostname, loadavg, platform, release, totalmem, uptime } from 'node:os'
import { ambienteSeguro, type DaMaquina, type DoServidor, type Ordem, VERSAO_PROTOCOLO } from '@broto/tipos'
import { rodaComLimites } from '@broto/tipos/comando'
import { Computador, recursosDoComputador } from './computador'
import { Andamento, vigiaSono } from './sono'
import { filtroSomenteVer, recursos, Telas } from './tela'
import { RegistroDeUso } from './uso'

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
  const r = await rodaComLimites(
    cmd,
    {
      cwd: pasta,
      env: {
        ...ambienteSeguro(process.env),
        // no computador da pessoa o HOME continua o dela (os logins do git, do Claude Code…)
        ...(computador ? {} : { HOME: pasta }),
        ...(display !== null ? { DISPLAY: `:${display}` } : {}),
        ...(o.env ?? {}),
      },
    },
    {
      segundos: Math.min(600, o.segundos ?? 120),
      maxSaidaKb: Math.min(10_240, Math.max(1, o.maxSaidaKb ?? 256)),
    },
  )
  const tudo = r.saida.replace('\n[stderr]\n', '\n')
  return {
    saida: tudo.length > LIMITE_SAIDA ? `${tudo.slice(0, LIMITE_SAIDA)}\n… (cortado)` : tudo,
    codigo: r.codigo,
    ...(r.estouro ? { estouro: r.estouro } : {}),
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
  const usos = new RegistroDeUso()
  const andamento = new Andamento()
  const streams = new Map<string, { vnc: import('node:net').Socket; canal: WebSocket }>()
  let socket: WebSocket | null = null
  let parado = false
  let espera = 500
  let tentativa: ReturnType<typeof setTimeout> | undefined

  const manda = (m: DaMaquina) => socket?.readyState === WebSocket.OPEN && socket.send(JSON.stringify(m))

  const obedece = async (o: Ordem): Promise<unknown> => {
    // só aviso: anotar quem usou a tela nunca barra a ação
    if (
      o.tipo === 'tela' ||
      o.tipo === 'mouse' ||
      o.tipo === 'teclado' ||
      o.tipo === 'navegador' ||
      o.tipo === 'pagina'
    )
      usos.registra(o.agente, o.agente, o.conversa)
    switch (o.tipo) {
      case 'uso-tela':
        return usos.usos(o.agente)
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
        usos.esquece(o.agente)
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
    clearTimeout(tentativa)
    const s = new WebSocket(`${ws(op.servidor)}/api/maquina/canal?token=${encodeURIComponent(op.token)}`)
    socket = s
    const conexao = andamento.novaConexao()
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
        andamento.comeca(conexao, m.id, m.ordem.tipo)
        let resposta: DaMaquina
        try {
          resposta = { t: 'resposta', id: m.id, ok: true, dados: await obedece(m.ordem) }
        } catch (erro) {
          resposta = { t: 'resposta', id: m.id, ok: false, erro: (erro as Error).message }
        }
        // a conexão caiu no meio: o servidor já deu a ordem como falha, a resposta não vale mais
        if (andamento.termina(conexao, m.id) && socket === s) manda(resposta)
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
      // só a conexão atual agenda a próxima: o fechamento atrasado de uma velha não duplica
      const eraAtual = socket === s
      if (eraAtual) socket = null
      for (const o of andamento.interrompidas(conexao))
        log(`ordem interrompida pela queda da conexão: ${o.tipo} (${o.id})`)
      if (parado) return
      // uma conexão velha, já trocada por outra ao acordar: não agenda nada
      if (!eraAtual) return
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

  // ao acordar, a conexão de antes do sono costuma estar morta sem aviso: troca por uma nova na
  // hora, em vez de esperar o sistema perceber (#538)
  const sono = vigiaSono({
    acordou: (ms) => {
      if (parado) return
      log(`acordou depois de ${Math.round(ms / 1000)} s parada; reconectando`)
      espera = 500
      const velha = socket
      socket = null
      velha?.close(4002, 'acordou')
      liga()
    },
  })

  const para = () => {
    parado = true
    sono.para()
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

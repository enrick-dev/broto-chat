/**
 * Ponte com o ajudante do notch (ADR 0039, passo 1). O ajudante é um processo filho em Swift que
 * só desenha o notch; fala com o app por stdin/stdout, um JSON por linha (`@broto/tipos`, notch).
 *
 * - O ajudante não recebe sessão, segredo nem variável de ambiente: só o que mostrar.
 * - Do ajudante, o app aceita só permitir, recusar ou abrir, e só para um pedido que ele mesmo
 *   mandou. Permitir um pedido de risco alto vira abrir o app.
 * - Permitir e recusar voltam com a versão do pedido que o notch mostrou. Versão diferente da
 *   que o app tem agora não decide nada: a ponte manda a lista atual de novo (#557).
 * - Se o ajudante cair, o app o religa até 3 vezes seguidas (esperando 1 s, 2 s, 4 s); depois
 *   desiste em silêncio e o app segue sem notch. A contagem zera quando o ajudante fica 60 s de pé.
 * - Linha inválida ou de versão desconhecida é registrada e ignorada; nada aqui trava o app.
 *
 * O ajuste "Broto no notch" (Ajustes › Este computador, passo 5) liga e desliga a ponte: vem
 * ligado só em Mac com notch, e desligar encerra o ajudante.
 */

import { execFile, spawn } from 'node:child_process'
import {
  type EntradaNotch,
  escreveNotch,
  LINHA_MAX_NOTCH,
  leSaidaNotch,
  type PedidoNotch,
  VERSAO_NOTCH,
} from '@broto/tipos'

export const RELIGA_MAX = 3
export const RELIGA_ESPERAS_MS = [1000, 2000, 4000] as const
export const DE_PE_MS = 60_000

/**
 * O que a pessoa fez no notch, já conferido pela ponte. Permitir e recusar levam a versão do
 * pedido que o notch mostrou (#557): é ela que vai ao servidor.
 */
export type AcaoNotch =
  | { tipo: 'permitir' | 'recusar'; id: string; versao: string }
  | { tipo: 'abrir'; id: string | null }

export type EstadoPonte = 'desligada' | 'ligando' | 'pronta' | 'esperando' | 'desistiu'

/** O processo do ajudante, visto pela ponte. `aoSair` é chamado uma vez só. */
export interface ProcessoNotch {
  escreve(texto: string): void
  aoLer(fn: (pedaco: string) => void): void
  aoSair(fn: () => void): void
  encerra(): void
}

export interface DepsPonte {
  inicia: () => ProcessoNotch
  registra: (texto: string) => void
  aoAgir: (acao: AcaoNotch) => void
  agora?: () => number
  /** agenda e devolve como cancelar */
  espera?: (ms: number, fn: () => void) => () => void
}

/** Junta pedaços do stdout em linhas. Linha maior que o limite é descartada inteira. */
export class LeitorDeLinhas {
  private resto = ''
  private descartando = false

  constructor(
    private readonly aoLinha: (linha: string) => void,
    private readonly aoLonga: () => void,
    private readonly max = LINHA_MAX_NOTCH,
  ) {}

  empurra(pedaco: string) {
    let texto = pedaco
    for (;;) {
      const fim = texto.indexOf('\n')
      if (fim === -1) {
        if (this.descartando) return
        this.resto += texto
        if (this.resto.length > this.max) {
          this.resto = ''
          this.descartando = true
          this.aoLonga()
        }
        return
      }
      const parte = texto.slice(0, fim)
      texto = texto.slice(fim + 1)
      if (this.descartando) {
        this.descartando = false
        continue
      }
      const linha = (this.resto + parte).replace(/\r$/, '')
      this.resto = ''
      if (linha.length > this.max) {
        this.aoLonga()
        continue
      }
      if (linha.trim()) this.aoLinha(linha)
    }
  }
}

export class PonteNotch {
  private processo: ProcessoNotch | null = null
  private estadoAtual: EstadoPonte = 'desligada'
  private quedas = 0
  private ligadoEm = 0
  private cancelaEspera: (() => void) | null = null
  /** a última mensagem de cada tipo, reenviada quando o ajudante fica pronto */
  private ultimas = new Map<'estado' | 'pedidos' | 'execucoes', EntradaNotch>()
  private pedidos = new Map<string, PedidoNotch>()
  private readonly agora: () => number
  private readonly espera: (ms: number, fn: () => void) => () => void

  constructor(private readonly deps: DepsPonte) {
    this.agora = deps.agora ?? Date.now
    this.espera =
      deps.espera ??
      ((ms, fn) => {
        const t = setTimeout(fn, ms)
        return () => clearTimeout(t)
      })
  }

  get estado(): EstadoPonte {
    return this.estadoAtual
  }

  /** Liga (ou religa pelas configurações): a contagem de quedas volta a zero. */
  liga() {
    this.quedas = 0
    this.cancelaEspera?.()
    this.cancelaEspera = null
    if (this.processo) return
    this.inicia()
  }

  /** Desliga de vez: encerra o ajudante e não religa. */
  desliga() {
    this.cancelaEspera?.()
    this.cancelaEspera = null
    this.estadoAtual = 'desligada'
    const p = this.processo
    this.processo = null
    if (p) {
      try {
        p.escreve(escreveNotch({ v: 1, tipo: 'encerrar' }))
      } catch {}
      p.encerra()
    }
  }

  /** Manda ao ajudante o que mostrar. Antes de ele ficar pronto, guarda a última de cada tipo. */
  envia(m: EntradaNotch) {
    if (m.tipo === 'pedidos') this.pedidos = new Map(m.lista.map((p) => [p.id, p]))
    if (m.tipo === 'estado' || m.tipo === 'pedidos' || m.tipo === 'execucoes') this.ultimas.set(m.tipo, m)
    if (m.tipo === 'encerrar') return this.desliga()
    if (this.estadoAtual !== 'pronta') return
    this.escreve(m)
  }

  private escreve(m: EntradaNotch) {
    try {
      this.processo?.escreve(escreveNotch(m))
    } catch {
      // o ajudante caiu no meio: a saída dele cuida de religar
    }
  }

  private inicia() {
    this.estadoAtual = 'ligando'
    this.ligadoEm = this.agora()
    let p: ProcessoNotch
    try {
      p = this.deps.inicia()
    } catch (erro) {
      this.deps.registra(`Notch: o ajudante não abriu (${(erro as Error).message})`)
      this.processo = null
      this.caiu()
      return
    }
    this.processo = p
    const leitor = new LeitorDeLinhas(
      (linha) => this.recebe(linha),
      () => this.deps.registra('Notch: linha longa demais do ajudante, ignorada'),
    )
    p.aoLer((pedaco) => {
      if (this.processo === p) leitor.empurra(pedaco)
    })
    p.aoSair(() => {
      if (this.processo !== p) return
      this.processo = null
      this.caiu()
    })
  }

  private caiu() {
    if (this.estadoAtual === 'desligada' || this.estadoAtual === 'desistiu') return
    if (this.agora() - this.ligadoEm >= DE_PE_MS) this.quedas = 0
    if (this.quedas >= RELIGA_MAX) {
      this.estadoAtual = 'desistiu'
      this.deps.registra('Notch: o ajudante caiu de novo; o app segue sem notch')
      return
    }
    const ms = RELIGA_ESPERAS_MS[this.quedas] ?? 4000
    this.quedas++
    this.estadoAtual = 'esperando'
    this.deps.registra(`Notch: o ajudante caiu; religando (${this.quedas} de ${RELIGA_MAX})`)
    this.cancelaEspera = this.espera(ms, () => {
      this.cancelaEspera = null
      if (this.estadoAtual === 'esperando') this.inicia()
    })
  }

  private recebe(linha: string) {
    const r = leSaidaNotch(linha)
    if (!r.ok) {
      // nunca a linha em si no registro: só o motivo
      this.deps.registra(
        r.motivo === 'versao_desconhecida'
          ? `Notch: mensagem do ajudante em versão desconhecida (${r.recebida}), ignorada`
          : `Notch: mensagem ${r.motivo} do ajudante, ignorada`,
      )
      return
    }
    const m = r.mensagem
    switch (m.tipo) {
      case 'pronto':
        if (!m.versoes.includes(VERSAO_NOTCH)) {
          this.deps.registra(`Notch: o ajudante não fala a versão ${VERSAO_NOTCH}; notch desligado`)
          this.desliga()
          return
        }
        this.estadoAtual = 'pronta'
        for (const u of this.ultimas.values()) this.escreve(u)
        return
      case 'erro':
        this.deps.registra(
          m.motivo === 'versao_desconhecida'
            ? `Notch: o ajudante recusou a versão ${m.recebida}`
            : `Notch: o ajudante recusou uma mensagem (${m.motivo})`,
        )
        return
      case 'abrir':
        if (m.id !== null && !this.pedidos.has(m.id)) return this.ignora(m.tipo)
        this.deps.aoAgir({ tipo: 'abrir', id: m.id })
        return
      case 'permitir':
      case 'recusar': {
        const pedido = this.pedidos.get(m.id)
        if (!pedido) return this.ignora(m.tipo)
        // a pessoa decidiu sobre um texto que já mudou: nada decide, o notch recebe o atual
        if (m.versao !== pedido.versao) {
          this.deps.registra(`Notch: ${m.tipo} sobre uma versão velha do pedido, ignorado`)
          const atual = this.ultimas.get('pedidos')
          if (atual) this.escreve(atual)
          return
        }
        // risco alto não se aprova no notch: só abre o app
        if (m.tipo === 'permitir' && pedido.risco === 'alto') this.deps.aoAgir({ tipo: 'abrir', id: m.id })
        else this.deps.aoAgir({ tipo: m.tipo, id: m.id, versao: m.versao })
        return
      }
    }
  }

  private ignora(tipo: string) {
    this.deps.registra(`Notch: ${tipo} para um pedido que não está no notch, ignorado`)
  }
}

/** Resposta do servidor a uma decisão vinda do notch. */
export type RespostaDecisao = 'ok' | 'mudou' | 'erro'

export interface DepsDecisao {
  /**
   * POST /aprovacoes/:id com `{ decisao, versao }`. Devolve `mudou` no 409 (versão velha ou
   * pedido já decidido) e `erro` em qualquer outra falha.
   */
  decide: (id: string, decisao: 'aprovada' | 'recusada', versao: string) => Promise<RespostaDecisao>
  /** busca os pedidos pendentes de novo e manda a lista ao notch */
  recarrega: () => Promise<void>
  /** abre o app no pedido (ou na caixa, sem id) */
  abre: (id: string | null) => void
  registra: (texto: string) => void
}

/**
 * Leva ao servidor o que a pessoa fez no notch (#557). Sempre com a versão que ela viu: se o
 * pedido mudou ou já foi decidido (409), o notch recebe os pedidos de novo e nada mais acontece.
 */
export async function levaAcaoDoNotch(acao: AcaoNotch, deps: DepsDecisao): Promise<RespostaDecisao | null> {
  if (acao.tipo === 'abrir') {
    deps.abre(acao.id)
    return null
  }
  let r: RespostaDecisao
  try {
    r = await deps.decide(acao.id, acao.tipo === 'permitir' ? 'aprovada' : 'recusada', acao.versao)
  } catch {
    r = 'erro'
  }
  if (r === 'mudou') deps.registra('Notch: o pedido mudou ou já foi decidido; recarregando')
  if (r === 'erro') deps.registra('Notch: a decisão não chegou ao servidor; recarregando')
  if (r !== 'ok') {
    try {
      await deps.recarrega()
    } catch {
      deps.registra('Notch: não deu para recarregar os pedidos')
    }
  }
  return r
}

/** O ajudante como processo de verdade: sem ambiente herdado, sem shell, stderr descartado. */
export function processoDoAjudante(caminho: string): ProcessoNotch {
  const filho = spawn(caminho, [], { stdio: ['pipe', 'pipe', 'ignore'], env: {}, shell: false })
  let saiu = false
  let aoSair: () => void = () => {}
  const sai = () => {
    if (saiu) return
    saiu = true
    aoSair()
  }
  filho.on('error', sai)
  filho.on('exit', sai)
  filho.stdin.on('error', () => {})
  filho.stdout.setEncoding('utf8')
  return {
    escreve: (texto) => {
      if (!saiu && filho.stdin.writable) filho.stdin.write(texto)
    },
    aoLer: (fn) => {
      filho.stdout.on('data', fn)
    },
    aoSair: (fn) => {
      aoSair = fn
      if (saiu) fn()
    },
    encerra: () => {
      filho.stdin.end()
      filho.kill()
    },
  }
}

// ---- o ajuste "Broto no notch" (passo 5)

/**
 * Se o notch fica ligado: só no Mac com o ajudante no app. Sem escolha da pessoa (null), vem
 * ligado só quando a tela tem notch; a escolha dela vale depois, nos dois sentidos.
 */
export function notchLigado(o: {
  plataforma: string
  temAjudante: boolean
  escolha: boolean | null
  temNotch: boolean
}): boolean {
  if (o.plataforma !== 'darwin' || !o.temAjudante) return false
  return o.escolha ?? o.temNotch
}

/**
 * Pergunta ao ajudante se alguma tela tem notch (`--tem-notch`, responde 1 ou 0 e sai). Sem
 * ambiente, sem shell e com prazo curto: qualquer falha conta como sem notch.
 */
export async function perguntaTemNotch(
  caminho: string,
  roda: (
    caminho: string,
    args: string[],
    opcoes: { timeout: number; env: Record<string, string> },
  ) => Promise<string> = (c, a, o) =>
    new Promise((ok, falha) =>
      execFile(c, a, { ...o, encoding: 'utf8' }, (erro, saida) => (erro ? falha(erro) : ok(saida))),
    ),
): Promise<boolean> {
  try {
    return (await roda(caminho, ['--tem-notch'], { timeout: 3000, env: {} })).trim() === '1'
  } catch {
    return false
  }
}

/** A ponte com o ajudante de verdade. Só no Mac; nos outros sistemas, nada. */
export function criaPonteNotch(
  caminho: string,
  deps: Omit<DepsPonte, 'inicia'>,
  plataforma: string = process.platform,
): PonteNotch | null {
  if (plataforma !== 'darwin') return null
  return new PonteNotch({ ...deps, inicia: () => processoDoAjudante(caminho) })
}

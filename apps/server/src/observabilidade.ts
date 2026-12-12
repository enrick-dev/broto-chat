import { createHash, randomUUID, timingSafeEqual } from 'node:crypto'
import { redige } from '@broto/tipos'
import type { MiddlewareHandler } from 'hono'

export type Nivel = 'debug' | 'info' | 'warn' | 'error'
const ORDEM: Record<Nivel, number> = { debug: 0, info: 1, warn: 2, error: 3 }

// nomes de campo cujo valor nunca vai para o log, qualquer que seja
const CAMPO_SENSIVEL = /(senha|password|passwd|secret|segredo|token|authorization|cookie|api[_-]?key)/i

/** Copia o valor trocando por [oculto] campos sensíveis e texto que parece segredo. */
export function limpa(valor: unknown, fundo = 0): unknown {
  if (typeof valor === 'string') return redige(valor)
  if (valor === null || typeof valor !== 'object') return valor
  if (fundo > 5) return '[fundo]'
  if (valor instanceof Error) return redige(valor.stack ?? `${valor.name}: ${valor.message}`)
  if (Array.isArray(valor)) return valor.map((v) => limpa(v, fundo + 1))
  const saida: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(valor))
    saida[k] = CAMPO_SENSIVEL.test(k) ? '[oculto]' : limpa(v, fundo + 1)
  return saida
}

export interface Log {
  debug(msg: string, campos?: Record<string, unknown>): void
  info(msg: string, campos?: Record<string, unknown>): void
  warn(msg: string, campos?: Record<string, unknown>): void
  error(msg: string, campos?: Record<string, unknown>): void
}

/** Log por linha: JSON (servidor) ou texto, com nível mínimo. `saida` troca o destino (testes). */
export function criaLog(
  nivel: Nivel,
  formato: 'json' | 'texto',
  saida: (linha: string) => void = (l) => process.stdout.write(`${l}\n`),
): Log {
  const grava = (n: Nivel, msg: string, campos: Record<string, unknown> = {}) => {
    if (ORDEM[n] < ORDEM[nivel]) return
    const limpos = limpa(campos) as Record<string, unknown>
    const m = redige(msg)
    if (formato === 'json') {
      saida(JSON.stringify({ ts: new Date().toISOString(), nivel: n, msg: m, ...limpos }))
      return
    }
    const extra = Object.entries(limpos)
      .map(([k, v]) => `${umaLinha(k)}=${umaLinha(typeof v === 'string' ? v : JSON.stringify(v))}`)
      .join(' ')
    saida(`${new Date().toISOString()} ${n.toUpperCase()} ${umaLinha(m)}${extra ? ` ${extra}` : ''}`)
  }
  return {
    debug: (m, c) => grava('debug', m, c),
    info: (m, c) => grava('info', m, c),
    warn: (m, c) => grava('warn', m, c),
    error: (m, c) => grava('error', m, c),
  }
}

/** Contadores locais, só na memória deste processo. Rótulos são método, rota (padrão) e classe de status. */
export class Metricas {
  private pedidos = new Map<string, number>()
  private duracaoMs = new Map<string, number>()
  readonly inicio = Date.now()

  registra(metodo: string, rota: string, status: number, ms: number) {
    const chave = `${metodo}\t${rota}\t${Math.floor(status / 100)}xx`
    this.pedidos.set(chave, (this.pedidos.get(chave) ?? 0) + 1)
    this.duracaoMs.set(chave, (this.duracaoMs.get(chave) ?? 0) + ms)
  }

  /** Formato de texto do Prometheus. */
  texto(): string {
    const esc = (s: string) => s.replace(/[\\"\n]/g, '_')
    const linhas = [
      '# HELP broto_pedidos_total Pedidos HTTP por método, rota e classe de status.',
      '# TYPE broto_pedidos_total counter',
    ]
    for (const [k, n] of this.pedidos) {
      const [m = '', r = '', s = ''] = k.split('\t')
      linhas.push(`broto_pedidos_total{metodo="${esc(m)}",rota="${esc(r)}",status="${s}"} ${n}`)
    }
    linhas.push(
      '# HELP broto_pedidos_duracao_ms_total Soma da duração dos pedidos, em ms.',
      '# TYPE broto_pedidos_duracao_ms_total counter',
    )
    for (const [k, ms] of this.duracaoMs) {
      const [m = '', r = '', s = ''] = k.split('\t')
      linhas.push(
        `broto_pedidos_duracao_ms_total{metodo="${esc(m)}",rota="${esc(r)}",status="${s}"} ${Math.round(ms)}`,
      )
    }
    linhas.push(
      '# HELP broto_ativo_segundos Tempo desde que o servidor subiu.',
      '# TYPE broto_ativo_segundos gauge',
      `broto_ativo_segundos ${Math.round((Date.now() - this.inicio) / 1000)}`,
    )
    return `${linhas.join('\n')}\n`
  }
}

// gatilho e convite: /x/<token>; conector: /mcp/<token> e /mcp/pessoa/<token> (a rota /mcp/pessoa sozinha não é segredo)
const SEGREDO_NO_CAMINHO = /\/(gatilho|convite)\/[^/]+|\/mcp\/pessoa\/[^/]+|\/mcp\/(?!pessoa(?:\/|$))[^/]+/g

/** Caminho sem o que é segredo (tokens de gatilho, convite e conector). Nunca inclui a query. */
export const caminhoSeguro = (caminho: string) =>
  redige(
    caminho.replace(SEGREDO_NO_CAMINHO, (trecho) => {
      const partes = trecho.split('/')
      return `/${partes.slice(1, -1).join('/')}/[oculto]`
    }),
  )

/** Quebra de linha vira \\n, para um valor não forjar outra linha no log em texto. */
const umaLinha = (s: string) => s.replace(/\r/g, '\\r').replace(/\n/g, '\\n')

const METODOS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'])

/** Dá um id a cada pedido (X-Request-Id), conta e registra uma linha de log ao fim. */
export function observa(log: Log, metricas: Metricas): MiddlewareHandler {
  return async (c, next) => {
    const entrada = c.req.header('x-request-id')
    const id = entrada && /^[\w.-]{8,64}$/.test(entrada) ? entrada : randomUUID()
    c.header('X-Request-Id', id)
    const t0 = performance.now()
    await next()
    const ms = performance.now() - t0
    const caminho = caminhoSeguro(new URL(c.req.url).pathname)
    // a rota (com :parametros) mantém poucos rótulos; pedidos sem rota viram "outra"
    const rota = c.req.routePath && c.req.routePath !== '/*' ? caminhoSeguro(c.req.routePath) : 'outra'
    const status = c.res.status
    metricas.registra(METODOS.has(c.req.method) ? c.req.method : 'outro', rota, status, ms)
    if (caminho === '/api/health' || (caminho === '/api/metricas' && status < 400)) return
    const n: Nivel = status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info'
    log[n]('pedido', { id, metodo: c.req.method, caminho, status, ms: Math.round(ms) })
  }
}

/** Confere o token das métricas em tempo constante. Sem token configurado, nunca abre. */
export function tokenMetricasCerto(
  esperado: string | undefined,
  c: { req: { header(n: string): string | undefined } },
) {
  const dado = c.req.header('authorization')?.match(/^Bearer (.+)$/)?.[1] ?? ''
  if (!esperado) return false
  // compara os hashes: tamanho sempre igual, e bytes fora do ASCII não derrubam a comparação
  const h = (x: string) => createHash('sha256').update(x).digest()
  return timingSafeEqual(h(dado), h(esperado))
}

// ---- relatório de erros (#537): local, sem dados pessoais, só sai quando a pessoa baixa

export type OrigemErro = 'servidor' | 'web' | 'maquina'

export interface RegistroErro {
  /** última vez que aconteceu */
  ts: string
  primeiraVez: string
  origem: OrigemErro
  tipo: string
  mensagem: string
  pilha?: string
  /** rota (padrão) ou tela onde aconteceu */
  onde?: string
  vezes: number
}

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g
// pasta pessoal no Mac, Linux e Windows: o nome de usuário sai, o resto do caminho fica
const PASTA_PESSOAL = /(\/Users\/|\/home\/|[A-Za-z]:\\+Users\\+)[^/\\\s:'"`)]+/gi
// texto entre aspas: fica só se parece nome de código (propriedade, módulo); o resto pode ser conteúdo
const ENTRE_ASPAS = /(["'`“‘])([^"'`”’\n]*)(["'`”’])/g
const NOME_DE_CODIGO = /^[\w.$@/:-]{0,60}$/

/** Texto de erro sem segredo, e-mail, nome de usuário em caminho nem conteúdo entre aspas. */
export function semDadosPessoais(texto: string, max = 4000): string {
  const limpo = redige(texto)
    .replace(EMAIL, '[e-mail]')
    .replace(PASTA_PESSOAL, '$1[pessoa]')
    .replace(ENTRE_ASPAS, (todo, a: string, dentro: string, f: string) =>
      NOME_DE_CODIGO.test(dentro) ? todo : `${a}[texto]${f}`,
    )
  return limpo.length > max ? `${limpo.slice(0, max)}…` : limpo
}

/**
 * Erros recentes deste processo, na memória, separados por workspace (#537): cada dono só vê os
 * do seu. Repetidos somados; nada sai daqui sozinho. Erro sem workspace (promessa rejeitada)
 * não entra no relatório de ninguém.
 */
export class RegistroErros {
  private porWs = new Map<string, Map<string, RegistroErro>>()

  constructor(
    private readonly maximo = 100,
    private readonly maxWorkspaces = 500,
  ) {}

  registra(origem: OrigemErro, erro: unknown, onde?: string, workspace?: string): RegistroErro {
    const e =
      erro instanceof Error
        ? { tipo: erro.name, mensagem: erro.message, pilha: erro.stack }
        : typeof erro === 'object' && erro !== null
          ? (erro as { tipo?: unknown; mensagem?: unknown; pilha?: unknown })
          : { mensagem: String(erro) }
    const tipo = semDadosPessoais(String(e.tipo ?? 'Error'), 80)
    const mensagem = semDadosPessoais(String(e.mensagem ?? ''), 500)
    const pilha = typeof e.pilha === 'string' ? semDadosPessoais(e.pilha) : undefined
    const local = onde ? semDadosPessoais(onde, 200) : undefined
    const balde = workspace ?? ''
    let itens = this.porWs.get(balde)
    if (itens) this.porWs.delete(balde)
    else itens = new Map()
    // o workspace mais recente vai para o fim; o que ficou parado mais tempo sai primeiro
    this.porWs.set(balde, itens)
    while (this.porWs.size > this.maxWorkspaces) {
      const velho = this.porWs.keys().next().value
      if (velho === undefined) break
      this.porWs.delete(velho)
    }
    const chave = `${origem}\t${tipo}\t${mensagem}\t${local ?? ''}`
    const agora = new Date().toISOString()
    const antes = itens.get(chave)
    if (antes) {
      itens.delete(chave)
      const novo = { ...antes, ts: agora, vezes: antes.vezes + 1 }
      itens.set(chave, novo)
      return novo
    }
    const novo: RegistroErro = {
      ts: agora,
      primeiraVez: agora,
      origem,
      tipo,
      mensagem,
      ...(pilha ? { pilha } : {}),
      ...(local ? { onde: local } : {}),
      vezes: 1,
    }
    itens.set(chave, novo)
    // o mais antigo sai quando passa do máximo (por workspace: um não empurra o outro)
    while (itens.size > this.maximo) {
      const primeiro = itens.keys().next().value
      if (primeiro === undefined) break
      itens.delete(primeiro)
    }
    return novo
  }

  /** Erros de um workspace (sem workspace: os do próprio servidor), do mais recente ao mais antigo. */
  lista(workspace?: string): RegistroErro[] {
    return [...(this.porWs.get(workspace ?? '')?.values() ?? [])].reverse()
  }

  /** O relatório que o dono baixa: versão, sistema e só os erros do workspace dele. */
  relatorio(versao: string, workspace: string) {
    return {
      app: 'broto.chat',
      versao,
      geradoEm: new Date().toISOString(),
      sistema: { so: process.platform, arquitetura: process.arch },
      erros: this.lista(workspace),
    }
  }
}

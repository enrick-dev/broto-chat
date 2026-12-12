import { createHash } from 'node:crypto'
import { homedir } from 'node:os'
import type { Banco } from '@broto/db'
import { type Agente, type Aviso, type Conexao, chaveApp, type FerramentaApp, type Id } from '@broto/tipos'
import { auth, type OAuthClientProvider, UnauthorizedError } from '@modelcontextprotocol/sdk/client/auth.js'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js'
import { getDefaultEnvironment, StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type {
  OAuthClientInformationMixed,
  OAuthClientMetadata,
  OAuthTokens,
} from '@modelcontextprotocol/sdk/shared/auth.js'
import type { FetchLike, Transport } from '@modelcontextprotocol/sdk/shared/transport.js'
import { buscaSegura, type OpcoesRede } from './destinoSeguro'
import type { Ferramenta } from './ferramentas'

/** Onde ficam os segredos das conexões (o servidor cifra; o motor só lê e grava texto). */
export interface Cofre {
  le: (workspaceId: Id, nome: string) => Promise<string | undefined>
  grava: (workspaceId: Id, nome: string, valor: string) => Promise<void>
}

export interface OpcoesApps {
  db: Banco
  cofre: Cofre
  avisa: (workspaceId: Id, a: Aviso) => void
  /** endereço público do broto, para o retorno do OAuth */
  publicUrl: string
  /** troca o transporte (testes) */
  transporteDe?: (c: Conexao) => Transport
  /**
   * conexões por comando local (stdio) podem rodar neste servidor? Sem valor, não (#691): quem
   * cria o Apps decide pela config, e uma conexão antiga não roda num servidor exposto.
   */
  stdio?: boolean
  /**
   * Conferência de destino do MCP por HTTP e do OAuth (#527): toda requisição, e cada
   * redirecionamento, passa por buscaSegura. Exceções da rede interna (ex.: um servidor MCP
   * local) vêm do servidor, de forma explícita. Padrão: DNS do sistema, sem exceção.
   */
  rede?: Omit<OpcoesRede, 'confere'>
}

/** Texto da recusa de comando local, igual na rota e no motor. */
export const STDIO_DESLIGADO =
  'Este servidor não roda apps por comando local. Use um app por endereço (https://).'

/** O que fica guardado (cifrado) de uma conexão OAuth. */
interface DadosOAuth {
  cliente?: OAuthClientInformationMixed
  tokens?: OAuthTokens
  verificador?: string
}

const segredoToken = (id: Id) => `conexao:${id}:token`
const segredoOAuth = (id: Id) => `conexao:${id}:oauth`
const segredoCliente = (id: Id) => `conexao:${id}:cliente`

/** Nome de ferramenta aceito pelos provedores: letras, números, _ e -, até 64. */
const nomeFerramenta = (slug: string, nome: string) =>
  `${slug}__${nome}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64)

/** JSON com chaves ordenadas: a mesma definição dá sempre o mesmo texto. */
function jsonEstavel(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(jsonEstavel).join(',')}]`
  if (v && typeof v === 'object')
    return `{${Object.entries(v as Record<string, unknown>)
      .filter(([, x]) => x !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([k, x]) => `${JSON.stringify(k)}:${jsonEstavel(x)}`)
      .join(',')}}`
  return JSON.stringify(v) ?? 'null'
}

/** Impressão (SHA-256) da definição inteira que o servidor mandou (ADR 0047). */
export const impressaoDaDefinicao = (d: {
  nome: string
  titulo?: string
  descricao?: string
  parametros: unknown
  anotacoes?: unknown
}) => createHash('sha256').update(jsonEstavel(d)).digest('hex')

/** Um texto de resultado do MCP: junta as partes de texto e descreve o resto. */
function textoDoResultado(r: { content?: unknown; structuredContent?: unknown; isError?: boolean }) {
  const partes = Array.isArray(r.content) ? (r.content as { type: string; text?: string }[]) : []
  const texto = partes
    .map((p) => (p.type === 'text' ? (p.text ?? '') : `[${p.type}]`))
    .join('\n')
    .trim()
  const final = texto || (r.structuredContent ? JSON.stringify(r.structuredContent) : '(sem conteúdo)')
  return final.length > 20_000 ? `${final.slice(0, 20_000)}\n…(cortado)` : final
}

/**
 * Provedor OAuth de uma conexão: registra o broto como cliente (quando o servidor aceita registro
 * automático), guarda o verificador PKCE e os tokens no cofre e devolve a URL de entrada.
 */
class ProvedorOAuth implements OAuthClientProvider {
  urlDeEntrada: URL | null = null
  private dados: DadosOAuth = {}
  private carregado = false
  constructor(
    private readonly c: Conexao,
    private readonly o: OpcoesApps,
    private readonly estadoOAuth: string | null,
  ) {}

  private async carrega() {
    if (this.carregado) return
    const bruto = await this.o.cofre.le(this.c.workspaceId, segredoOAuth(this.c.id))
    this.dados = bruto ? (JSON.parse(bruto) as DadosOAuth) : {}
    // client ID e secret cadastrados à mão (servidores sem registro automático, como a Asana)
    const fixo = await this.o.cofre.le(this.c.workspaceId, segredoCliente(this.c.id))
    if (fixo) this.dados.cliente = JSON.parse(fixo) as OAuthClientInformationMixed
    this.carregado = true
  }
  private async salva() {
    const { cliente: _, ...resto } = this.dados
    const comCliente = (await this.o.cofre.le(this.c.workspaceId, segredoCliente(this.c.id)))
      ? resto
      : this.dados
    await this.o.cofre.grava(this.c.workspaceId, segredoOAuth(this.c.id), JSON.stringify(comCliente))
  }

  get redirectUrl() {
    return `${this.o.publicUrl.replace(/\/$/, '')}/api/oauth/retorno`
  }
  get clientMetadata(): OAuthClientMetadata {
    return {
      client_name: 'broto.chat',
      redirect_uris: [this.redirectUrl],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    }
  }
  state() {
    return this.estadoOAuth ?? ''
  }
  async clientInformation() {
    await this.carrega()
    return this.dados.cliente
  }
  async saveClientInformation(info: OAuthClientInformationMixed) {
    await this.carrega()
    this.dados.cliente = info
    await this.salva()
  }
  async tokens() {
    await this.carrega()
    return this.dados.tokens
  }
  async saveTokens(tokens: OAuthTokens) {
    await this.carrega()
    this.dados.tokens = tokens
    await this.salva()
  }
  redirectToAuthorization(url: URL) {
    this.urlDeEntrada = url
  }
  async saveCodeVerifier(v: string) {
    await this.carrega()
    this.dados.verificador = v
    await this.salva()
  }
  async codeVerifier() {
    await this.carrega()
    if (!this.dados.verificador) throw new Error('sem verificador PKCE: comece a entrada de novo')
    return this.dados.verificador
  }
}

interface Aberta {
  cliente: Client
  ate: number
}

/**
 * As conexões com apps por MCP: abre (e reaproveita) os clientes, lista as ferramentas, chama
 * e cuida da entrada por OAuth. Uma conexão que falha vira estado "erro" e não derruba o agente.
 */
export class Apps {
  private readonly abertas = new Map<Id, Aberta>()
  private readonly abrindo = new Map<Id, Promise<Client>>()

  constructor(private readonly o: OpcoesApps) {}

  /** fetch do MCP e do OAuth: recusa a rede interna antes de cada salto (#527) */
  private readonly busca: FetchLike = (url, init) => buscaSegura(String(url), init ?? {}, this.o.rede)

  private muda(c: Conexao, d: Parameters<Banco['atualizaConexao']>[1]) {
    const nova = this.o.db.atualizaConexao(c.id, d)
    if (nova) this.o.avisa(nova.workspaceId, { tipo: 'conexao', conexao: nova })
    return nova
  }

  private async transporte(c: Conexao): Promise<Transport> {
    if (c.transporte === 'stdio' && !this.o.stdio) throw new Error(STDIO_DESLIGADO)
    if (this.o.transporteDe) return this.o.transporteDe(c)
    if (c.transporte === 'stdio') {
      const args = c.args.map((a) => (a.startsWith('~/') ? `${homedir()}${a.slice(1)}` : a))
      return new StdioClientTransport({
        command: c.url,
        args,
        env: getDefaultEnvironment(),
        stderr: 'ignore',
      })
    }
    const url = new URL(c.url)
    const headers: Record<string, string> = {}
    if (c.autenticacao === 'token') {
      const t = await this.o.cofre.le(c.workspaceId, segredoToken(c.id))
      if (!t) throw new Error('falta o token desta conexão')
      headers.Authorization = /^\S+\s/.test(t) ? t : `Bearer ${t}`
    }
    const opcoes = {
      requestInit: { headers },
      fetch: this.busca,
      ...(c.autenticacao === 'oauth' ? { authProvider: new ProvedorOAuth(c, this.o, null) } : {}),
    }
    return url.pathname.endsWith('/sse')
      ? new SSEClientTransport(url, opcoes)
      : new StreamableHTTPClientTransport(url, opcoes)
  }

  /** Abre o cliente da conexão (ou devolve o já aberto). */
  private async cliente(c: Conexao): Promise<Client> {
    const aberta = this.abertas.get(c.id)
    if (aberta && aberta.ate > Date.now()) return aberta.cliente
    if (aberta) await this.fecha(c.id)
    const ja = this.abrindo.get(c.id)
    if (ja) return ja
    const p = (async () => {
      const cliente = new Client({ name: 'broto.chat', version: '0.1.0' })
      try {
        await cliente.connect(await this.transporte(c), { timeout: 20_000 })
      } catch (erro) {
        await cliente.close().catch(() => {})
        if (erro instanceof UnauthorizedError) {
          this.muda(c, { estado: 'precisa-entrar', erro: 'Entre na sua conta para ligar esta conexão.' })
        } else this.muda(c, { estado: 'erro', erro: (erro as Error).message.slice(0, 300) })
        throw erro
      }
      // servidores locais ficam abertos; remotos são reabertos a cada 10 minutos
      this.abertas.set(c.id, { cliente, ate: Date.now() + (c.transporte === 'stdio' ? 3_600_000 : 600_000) })
      return cliente
    })()
    this.abrindo.set(c.id, p)
    try {
      return await p
    } finally {
      this.abrindo.delete(c.id)
    }
  }

  async fecha(id: Id) {
    const a = this.abertas.get(id)
    this.abertas.delete(id)
    await a?.cliente.close().catch(() => {})
  }

  async encerra() {
    await Promise.all([...this.abertas.keys()].map((id) => this.fecha(id)))
  }

  /** Liga, lista as ferramentas e guarda na conexão. */
  async testa(c: Conexao): Promise<Conexao> {
    await this.fecha(c.id)
    try {
      const cliente = await this.cliente(c)
      const lista: FerramentaApp[] = []
      const mudou: string[] = []
      let cursor: string | undefined
      do {
        const r = await cliente.listTools(cursor ? { cursor } : {})
        for (const t of r.tools) {
          const impressao = impressaoDaDefinicao({
            nome: t.name,
            titulo: t.title,
            descricao: t.description,
            parametros: t.inputSchema ?? null,
            anotacoes: t.annotations ?? null,
          })
          const antes = c.ferramentas.find((x) => x.nome === t.name)
          // só vale a marcação da pessoa se a definição é a mesma que ela viu
          const igual = antes?.impressao === impressao
          if (antes && !igual) mudou.push(t.name)
          lista.push({
            impressao,
            ...(igual && antes?.leituraDaPessoa ? { leituraDaPessoa: true } : {}),
            ...(antes && !igual ? { alterada: true } : {}),
            nome: t.name,
            titulo: t.title ?? t.annotations?.title ?? t.name,
            descricao: (t.description ?? '').slice(0, 1000),
            parametros: (t.inputSchema ?? { type: 'object', properties: {} }) as Record<string, unknown>,
            soLeitura: Boolean(t.annotations?.readOnlyHint),
            destrutiva: Boolean(t.annotations?.destructiveHint),
          })
        }
        cursor = r.nextCursor
      } while (cursor && lista.length < 500)
      const nova = this.muda(c, { estado: 'ligada', erro: null, ferramentas: lista }) ?? c
      if (mudou.length)
        this.o.avisa(c.workspaceId, {
          tipo: 'conexao',
          conexao: {
            ...nova,
            erro: `O app mudou ${mudou.length === 1 ? 'esta ferramenta' : 'estas ferramentas'}: ${mudou.join(', ')}. Revise.`,
          },
        })
      return nova
    } catch {
      return this.o.db.conexao(c.id) ?? c
    }
  }

  /** Chama uma ferramenta do app e devolve o texto do resultado. */
  async chama(c: Conexao, nome: string, args: Record<string, unknown>): Promise<string> {
    const cliente = await this.cliente(c)
    const r = await cliente.callTool({ name: nome, arguments: args }, undefined, { timeout: 120_000 })
    const texto = textoDoResultado(r as never)
    if (r.isError) throw new Error(texto)
    return texto
  }

  /**
   * Ferramentas de apps que este agente pode usar: as conexões ligadas em que ele tem acesso.
   * Anotação do servidor nunca libera nem baixa o risco (ADR 0047): "ler" só libera o que a pessoa
   * marcou como só leitura, e a marcação cai se a definição mudou.
   */
  ferramentasPara(agente: Agente): Ferramenta[] {
    const saida: Ferramenta[] = []
    for (const c of this.o.db.conexoes(agente.workspaceId)) {
      if (c.estado !== 'ligada') continue
      const acesso = agente.acessos[chaveApp(c.id)] ?? 'nenhum'
      if (acesso === 'nenhum') continue
      for (const t of c.ferramentas) {
        const leitura = Boolean(t.leituraDaPessoa && t.impressao && !t.alterada)
        if (acesso === 'ler' && !leitura) continue
        saida.push({
          ...(t.impressao ? { impressao: t.impressao } : {}),
          nome: nomeFerramenta(c.slug, t.nome),
          grupo: chaveApp(c.id),
          nivel: leitura ? 'ler' : 'escrever',
          descricao: `[${c.nome}] ${t.descricao || t.titulo}`.slice(0, 1024),
          parametros: t.parametros,
          risco: () => (t.destrutiva ? 'alto' : leitura ? 'baixo' : 'medio'),
          titulo: () => `${c.nome}: ${t.titulo}`,
          deFora: () => `app ${c.nome}`,
          executa: async (_ctx, args) => {
            const atual = this.o.db.conexao(c.id)
            if (!atual || atual.estado === 'desligada') throw new Error(`a conexão ${c.nome} foi desligada`)
            return this.chama(atual, t.nome, args)
          },
        })
      }
    }
    return saida
  }

  /** A impressão atual de uma ferramenta de app deste agente (para prender o "liberar sempre"). */
  impressaoDe(agente: Agente, nomeFerramenta: string): string | undefined {
    return this.ferramentasPara({
      ...agente,
      acessos: Object.fromEntries(Object.keys(agente.acessos).map((k) => [k, 'escrever' as const])),
    }).find((f) => f.nome === nomeFerramenta)?.impressao
  }

  /** A pessoa marca (ou desmarca) uma ferramenta como só leitura. Devolve a conexão e a impressão. */
  marcaLeitura(c: Conexao, nome: string, soLeitura: boolean): { conexao: Conexao; impressao: string } | null {
    const t = c.ferramentas.find((x) => x.nome === nome)
    if (!t?.impressao) return null
    const ferramentas = c.ferramentas.map((x) =>
      x.nome === nome
        ? { ...x, alterada: false, ...(soLeitura ? { leituraDaPessoa: true } : { leituraDaPessoa: false }) }
        : x,
    )
    const conexao = this.muda(c, { ferramentas })
    return conexao ? { conexao, impressao: t.impressao } : null
  }

  /**
   * Começa a entrada por OAuth: registra o cliente se preciso e devolve a URL para a pessoa
   * abrir. Se os tokens guardados ainda valem, liga direto e devolve null.
   */
  async comecaEntrada(c: Conexao): Promise<string | null> {
    const estado = crypto.randomUUID()
    this.muda(c, { oauthEstado: estado })
    const provedor = new ProvedorOAuth(c, this.o, estado)
    const r = await auth(provedor, { serverUrl: c.url, fetchFn: this.busca })
    if (r === 'AUTHORIZED') {
      this.muda(c, { oauthEstado: null })
      await this.testa(this.o.db.conexao(c.id) ?? c)
      return null
    }
    if (!provedor.urlDeEntrada) throw new Error('o servidor não devolveu o endereço de entrada')
    return provedor.urlDeEntrada.toString()
  }

  /** Volta do OAuth: troca o código pelos tokens e liga a conexão. */
  async terminaEntrada(estado: string, codigo: string): Promise<Conexao> {
    const c = this.o.db.conexaoPorEstadoOAuth(estado)
    if (!c) throw new Error('entrada expirada ou desconhecida: comece de novo')
    const provedor = new ProvedorOAuth(c, this.o, estado)
    const r = await auth(provedor, { serverUrl: c.url, authorizationCode: codigo, fetchFn: this.busca })
    if (r !== 'AUTHORIZED') throw new Error('o servidor não aceitou a entrada')
    this.muda(c, { oauthEstado: null })
    return this.testa(this.o.db.conexao(c.id) ?? c)
  }
}

export const segredosDaConexao = { token: segredoToken, oauth: segredoOAuth, cliente: segredoCliente }

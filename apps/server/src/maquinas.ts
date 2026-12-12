import { join, resolve } from 'node:path'
import type { Banco } from '@broto/db'
import type {
  Aviso,
  DaMaquina,
  DoServidor,
  EstadoTela,
  Id,
  Maquina,
  Ordem,
  OrdemRegistrada,
  RespostaExec,
  RespostaTela,
} from '@broto/tipos'
import type { Server, ServerWebSocket, Subprocess } from 'bun'
import { COOKIE } from './auth'

/** Uma linha legível da ordem, sem o que foi digitado (pode ser senha) nem o comando inteiro. */
function resumoDaOrdem(o: Ordem): string {
  switch (o.tipo) {
    case 'exec':
      return `Rodou: ${o.comando.split('\n')[0]?.slice(0, 80) ?? ''}`
    case 'mouse':
      return o.acao === 'rolar'
        ? `Rolou ${o.direcao ?? 'para baixo'}`
        : `${o.acao === 'mover' ? 'Moveu o mouse' : o.acao === 'arrastar' ? 'Arrastou' : 'Clicou'}${o.x !== undefined ? ` em ${o.x},${o.y}` : ''}`
    case 'teclado':
      return o.teclas ? `Apertou ${o.teclas}` : `Digitou ${o.texto?.length ?? 0} caracteres`
    case 'navegador':
      return `Abriu ${o.url.replace(/^https?:\/\//, '').slice(0, 80)}`
    case 'pagina':
      return o.acao === 'ler'
        ? 'Leu a página'
        : o.acao === 'clicar'
          ? `Clicou em "${o.alvo.slice(0, 40)}"`
          : `Preencheu "${o.alvo.slice(0, 40)}"`
    case 'desliga-tela':
      return 'Desligou a tela'
    case 'reinicia':
      return 'Reiniciou'
    default:
      return o.tipo
  }
}

const hash = (t: string) => new Bun.CryptoHasher('sha256').update(t).digest('hex')
// prefixo fixo: nunca começa com hífen (parece opção na linha de comando) e é fácil de reconhecer
export const novoToken = () =>
  `bm_${Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url')}`
export const hashToken = hash

type Dados =
  | { tipo: 'canal'; maquinaId: Id }
  | { tipo: 'tela-maquina'; sessao: string }
  | { tipo: 'tela-pessoa'; sessao: string }

interface Sessao {
  maquinaId: Id
  workspaceId: Id
  agenteId: Id
  pessoaId: Id
  somenteVer: boolean
  pessoa: ServerWebSocket<Dados> | null
  maquina: ServerWebSocket<Dados> | null
  /** o que chegou de um lado antes do outro abrir */
  fila: (string | Buffer)[]
}

interface Ligada {
  ws: ServerWebSocket<Dados>
  pendentes: Map<string, { ok: (v: unknown) => void; falha: (e: Error) => void; relogio: Timer }>
}

export interface OpcoesMaquinas {
  db: Banco
  avisa: (ws: Id, a: Aviso) => void
  /** endereço que a máquina usa para falar com este servidor */
  enderecoInterno: () => string
  dataDir: string
  /** o programa da máquina já compilado (app de computador, VPS); sem ele, o código do repositório */
  programaMaquina?: string | undefined
  /** o Origin de quem abre a tela pelo navegador é do próprio broto? (sem ele, tudo passa) */
  origemPermitida?: (origem: string, host: string | null) => boolean
}

/**
 * A central das máquinas: guarda quem está ligado, manda ordens e espera a resposta, e liga quem
 * assiste uma tela ao VNC da máquina (as duas pontas falam com o servidor, nunca entre si).
 */
/** O que a máquina devolve para a ordem uso-tela. */
export interface UsosMaquina {
  ultimo: { conversaId: string | null; agenteId: string; em: number; acoes: number } | null
  recentes: { conversaId: string | null; agenteId: string; em: number; acoes: number }[]
}

export class CentralMaquinas {
  private ligadas = new Map<Id, Ligada>()
  private sessoes = new Map<string, Sessao>()
  /** quem assumiu a tela de um agente: chave maquina:agente */
  private assumidas = new Map<string, Id>()
  private filhas = new Map<Id, Subprocess>()
  private seq = 0

  constructor(private o: OpcoesMaquinas) {}

  ligada(id: Id) {
    return this.ligadas.has(id)
  }

  /** As últimas ordens de cada máquina (em memória), para o registro e o "o que fez na tela". */
  private registros = new Map<Id, OrdemRegistrada[]>()

  registro(maquinaId: Id): OrdemRegistrada[] {
    return [...(this.registros.get(maquinaId) ?? [])].reverse()
  }

  private registra(maquinaId: Id, r: OrdemRegistrada) {
    const l = this.registros.get(maquinaId) ?? []
    l.push(r)
    if (l.length > 200) l.splice(0, l.length - 200)
    this.registros.set(maquinaId, l)
  }

  /** Manda uma ordem e espera a resposta (ou o tempo acabar). */
  pede<T = unknown>(maquinaId: Id, ordem: Ordem, ms = 130_000): Promise<T> {
    const l = this.ligadas.get(maquinaId)
    if (!l) return Promise.reject(new Error('a máquina deste agente está desligada'))
    const id = `o${++this.seq}`
    const inicio = Date.now()
    const anota = (ok: boolean, erro: string | null) => {
      // a foto da tela e a saúde não entram: são leituras frequentes, não ações
      if (ordem.tipo === 'tela' || ordem.tipo === 'saude') return
      this.registra(maquinaId, {
        em: inicio,
        agenteId: 'agente' in ordem ? ordem.agente : null,
        tipo: ordem.tipo,
        resumo: resumoDaOrdem(ordem),
        ok,
        erro,
        ms: Date.now() - inicio,
      })
    }
    this.avisaUso(maquinaId, ordem)
    return new Promise<T>((ok, falha) => {
      const relogio = setTimeout(() => {
        l.pendentes.delete(id)
        anota(false, 'não respondeu a tempo')
        falha(new Error('a máquina não respondeu a tempo'))
      }, ms)
      l.pendentes.set(id, {
        ok: (v) => {
          anota(true, null)
          ;(ok as (v: unknown) => void)(v)
        },
        falha: (e) => {
          anota(false, e.message.slice(0, 200))
          falha(e)
        },
        relogio,
      })
      const m: DoServidor = { t: 'pede', id, ordem }
      l.ws.send(JSON.stringify(m))
    })
  }

  /** Quem usou a tela do agente: o último uso e os da janela de 120 s (dados da máquina). */
  usoDaTela(maquinaId: Id, agente: Id) {
    return this.pede<UsosMaquina>(maquinaId, { tipo: 'uso-tela', agente }, 10_000)
  }

  /** conversa do último uso avisado, por tela: o aviso sai quando muda a conversa ou o agente */
  private usoAvisado = new Map<string, { conversa: string | null; em: number }>()

  private avisaUso(maquinaId: Id, o: Ordem) {
    if (!('agente' in o) || !['tela', 'mouse', 'teclado', 'navegador', 'pagina'].includes(o.tipo)) return
    const conversa = 'conversa' in o ? (o.conversa ?? null) : null
    const chave = `${maquinaId}:${o.agente}`
    const agora = Date.now()
    const ant = this.usoAvisado.get(chave)
    // a foto da tela é leitura frequente: só avisa se mudou a conversa ou passou a janela
    if (ant && ant.conversa === conversa && agora - ant.em < 120_000) return
    this.usoAvisado.set(chave, { conversa, em: agora })
    const m = this.o.db.maquina(maquinaId)
    if (m) this.o.avisa(m.workspaceId, { tipo: 'tela_uso', maquinaId, agenteId: o.agente, em: agora })
  }

  exec(maquinaId: Id, o: Omit<Extract<Ordem, { tipo: 'exec' }>, 'tipo'>) {
    return this.pede<RespostaExec>(maquinaId, { tipo: 'exec', ...o }, ((o.segundos ?? 120) + 10) * 1000)
  }

  tela(maquinaId: Id, agente: Id) {
    return this.pede<RespostaTela>(maquinaId, { tipo: 'tela', agente }, 30_000)
  }

  /** Quem assumiu a tela do agente (uma pessoa), ou null se é o agente quem usa. */
  assumidaPor(maquinaId: Id, agenteId: Id) {
    return this.assumidas.get(`${maquinaId}:${agenteId}`) ?? null
  }

  estadoTela(maquinaId: Id, agenteId: Id): EstadoTela {
    const assistindo = [...this.sessoes.values()].filter(
      (s) => s.maquinaId === maquinaId && s.agenteId === agenteId && s.pessoa,
    ).length
    return { maquinaId, agenteId, assumidaPor: this.assumidaPor(maquinaId, agenteId), assistindo }
  }

  private avisaTela(s: Sessao) {
    this.o.avisa(s.workspaceId, { tipo: 'tela', tela: this.estadoTela(s.maquinaId, s.agenteId) })
  }

  /** Atende os WebSockets das máquinas e de quem assiste; devolve true se cuidou do pedido. */
  upgrade(req: Request, server: Server<Dados>): boolean {
    const url = new URL(req.url)
    if (url.pathname === '/api/maquina/canal') {
      const m = this.o.db.maquinaPorToken(hash(url.searchParams.get('token') ?? ''))
      if (!m) {
        // aceita e fecha com código próprio, para a máquina saber que não adianta insistir
        return server.upgrade(req, { data: { tipo: 'canal', maquinaId: '' } })
      }
      return server.upgrade(req, { data: { tipo: 'canal', maquinaId: m.id } })
    }
    if (url.pathname === '/api/maquina/tela') {
      const sessao = url.searchParams.get('sessao') ?? ''
      const s = this.sessoes.get(sessao)
      const m = this.o.db.maquinaPorToken(hash(url.searchParams.get('token') ?? ''))
      if (!s || !m || m.id !== s.maquinaId) return false
      return server.upgrade(req, { data: { tipo: 'tela-maquina', sessao } })
    }
    const p = url.pathname.match(/^\/api\/w\/([^/]+)\/maquinas\/([^/]+)\/tela\/([^/]+)$/)
    if (p) {
      // o navegador manda o cookie para qualquer site: sem conferir o Origin, uma página de fora assistiria a tela
      const origem = req.headers.get('origin')
      if (origem && this.o.origemPermitida && !this.o.origemPermitida(origem, req.headers.get('host')))
        return false
      const [, ws = '', maquinaId = '', agenteId = ''] = p
      const token = (req.headers.get('cookie') ?? '')
        .split(/;\s*/)
        .find((c) => c.startsWith(`${COOKIE}=`))
        ?.slice(COOKIE.length + 1)
      const pessoa = token ? this.o.db.pessoaDaSessao(hash(decodeURIComponent(token))) : null
      const m = this.o.db.maquina(maquinaId)
      const agente = this.o.db.agente(agenteId)
      if (!pessoa || !this.o.db.cargo(ws, pessoa.id) || m?.workspaceId !== ws || agente?.workspaceId !== ws)
        return false
      const l = this.ligadas.get(maquinaId)
      if (!l) return false
      const somenteVer = url.searchParams.get('modo') !== 'assumir'
      const sessao = `s${++this.seq}${Math.random().toString(36).slice(2, 8)}`
      this.sessoes.set(sessao, {
        maquinaId,
        workspaceId: ws,
        agenteId,
        pessoaId: pessoa.id,
        somenteVer,
        pessoa: null,
        maquina: null,
        fila: [],
      })
      const ok = server.upgrade(req, { data: { tipo: 'tela-pessoa', sessao } })
      if (!ok) this.sessoes.delete(sessao)
      return ok
    }
    return false
  }

  readonly websocket = {
    open: (ws: ServerWebSocket<Dados>) => {
      const d = ws.data
      if (d.tipo === 'canal') {
        if (!d.maquinaId) return ws.close(4001, 'token recusado')
        const antiga = this.ligadas.get(d.maquinaId)
        if (antiga) antiga.ws.close(4000, 'outra conexão desta máquina')
        this.ligadas.set(d.maquinaId, { ws, pendentes: new Map() })
        return
      }
      const s = this.sessoes.get(d.sessao)
      if (!s) return ws.close()
      if (d.tipo === 'tela-pessoa') {
        s.pessoa = ws
        if (!s.somenteVer) {
          this.assumidas.set(`${s.maquinaId}:${s.agenteId}`, s.pessoaId)
          this.o.db.registra({
            workspaceId: s.workspaceId,
            tipo: 'tela.assumida',
            atorTipo: 'pessoa',
            atorId: s.pessoaId,
            resumo: 'Assumiu a tela de um agente',
            dados: { maquinaId: s.maquinaId, agenteId: s.agenteId },
          })
          this.o.avisa(s.workspaceId, {
            tipo: 'tela_uso',
            maquinaId: s.maquinaId,
            agenteId: s.agenteId,
            em: Date.now(),
          })
        }
        const l = this.ligadas.get(s.maquinaId)
        const m: DoServidor = {
          t: 'abre-tela',
          sessao: d.sessao,
          agente: s.agenteId,
          somenteVer: s.somenteVer,
        }
        l?.ws.send(JSON.stringify(m))
        this.avisaTela(s)
      } else {
        s.maquina = ws
        for (const x of s.fila.splice(0)) ws.send(x)
      }
    },
    message: (ws: ServerWebSocket<Dados>, msg: string | Buffer) => {
      const d = ws.data
      if (d.tipo === 'canal') return this.daMaquina(d.maquinaId, msg)
      const s = this.sessoes.get(d.sessao)
      if (!s) return
      const outro = d.tipo === 'tela-pessoa' ? s.maquina : s.pessoa
      if (outro) outro.send(msg)
      else if (d.tipo === 'tela-pessoa') s.fila.push(msg)
    },
    close: (ws: ServerWebSocket<Dados>) => {
      const d = ws.data
      if (d.tipo === 'canal') {
        const l = this.ligadas.get(d.maquinaId)
        if (l?.ws !== ws) return
        this.ligadas.delete(d.maquinaId)
        for (const p of l.pendentes.values()) {
          clearTimeout(p.relogio)
          p.falha(new Error('a máquina desligou no meio do trabalho'))
        }
        const m = this.o.db.atualizaMaquina(d.maquinaId, { estado: 'desligada', ultimoSinal: Date.now() })
        if (m) {
          this.o.avisa(m.workspaceId, { tipo: 'maquina', maquina: m })
          this.o.db.registra({
            workspaceId: m.workspaceId,
            tipo: 'maquina.desligou',
            atorTipo: 'sistema',
            atorId: null,
            resumo: `${m.nome} desligou`,
            dados: { maquinaId: m.id },
          })
        }
        return
      }
      this.encerraSessao(d.sessao)
    },
  }

  private encerraSessao(sessao: string) {
    const s = this.sessoes.get(sessao)
    if (!s) return
    this.sessoes.delete(sessao)
    s.pessoa?.close()
    s.maquina?.close()
    const chave = `${s.maquinaId}:${s.agenteId}`
    if (!s.somenteVer && this.assumidas.get(chave) === s.pessoaId) this.assumidas.delete(chave)
    const m: DoServidor = { t: 'fecha-tela', sessao }
    this.ligadas.get(s.maquinaId)?.ws.send(JSON.stringify(m))
    this.avisaTela(s)
  }

  private daMaquina(maquinaId: Id, bruto: string | Buffer) {
    let m: DaMaquina
    try {
      m = JSON.parse(String(bruto)) as DaMaquina
    } catch {
      return
    }
    if (m.t === 'ola') {
      const mq = this.o.db.atualizaMaquina(maquinaId, {
        estado: 'ligada',
        sistema: m.sistema,
        ultimoSinal: Date.now(),
        erro: null,
      })
      if (mq) {
        this.o.avisa(mq.workspaceId, { tipo: 'maquina', maquina: mq })
        this.o.db.registra({
          workspaceId: mq.workspaceId,
          tipo: 'maquina.ligou',
          atorTipo: 'sistema',
          atorId: null,
          resumo: `${mq.nome} ligou (${m.sistema.host}, versão ${m.sistema.versao})`,
          dados: { maquinaId: mq.id },
        })
      }
    } else if (m.t === 'resposta') {
      const l = this.ligadas.get(maquinaId)
      const p = l?.pendentes.get(m.id)
      if (!p || !l) return
      l.pendentes.delete(m.id)
      clearTimeout(p.relogio)
      if (m.ok) p.ok(m.dados)
      else p.falha(new Error(m.erro ?? 'a máquina não conseguiu'))
    } else if (m.t === 'tela-fechou') this.encerraSessao(m.sessao)
  }

  /**
   * "Neste servidor": o próprio servidor roda o programa da máquina ao lado dele. Bom para o
   * computador pessoal e para uma VPS: sem instalar nada a mais.
   */
  ligaNoServidor(m: Maquina, token: string) {
    this.filhas.get(m.id)?.kill()
    const { cmd, env } = this.comandoNoServidor(m, token)
    // herda o ambiente do servidor (PATH, HOME) e soma o token; não é leitura de configuração
    const filha = Bun.spawn(cmd, { stdout: 'inherit', stderr: 'inherit', env: { ...Bun.env, ...env } })
    this.filhas.set(m.id, filha)
    return filha
  }

  /**
   * O comando da máquina "neste servidor". O token vai pelo ambiente (BROTO_TOKEN), nunca nos
   * argumentos: argumento aparece para qualquer usuário do servidor no `ps` (#550).
   */
  comandoNoServidor(m: Maquina, token: string): { cmd: string[]; env: Record<string, string> } {
    const raiz = join(resolve(this.o.dataDir), 'maquinas', m.id)
    const args = ['--servidor', this.o.enderecoInterno(), '--raiz', raiz]
    const cmd = this.o.programaMaquina
      ? [this.o.programaMaquina, ...args]
      : [process.execPath, resolve(import.meta.dir, '../../maquina/src/main.ts'), ...args]
    return { cmd, env: { BROTO_TOKEN: token } }
  }

  /** "Docker neste servidor": um contêiner por máquina, com tela e navegador (imagem broto-maquina). */
  async ligaNoDocker(m: Maquina, token: string) {
    const tem = Bun.spawnSync(['docker', 'image', 'inspect', 'broto-maquina'], {
      stdout: 'ignore',
      stderr: 'ignore',
    })
    if (tem.exitCode !== 0)
      throw new Error(
        'falta a imagem broto-maquina: rode "docker build -f apps/maquina/Dockerfile -t broto-maquina ." na pasta do projeto',
      )
    const endereco = this.o.enderecoInterno().replace('localhost', 'host.docker.internal')
    // `-e BROTO_TOKEN` sem valor: o docker copia do próprio ambiente, e o token fica fora do `ps` (#550)
    const p = Bun.spawnSync(
      [
        'docker',
        'run',
        '-d',
        '--name',
        `broto-maquina-${m.id}`,
        '--add-host',
        'host.docker.internal:host-gateway',
        '--shm-size',
        '1g',
        '-e',
        `BROTO_SERVIDOR=${endereco}`,
        '-e',
        'BROTO_TOKEN',
        '-v',
        `broto-maquina-${m.id}:/dados`,
        '--restart',
        'unless-stopped',
        'broto-maquina',
      ],
      { env: { ...Bun.env, BROTO_TOKEN: token } },
    )
    if (p.exitCode !== 0) throw new Error(`o Docker recusou: ${p.stderr.toString().slice(0, 300)}`)
  }

  /** Tira a máquina: avisa quem estiver ligado e para o que este servidor tiver ligado. */
  remove(m: Maquina) {
    const l = this.ligadas.get(m.id)
    if (l) {
      const tchau: DoServidor = { t: 'tchau', motivo: 'removida' }
      l.ws.send(JSON.stringify(tchau))
      l.ws.close(4001, 'removida')
    }
    this.filhas.get(m.id)?.kill()
    this.filhas.delete(m.id)
    if (m.tipo === 'docker') Bun.spawnSync(['docker', 'rm', '-f', `broto-maquina-${m.id}`])
  }

  encerra() {
    for (const f of this.filhas.values()) f.kill()
    for (const l of this.ligadas.values()) l.ws.close()
  }
}

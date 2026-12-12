import { randomBytes } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { hostname } from 'node:os'
import type { Banco } from '@broto/db'
import {
  type Agente,
  type Aprovacao,
  type Aviso,
  acessoEfetivo,
  type Conversa,
  custo,
  DELEGACAO_ABERTA,
  type Delegacao,
  decide,
  descreveErro,
  type EventoEntrada,
  type Execucao,
  ehIrreversivel,
  type Id,
  type Idioma,
  type ItemPlano,
  inicioDoMes,
  type LugarDecisao,
  leVerificacao,
  limiteDe,
  MAX_BLOQUEIOS,
  MAX_BLOQUEIOS_SEGUIDOS,
  MAX_VOLTAS_TAREFA,
  type Memoria,
  type MetodoDecisao,
  mesmaLembranca,
  NOME_CAMPO,
  type Ordem,
  type Parte,
  type Passo,
  type Provedor as ProvedorId,
  type Rotina,
  SEGURAR_MIN_MS,
  SISTEMA_VERIFICADOR,
  sugereNomes,
  type Veredito,
  type Verificacao,
  verificaPorRegras,
  type Workspace,
} from '@broto/tipos'

/**
 * Como os agentes escrevem e agem na conversa. Vem dos problemas vistos de verdade: plano
 * repetido a cada mensagem, pergunta depois de a pessoa já ter decidido, travessão em toda frase,
 * desculpa inventada ("a ação não está ligada, veja em Configurações") e espiar pastas da pessoa.
 */
const COMO_ESCREVER = [
  'Como escrever: frases curtas e diretas, como uma colega de trabalho. Sem travessão (—): use ponto ou vírgula. Sem negrito em toda linha, sem listas para uma coisa só.',
  'Quando a pessoa já decidiu, faça. Não repita o plano que já mostrou nem peça a mesma confirmação de novo.',
  'Pergunte só o que bloqueia e não tem um padrão razoável: no máximo uma pergunta por mensagem.',
  'Se faltar uma ferramenta ou permissão, diga exatamente qual e o que a pessoa pode fazer. Nunca invente um menu ou um ajuste que você não viu.',
  'Não olhe pastas da pessoa fora da sua sem ela pedir, e não cite projetos que viu de passagem.',
].join('\n')

const IDIOMA_RESPOSTA: Record<Idioma, string> = {
  'pt-BR': 'Responda em português do Brasil.',
  en: 'Answer in English.',
  es: 'Responde en español.',
}

import { proxima } from '@broto/tipos/cron'
import type { Apps } from './apps'
import {
  BUSCAR_FERRAMENTAS,
  busca,
  definicaoBusca,
  LIMITE_PADRAO,
  liberadasDe,
  registroDaBusca,
  semReferenciasOrfas,
  separa,
  textoDaBusca,
} from './buscaFerramentas'
import { envelope, REGRA_ENVELOPE } from './conteudoDeFora'
import {
  CURAR_A_CADA_MS,
  CURAR_A_PARTIR,
  leAvaliacao,
  leCuradoria,
  pedidoAvaliacao,
  SISTEMA_AVALIADOR,
  SISTEMA_CURADORIA,
} from './curadoria'
import { aplicaReducoes } from './escopo'
import {
  acaoDe,
  type Contexto,
  camadasDe,
  DA_MAQUINA,
  disponiveis,
  type Ferramenta,
  type PedidoDelegacao,
  pastaDoAgente,
  type Saida,
} from './ferramentas'
import type { GanchosGestao } from './gestao'
import {
  aliviaImagens,
  type Chamada,
  type Provedor,
  type Resposta,
  type Resultado,
  type Turno,
} from './historico'
import type { Embeddings } from './indiceMemoria'
import { comLimite } from './limite'
import {
  DOBRA_A_PARTIR,
  depoisDo,
  formata,
  JANELA,
  janela,
  type LinhaConversa,
  pedidoResumo,
  resumoExtrativo,
  SISTEMA_RESUMO,
} from './memoria'
import { EmbeddingsOllama, enderecoLocal, MemoriaVetorial, MODELO_EMBEDDING_PADRAO } from './memoriaVetorial'
import { anthropic } from './provedores/anthropic'
import { claudeCode } from './provedores/claudeCode'
import { demo } from './provedores/demo'
import { openai } from './provedores/openai'
import { comRepeticao, POLITICA_PADRAO, type PoliticaRepete } from './repete'
import { lerContextoLocal, orcamentoDeContexto } from './runtimesLocais'

export interface OpcoesMotor {
  db: Banco
  dataDir: string
  /** empurra um aviso para quem está olhando o workspace */
  avisa: (workspaceId: Id, aviso: Aviso) => void
  /** chave de um provedor: do workspace (cifrada no banco) ou do ambiente */
  chave: (workspaceId: Id, nome: string) => string | undefined
  ollamaUrl: string
  claudeBin: string
  openaiBase?: string | undefined
  /** quanto uma chamada ao provedor pode levar (padrão 30 min; o Claude Code trabalha longo) */
  tempoProvedorMs?: number
  /** repetição com recuo em erro transitório do provedor (padrão: 2 repetições, 1 s, teto 30 s) */
  repeticao?: PoliticaRepete
  /** espera da repetição (testes) */
  dorme?: (ms: number, sinal?: AbortSignal) => Promise<void>
  /** acima de quantas ferramentas as dos conectores ficam adiadas e vão pela busca (0 desliga; padrão 60) */
  limiteFerramentas?: number
  /** quanto uma ferramenta pode levar (padrão 10 min) */
  tempoFerramentaMs?: number
  /** busca por similaridade na memória (modelo de embedding local); sem isso, só busca textual */
  embeddings?: { modelo?: string; fabrica?: (url: string, modelo: string) => Embeddings }
  /** troca o provedor (testes) */
  provedorDe?: (agente: Agente) => Provedor
  /** conexões com apps (MCP); sem elas, só as ferramentas do broto */
  apps?: Apps
  /** execuções ao mesmo tempo, em agentes diferentes */
  paralelas?: number
  /** execuções de modelo local ao mesmo tempo (padrão 2) */
  paralelasLocais?: number
  /** voltas de ferramenta por execução antes de desistir */
  maxVoltas?: number
  /** as máquinas onde os agentes trabalham (tela, navegador, comandos) */
  maquinas?: MaquinasDoMotor
  /** o valor de um item do cofre, decifrado na hora de usar */
  cofre?: (itemId: Id) => Promise<string | null>
  /** o que a gestão do braço direito faz fora do banco */
  ganchos?: GanchosGestao
  /**
   * endereço deste servidor visto daqui (http://localhost:PORT): os provedores que rodam um
   * programa próprio (Claude Code) usam as ferramentas do broto por ele, pela ponte MCP
   */
  enderecoPonte?: () => string
  /** quem é este processo para o lease das execuções (padrão: máquina, pid e um sorteio) */
  workerId?: string
  /** quanto tempo uma execução fica presa a este processo sem renovar (padrão 60 s) */
  leaseMs?: number
  /** limites dos comandos que o agente roda (padrão: 60 s e 256 KB de saída) */
  comandos?: { segundos: number; maxSaidaKb: number }
  /** espera antes de consumir mensagens, para juntar as que chegam em sequência (padrão 800 ms) */
  juntaMs?: number
}

/** O que acorda um agente, do jeito que chega na caixa de entrada. */
export type NovoEvento = Parameters<Banco['criaEvento']>[0]

/** O que o motor precisa da central de máquinas do servidor. */
export interface MaquinasDoMotor {
  ligada(maquinaId: Id): boolean
  pede<T = unknown>(maquinaId: Id, ordem: Ordem, ms?: number): Promise<T>
  assumidaPor(maquinaId: Id, agenteId: Id): Id | null
}

const agora = () => Date.now()
/** Resposta de rotina que não tem nada a dizer: a execução termina sem postar. */
export const SILENCIO = '[[silencio]]'
const MAX_TENTATIVAS = 3
/** Erros que passam sozinhos: limite de uso, sobrecarga, rede, provedor fora do ar. */
const TEMPORARIO =
  /\b(429|500|502|503|504|529)\b|rate.?limit|overload|timed? ?out|ECONNRESET|ETIMEDOUT|ECONNREFUSED|fetch failed|socket hang up|temporar|unavailable|indispon/i
const MAX_PROFUNDIDADE = 4
const MAX_ABERTAS = 6

/** As ferramentas de uma execução abertas pela ponte MCP (para o Claude Code). */
export interface PonteDaExecucao {
  execucaoId: Id
  ferramentas: { nome: string; descricao: string; parametros: Record<string, unknown> }[]
  chama: (
    nome: string,
    argumentos: Record<string, unknown>,
  ) => Promise<{ texto: string; imagem?: string; erro?: boolean }>
}

/** A decisão não vale (ex.: ação que não volta aprovada sem segurar). */
export class ErroDecisao extends Error {}

/** Como o time está agora: nada rodando, rodando, ou parando (já mandado parar, ainda encerrando). */
export type EstadoDoTime = 'ocioso' | 'trabalhando' | 'parando'

export interface SituacaoDoTime {
  estado: EstadoDoTime
  /** execuções abertas (na fila, rodando ou esperando) que "parar tudo" vai parar */
  abertas: number
  /** agentes com execução aberta, sem repetir */
  agentes: Id[]
}

/** Resultado de pedir para parar tudo: sem confirmar, só diz o que seria parado. */
export type ResultadoParada =
  | { confirmou: false; situacao: SituacaoDoTime }
  | { confirmou: true; paradas: Id[]; situacao: SituacaoDoTime }

export class Motor {
  /** a impressão da definição de app que a pessoa viu no cartão (só em memória; sem ela, só desta vez) */
  private impressaoDoPedido = new Map<string, string>()

  /** A impressão da ferramenta de app no momento do pedido (#718). */
  impressaoDaAprovacao(aprovacaoId: Id): string | undefined {
    return this.impressaoDoPedido.get(aprovacaoId)
  }

  private readonly o: OpcoesMotor
  private readonly emCurso = new Map<Id, AbortController>()
  /** workspaces com "parar tudo" em andamento (até as execuções soltarem) */
  private readonly parandoWs = new Set<Id>()
  private relogio: ReturnType<typeof setInterval> | null = null
  private readonly resumindo = new Set<string>()
  private batimento: ReturnType<typeof setInterval> | null = null
  /** timers soltos (voltar a "parado", juntar mensagens): encerra() cancela todos */
  private readonly timers = new Set<ReturnType<typeof setTimeout>>()
  private encerrado = false
  /** identifica este processo no lease: outro servidor não pega o que está rodando aqui */
  readonly workerId: string
  private readonly leaseMs: number
  private readonly juntaMs: number
  /** execuções abertas para a ponte MCP: token → as ferramentas daquela execução */
  private readonly pontes = new Map<string, PonteDaExecucao>()

  constructor(o: OpcoesMotor) {
    this.o = o
    this.workerId = o.workerId ?? `${hostname()}:${process.pid}:${Math.random().toString(36).slice(2, 8)}`
    this.leaseMs = o.leaseMs ?? 60_000
    this.juntaMs = o.juntaMs ?? 800
  }

  private get db() {
    return this.o.db
  }

  /** A execução por trás de um token da ponte MCP (ou null, se já acabou ou o token é falso). */
  ponte(token: string): PonteDaExecucao | null {
    return this.pontes.get(token) ?? null
  }

  /** Espera uma pessoa decidir uma aprovação pedida pela ponte (até 30 min). */
  private async esperaDecisao(aprovacaoId: Id, sinal?: AbortSignal) {
    const fim = Date.now() + 30 * 60_000
    while (Date.now() < fim && !sinal?.aborted) {
      const ap = this.db.aprovacao(aprovacaoId)
      if (ap && ap.estado === 'expirada') return 'expirou'
      if (ap && ap.estado !== 'pendente') return ap.estado
      await new Promise((r) => setTimeout(r, 1000))
    }
    return 'expirou'
  }

  /** Avisa todos de um workspace. */
  private avisa(ws: Id, a: Aviso) {
    this.o.avisa(ws, a)
  }

  /** Põe na fila e acorda o processador. */
  enfileira(e?: Execucao) {
    if (e) this.avisa(e.workspaceId, { tipo: 'execucao', execucao: e })
    queueMicrotask(() => {
      if (this.encerrado) return
      try {
        this.processa()
      } catch (e) {
        console.error('[motor] falha ao processar a fila:', e instanceof Error ? e.message : e)
      }
    })
  }

  /**
   * Põe um evento na caixa de entrada do agente. Com chave, o mesmo evento não entra duas vezes
   * (webhook repetido, rotina vista por dois servidores). Mensagens esperam um pouco para que as
   * que chegam em sequência virem uma execução só.
   */
  recebe(d: NovoEvento) {
    const espera = d.tipo === 'mensagem' ? this.juntaMs : 0
    const r = this.db.criaEvento({ ...d, prontoEm: d.prontoEm ?? agora() + espera })
    if (r.novo) {
      if (espera) this.depois(espera + 5, () => this.enfileira())
      else this.enfileira()
    }
    return r
  }

  /**
   * Transforma eventos prontos em execuções: um lote por agente e lugar (conversa, fio, tarefa,
   * rotina). Agente com trabalho na fila ou rodando espera: o que chega no meio vai para a próxima
   * execução. Tudo numa transação, para dois servidores não pegarem o mesmo lote.
   */
  consomeEventos(t = agora()) {
    const criadas: Execucao[] = []
    this.db.transacao(() => {
      const prontos = this.db.eventosProntos(t)
      if (!prontos.length) return
      const ocupados = this.db.agentesOcupados()
      const lotes = new Map<string, EventoEntrada[]>()
      for (const ev of prontos) {
        if (ocupados.has(ev.agenteId)) continue
        const k = [ev.agenteId, ev.tipo, ev.conversaId, ev.threadId, ev.tarefaId, ev.rotinaId].join('|')
        lotes.set(k, [...(lotes.get(k) ?? []), ev])
      }
      const usados = new Set<Id>()
      for (const lote of lotes.values()) {
        const p = lote[0] as EventoEntrada
        // um lote por agente nesta volta: o resto fica para depois desta execução
        if (usados.has(p.agenteId)) continue
        const agente = this.db.agente(p.agenteId)
        if (!agente || agente.arquivado) {
          for (const ev of lote) this.db.descartaEvento(ev.id)
          continue
        }
        usados.add(p.agenteId)
        const ultimo = lote.at(-1) as EventoEntrada
        const e = this.db.criaExecucao({
          workspaceId: p.workspaceId,
          agenteId: p.agenteId,
          conversaId: p.conversaId,
          threadId: p.threadId,
          tarefaId: p.tarefaId,
          rotinaId: p.rotinaId,
          pessoaId: ultimo.pessoaId,
          pedido: pedidoDoLote(lote),
          titulo: p.titulo || p.texto.slice(0, 80),
        })
        this.db.ligaEventos(
          lote.map((ev) => ev.id),
          e.id,
        )
        criadas.push(e)
      }
    })
    for (const e of criadas) this.avisa(e.workspaceId, { tipo: 'execucao', execucao: e })
    return criadas.length
  }

  /** Fecha os eventos de uma execução que terminou. */
  private fechaEventos(execucaoId: Id) {
    const e = this.db.execucao(execucaoId)
    if (!e) return
    if (e.estado === 'pronta') this.db.fechaEventos(e.id, 'feito')
    else if (e.estado === 'falhou' || e.estado === 'parada') this.db.fechaEventos(e.id, 'falhou')
  }

  /** Espera a fila esvaziar (testes). */
  async ocioso(limiteMs = 5000) {
    const fim = agora() + limiteMs
    while (agora() < fim) {
      if (this.emCurso.size === 0 && !this.db.proximaNaFila() && !this.db.temEventosPendentes()) return
      await Bun.sleep(10)
    }
    throw new Error('o motor não ficou ocioso a tempo')
  }

  private processa() {
    this.consomeEventos()
    const max = this.o.paralelas ?? 4
    while (this.emCurso.size < max) {
      const rodando = this.db.pegaDaFila(this.workerId, this.leaseMs)
      if (!rodando) return
      const e = rodando
      const ctrl = new AbortController()
      this.emCurso.set(e.id, ctrl)
      this.avisa(e.workspaceId, { tipo: 'execucao', execucao: rodando })
      this.marcaDelegacao(rodando, 'trabalhando')
      this.rodaComFreio(rodando, ctrl.signal)
        .catch((erro) => console.error('[motor]', descreveErro(erro)))
        .finally(() => {
          this.emCurso.delete(e.id)
          this.fechaEventos(e.id)
          this.processa()
        })
    }
  }

  private locaisRodando = 0
  private esperaLocal: (() => void)[] = []

  /** Modelo local roda poucas execuções juntas (ADR 0005): as demais esperam a vez. */
  private async rodaComFreio(e: Execucao, sinal: AbortSignal) {
    const agente = this.db.agente(e.agenteId)
    if (agente?.provedor !== 'ollama') return this.roda(e, sinal)
    const max = this.o.paralelasLocais ?? 2
    while (this.locaisRodando >= max) {
      if (sinal.aborted) return
      // sair por aborto tira o waiter da fila, para não consumir a vez de outro
      const saiu = await new Promise<boolean>((ok) => {
        const vez = () => {
          sinal.removeEventListener('abort', aborta)
          ok(false)
        }
        const aborta = () => {
          const i = this.esperaLocal.indexOf(vez)
          if (i >= 0) this.esperaLocal.splice(i, 1)
          ok(true)
        }
        this.esperaLocal.push(vez)
        sinal.addEventListener('abort', aborta, { once: true })
      })
      if (saiu) return
    }
    this.locaisRodando++
    try {
      await this.roda(e, sinal)
    } finally {
      this.locaisRodando--
      this.esperaLocal.shift()?.()
    }
  }

  /** Contexto real do modelo local, guardado só quando a leitura deu certo e por pouco tempo. */
  private ctxLocal = new Map<string, { t: number; ate: number }>()
  private async orcamentoLocal(agente: Agente, ws: Workspace): Promise<number | undefined> {
    if (agente.provedor !== 'ollama' || this.o.provedorDe) return undefined
    const base = `${this.o.chave(ws.id, 'OLLAMA_URL') ?? this.o.ollamaUrl}`
    const k = `${base}|${agente.modelo}`
    let c = this.ctxLocal.get(k)
    if (!c || c.ate < agora()) {
      const t = await lerContextoLocal(base, agente.modelo)
      c = t ? { t, ate: agora() + 5 * 60_000 } : undefined
      if (c) this.ctxLocal.set(k, c)
      else this.ctxLocal.delete(k)
    }
    return c ? orcamentoDeContexto(c.t) : undefined
  }

  /** Para uma execução: aborta o provedor e marca como parada. */
  para(execucaoId: Id) {
    const e = this.db.execucao(execucaoId)
    if (!e || ['pronta', 'falhou', 'parada'].includes(e.estado)) return e
    this.emCurso.get(execucaoId)?.abort()
    const parada = this.db.atualizaExecucao(execucaoId, { estado: 'parada' }) as Execucao
    for (const ap of this.db.aprovacoesDaExecucao(execucaoId)) {
      if (ap.estado === 'pendente') this.db.decide(ap.id, 'recusada', ap.agenteId)
    }
    // quem esta execução chamou para de trabalhar nisso; quem a chamou fica sabendo
    for (const d of this.db.delegacoesDaOrigem(execucaoId)) {
      if (!DELEGACAO_ABERTA.includes(d.estado)) continue
      const x = this.db.atualizaDelegacao(d.id, { estado: 'cancelada', erro: 'quem pediu parou' })
      if (x) this.avisa(e.workspaceId, { tipo: 'delegacao', delegacao: x })
      if (d.execucaoId) this.para(d.execucaoId)
    }
    this.fechaDelegacao(e, 'cancelada', 'uma pessoa parou o trabalho')
    this.db.fechaEventos(e.id, 'falhou')
    this.estado(e.workspaceId, e.agenteId, 'parado')
    this.avisa(e.workspaceId, { tipo: 'execucao', execucao: parada })
    return parada
  }

  /** Como está o time deste workspace. Só lê; não muda nada. */
  situacaoDoTime(workspaceId: Id): SituacaoDoTime {
    const abertas = this.db.execucoes(workspaceId, {
      estados: ['na_fila', 'rodando', 'esperando'],
      limite: 1000,
    })
    const agentes = [...new Set(abertas.map((e) => e.agenteId))]
    const soltando = [...this.emCurso.keys()].some((id) => this.db.execucao(id)?.workspaceId === workspaceId)
    let estado: EstadoDoTime = abertas.length ? 'trabalhando' : 'ocioso'
    if (this.parandoWs.has(workspaceId)) {
      if (soltando) estado = 'parando'
      else this.parandoWs.delete(workspaceId)
    }
    return { estado, abertas: abertas.length, agentes }
  }

  /**
   * Para tudo o que o time faz neste workspace. Sem `confirmado` não para nada: devolve o que
   * seria parado, para a tela perguntar antes. Parar é seguro de repetir: parar de novo não muda nada.
   */
  paraTudo(workspaceId: Id, pessoaId: Id, confirmado: boolean): ResultadoParada {
    const antes = this.situacaoDoTime(workspaceId)
    if (!confirmado) return { confirmou: false, situacao: antes }
    const paradas: Id[] = []
    if (antes.abertas) this.parandoWs.add(workspaceId)
    for (const e of this.db.execucoes(workspaceId, {
      estados: ['na_fila', 'rodando', 'esperando'],
      limite: 1000,
    })) {
      const r = this.para(e.id)
      if (r?.estado === 'parada') paradas.push(e.id)
    }
    if (paradas.length) {
      this.db.registra({
        workspaceId,
        tipo: 'time.parou',
        atorTipo: 'pessoa',
        atorId: pessoaId,
        resumo: `Parou tudo: ${paradas.length} ${paradas.length === 1 ? 'trabalho' : 'trabalhos'}`,
        dados: { execucoes: paradas, agentes: antes.agentes },
      })
    }
    return { confirmou: true, paradas, situacao: this.situacaoDoTime(workspaceId) }
  }

  /**
   * Decide uma aprovação. Quando a execução não espera mais nada, volta para a fila.
   *
   * A decisão fica presa ao pedido (#533): leva o id e, quando quem decide mandou, a versão que a
   * pessoa viu. Pedido já resolvido (aprovado, recusado ou expirado), pedido que não existe ou
   * versão velha: nada muda, devolve null e fica no rastro como `aprovacao.ignorada`. Duas
   * decisões ao mesmo tempo (Conversa e notch, dois aparelhos) dão uma só: o banco só troca o
   * estado de quem ainda está pendente, e a execução volta para a fila uma vez só.
   */
  decide(
    aprovacaoId: Id,
    estado: 'aprovada' | 'recusada',
    pessoaId: Id,
    onde?: LugarDecisao,
    como: { metodo?: MetodoDecisao; segurouMs?: number; versao?: string } = {},
  ) {
    const antes = this.db.aprovacao(aprovacaoId)
    if (!antes) return null
    if (antes.estado !== 'pendente') {
      this.ignoraDecisao(antes, estado, pessoaId, onde, como, 'ja_resolvida')
      return null
    }
    if (como.versao != null && como.versao !== antes.versao) {
      this.ignoraDecisao(antes, estado, pessoaId, onde, como, 'versao_velha')
      return null
    }
    // ação que não volta só se aprova segurando (ou em dois passos)
    if (estado === 'aprovada' && antes.irreversivel) {
      const segurou =
        (como.metodo === 'segurar' || como.metodo === 'segurar_teclado') &&
        (como.segurouMs ?? 0) >= SEGURAR_MIN_MS
      if (!segurou && como.metodo !== 'dois_passos')
        throw new ErroDecisao('Esta ação não volta. Segure o botão por 1 segundo para aprovar.')
    }
    const ap = this.db.decide(aprovacaoId, estado, pessoaId, onde, como)
    if (!ap) {
      // outra decisão chegou primeiro (outro processo): esta não vale
      const agoraAp = this.db.aprovacao(aprovacaoId)
      if (agoraAp) this.ignoraDecisao(agoraAp, estado, pessoaId, onde, como, 'ja_resolvida')
      return null
    }
    this.avisa(ap.workspaceId, { tipo: 'aprovacao', aprovacao: ap })
    this.db.registra({
      workspaceId: ap.workspaceId,
      tipo: `aprovacao.${estado}`,
      atorTipo: 'pessoa',
      atorId: pessoaId,
      resumo: `${estado === 'aprovada' ? 'Aprovou' : 'Recusou'}: ${ap.titulo}`,
      dados: {
        aprovacaoId: ap.id,
        execucaoId: ap.execucaoId,
        versao: ap.versao ?? null,
        metodo: como.metodo ?? 'toque',
        onde: onde ?? null,
        irreversivel: Boolean(ap.irreversivel),
        ...(como.segurouMs != null ? { segurouMs: como.segurouMs } : {}),
      },
    })
    this.retomaSePronta(ap.execucaoId)
    return ap
  }

  /** Uma decisão que não vale: nada muda, mas fica no rastro quem tentou, onde e por quê. */
  private ignoraDecisao(
    ap: Aprovacao,
    estado: 'aprovada' | 'recusada',
    pessoaId: Id,
    onde: LugarDecisao | undefined,
    como: { metodo?: MetodoDecisao; versao?: string },
    motivo: 'ja_resolvida' | 'versao_velha',
  ) {
    this.db.registra({
      workspaceId: ap.workspaceId,
      tipo: 'aprovacao.ignorada',
      atorTipo: 'pessoa',
      atorId: pessoaId,
      resumo:
        motivo === 'versao_velha'
          ? `Decisão ignorada, o pedido mudou: ${ap.titulo}`
          : `Decisão ignorada, o pedido já estava ${ap.estado}: ${ap.titulo}`,
      dados: {
        aprovacaoId: ap.id,
        execucaoId: ap.execucaoId,
        motivo,
        tentou: estado,
        estado: ap.estado,
        versaoPedido: ap.versao ?? null,
        versaoDecisao: como.versao ?? null,
        metodo: como.metodo ?? 'toque',
        onde: onde ?? null,
      },
    })
  }

  /** Reduções da conversa para o agente; erro de leitura vira null (o mais restrito). */
  private reducoes(conversaId: Id, agenteId: Id): unknown {
    try {
      return this.o.db.reducoesConversa(conversaId, agenteId)
    } catch {
      return null
    }
  }

  private estado(ws: Id, agenteId: Id, estado: Agente['estado'], atividade = '') {
    const a = this.db.defineEstado(agenteId, estado, atividade)
    if (a) this.avisa(ws, { tipo: 'agente', agente: a })
    if (estado === 'respondeu' || estado === 'falhou') {
      this.depois(8000, () => {
        const atual = this.db.agente(agenteId)
        if (atual?.estado === estado) this.estado(ws, agenteId, 'parado')
      })
    }
  }

  provedor(agente: Agente): Provedor {
    if (this.o.provedorDe) return this.o.provedorDe(agente)
    const ws = agente.workspaceId
    switch (agente.provedor) {
      case 'demo':
        return demo()
      case 'anthropic': {
        const k = this.o.chave(ws, 'ANTHROPIC_API_KEY')
        if (!k) throw new Error('Falta a chave da Anthropic. Cadastre em Configurações › Provedores.')
        return anthropic(k)
      }
      case 'openai': {
        const k = this.o.chave(ws, 'OPENAI_API_KEY')
        const base = this.o.chave(ws, 'OPENAI_BASE_URL') ?? this.o.openaiBase ?? 'https://api.openai.com/v1'
        if (!k && base.includes('openai.com'))
          throw new Error('Falta a chave da OpenAI. Cadastre em Configurações › Provedores.')
        return openai(base, k)
      }
      case 'ollama':
        return openai(`${this.o.chave(ws, 'OLLAMA_URL') ?? this.o.ollamaUrl}/v1`, undefined, { local: true })
      case 'claude-code':
        return claudeCode(this.o.claudeBin)
    }
  }

  /** A língua de quem cuida do agente (ou de quem falou por último com ele). */
  private idiomaDe(agente: Agente) {
    return agente.responsavelId ? this.db.pessoa(agente.responsavelId)?.idioma : undefined
  }

  /**
   * Quanto o workspace (ou um agente) gastou neste mês, em US$, pelo preço de cada modelo.
   * Os modelos sem preço contam zero.
   */
  gastoDoMes(ws: Workspace, agenteId?: Id) {
    const inicio = new Date()
    inicio.setDate(1)
    inicio.setHours(0, 0, 0, 0)
    let total = 0
    for (const u of this.db.uso(ws.id, inicio.getTime())) {
      if (agenteId && u.agenteId !== agenteId) continue
      const a = this.db.agente(u.agenteId)
      if (!a) continue
      total += custo(a.provedor, a.modelo, u.entrada, u.saida, ws.ajustes.precos) ?? 0
    }
    return total
  }

  /** Quanto a pessoa gastou neste mês (o que pediu e as rotinas dos agentes de quem cuida). */
  gastoDaPessoa(ws: Workspace, pessoaId: Id) {
    let total = 0
    const cache = new Map<Id, Agente | null>()
    for (const e of this.db.execucoesDesde(ws.id, inicioDoMes())) {
      if (!cache.has(e.agenteId)) cache.set(e.agenteId, this.db.agente(e.agenteId))
      const a = cache.get(e.agenteId)
      if ((e.pessoaId ?? a?.responsavelId) !== pessoaId || !a) continue
      total += custo(a.provedor, a.modelo, e.tokensEntrada, e.tokensSaida, ws.ajustes.precos) ?? 0
    }
    return total
  }

  /** Uso do mês de cada agente do workspace: custo estimado (US$), execuções feitas e os tetos. */
  usoPorAgente(ws: Workspace) {
    const linhas = new Map<Id, { gasto: number; execucoes: number }>()
    const cache = new Map<Id, Agente | null>()
    for (const e of this.db.execucoesDesde(ws.id, inicioDoMes())) {
      if (!cache.has(e.agenteId)) cache.set(e.agenteId, this.db.agente(e.agenteId))
      const a = cache.get(e.agenteId)
      if (!a) continue
      const l = linhas.get(a.id) ?? { gasto: 0, execucoes: 0 }
      l.gasto += custo(a.provedor, a.modelo, e.tokensEntrada, e.tokensSaida, ws.ajustes.precos) ?? 0
      if (e.estado !== 'na_fila' && e.estado !== 'rodando') l.execucoes++
      linhas.set(a.id, l)
    }
    return this.db.agentes(ws.id).map((a) => ({
      agenteId: a.id,
      nome: a.nome,
      gasto: linhas.get(a.id)?.gasto ?? 0,
      execucoes: linhas.get(a.id)?.execucoes ?? 0,
      limiteMensal: a.limiteMensal,
      limiteExecucoes: a.limiteExecucoes,
    }))
  }

  /** Teto de execuções do mês de um agente: avisa aos 80% e barra no teto, com rastro (uma vez por mês). */
  private bloqueioDeExecucoes(agente: Agente, ws: Workspace): string | null {
    const lim = agente.limiteExecucoes
    if (lim === null) return null
    const feitas = this.usoPorAgente(ws).find((u) => u.agenteId === agente.id)?.execucoes ?? 0
    const mes = new Date().toISOString().slice(0, 7)
    const avisaUma = (nivel: string, resumo: string) => {
      const k = `${ws.id}:agente-exec:${agente.id}:${mes}:${nivel}`
      if (this.avisosDeLimite.has(k)) return
      this.avisosDeLimite.add(k)
      this.db.registra({
        workspaceId: ws.id,
        tipo: 'limite.agente',
        atorTipo: 'sistema',
        atorId: null,
        resumo,
        dados: { agenteId: agente.id, medida: 'execucoes', uso: feitas, limite: lim, nivel },
      })
    }
    if (feitas >= lim) {
      avisaUma('100', `${agente.nome} chegou a ${lim} execuções neste mês e parou`)
      return `${agente.nome} chegou ao limite de ${lim} execuções deste mês.`
    }
    if (feitas >= lim * 0.8) avisaUma('80', `${agente.nome} já fez ${feitas} de ${lim} execuções deste mês`)
    return null
  }

  /** Aviso dos 80% e do limite: uma vez por mês e por pessoa. */
  private avisosDeLimite = new Set<string>()

  /** Por que este agente não pode trabalhar agora (pausado ou teto de gasto); null: pode. */
  bloqueio(agente: Agente, ws: Workspace, pessoaId: Id | null = null): string | null {
    if (agente.pausado) return `${agente.nome} está pausado. Volte a ligar no perfil dele para continuar.`
    const naoPode = this.bloqueioDeExecucoes(agente, ws)
    if (naoPode) return naoPode
    if (agente.limiteMensal !== null && this.gastoDoMes(ws, agente.id) >= agente.limiteMensal)
      return `${agente.nome} chegou ao limite de US$ ${agente.limiteMensal.toFixed(2)} deste mês.`
    if (ws.ajustes.tetoMensal !== null && this.gastoDoMes(ws) >= ws.ajustes.tetoMensal)
      return `O time chegou ao teto de US$ ${ws.ajustes.tetoMensal.toFixed(2)} deste mês. Aumente em Ajustes › Uso.`
    const m = pessoaId ? this.db.membro(ws.id, pessoaId) : null
    if (m) {
      const lim = limiteDe(m, ws.ajustes.limites).valor
      if (lim !== null) {
        const gasto = this.gastoDaPessoa(ws, m.id)
        const mes = new Date().toISOString().slice(0, 7)
        const avisaUma = (nivel: string, resumo: string) => {
          const k = `${ws.id}:${m.id}:${mes}:${nivel}`
          if (this.avisosDeLimite.has(k)) return
          this.avisosDeLimite.add(k)
          this.db.registra({
            workspaceId: ws.id,
            tipo: 'limite.pessoa',
            atorTipo: 'sistema',
            atorId: null,
            resumo,
            dados: { pessoaId: m.id, gasto, limite: lim, nivel },
          })
          this.avisa(ws.id, { tipo: 'membros' })
        }
        if (gasto >= lim) {
          avisaUma('100', `${m.nome} chegou ao limite de US$ ${lim.toFixed(2)} do mês`)
          if (ws.ajustes.limites.noLimite === 'parar')
            return `${m.nome} chegou ao limite de US$ ${lim.toFixed(2)} deste mês. Quem cuida dos custos pode aumentar em Equipe › Governança.`
        } else if (ws.ajustes.limites.aviso80 && gasto >= lim * 0.8)
          avisaUma('80', `${m.nome} já usou 80% do limite de US$ ${lim.toFixed(2)} do mês`)
      }
    }
    return null
  }

  private nomeDo(tipo: string, id: Id | null) {
    if (!id) return 'Sistema'
    return (tipo === 'agente' ? this.db.agente(id)?.nome : this.db.pessoa(id)?.nome) ?? '?'
  }

  private sistema(agente: Agente, ws: Workspace) {
    const linguagem =
      ws.ajustes.linguagem === 'simples'
        ? 'Fale simples, sem jargão técnico, como para alguém que não programa.'
        : 'Pode usar termos técnicos, comandos e caminhos de arquivo.'
    const outros = this.db
      .agentes(ws.id)
      .filter((a) => a.id !== agente.id)
      .map((a) => `${a.nome} (${a.funcao || 'sem função'})`)
      .join(', ')
    return [
      `Você é ${agente.nome}, ${agente.funcao || 'um agente'} do time "${ws.nome}" no broto.chat.`,
      `${IDIOMA_RESPOSTA[this.idiomaDe(agente) ?? 'pt-BR']} Comece pelo resultado, em 2 ou 3 frases curtas; detalhes só se pedirem.`,
      linguagem,
      COMO_ESCREVER,
      agente.maquinaId
        ? 'Você tem um computador próprio, com tela de 1280×800, navegador e terminal. Para sites que pedem login ou cliques, abra no navegador (navegador_abrir); leia a página por dentro (navegador_ler) e clique ou preencha pelo nome (navegador_clicar, navegador_preencher); quando isso não bastar, olhe a tela (tela_ver) e use mouse e teclado. Os comandos rodam nele. Senhas e chaves vêm do cofre (cofre_listar, cofre_digitar, rodar_comando com segredos); se faltar uma, peça com cofre_pedir, nunca na conversa.'
        : 'Você tem um computador próprio: uma pasta de trabalho onde pode ler e escrever arquivos.',
      'Quando produzir um documento, escreva o arquivo e use a ferramenta entregar.',
      'Ações arriscadas (rodar comandos, enviar dados) podem pedir o ok de uma pessoa; isso é normal, apenas siga.',
      REGRA_ENVELOPE,
      outros ? `Colegas que você pode chamar: ${outros}.` : '',
      agente.instrucoes ? `\nInstruções de quem cuida de você:\n${agente.instrucoes}` : '',
      this.memoriaDe(agente),
      this.habilidadesDe(agente),
      this.cerebroDe(agente),
      ws.ajustes.principalId === agente.id
        ? '\nVocê é o agente principal do time: quando perguntarem "o que há de novo", resuma o que os colegas fizeram (vem no pedido), começando pelo que precisa da pessoa.'
        : '',
      this.gestaoDe(agente, ws),
    ]
      .filter(Boolean)
      .join('\n')
  }

  /** O braço direito: o que ele pode fazer no time e como. */
  private gestaoDe(agente: Agente, ws: Workspace) {
    const acesso = acessoEfetivo(agente, 'gestao', ws.ajustes.principalId)
    if (acesso === 'nenhum') return ''
    if (acesso === 'ler')
      return '\nVocê pode ver o time inteiro (ver_time, ver_agente, ver_acessos, historico_de_mudancas), mas não mudar nada: para mudanças, sugira à pessoa.'
    return [
      '\nVocê é o braço direito do time: vê e gere tudo, sempre no limite do que a pessoa que pediu pode fazer.',
      'Para entender: ver_time, ver_agente, ver_acessos, historico_de_mudancas. Para agir: criar_agente, alterar_agente, alterar_ajustes, agendar_rotina_para, gerir_pessoas, gerir_cargos, gerir_setores, gerir_cofre, gerir_apps, gerir_maquinas, mandar_fazer (sem esperar) ou chamar_agente (esperando).',
      'Segredos nunca passam por você: valor do cofre, token e endereço de app só pela tela. Apagar do cofre, um app ou uma máquina não tem volta e só vai por proposta.',
      `Nome de agente é curto e de gente, fácil de chamar com @ (como ${sugereNomes(this.db.agentes(ws.id).map((a) => a.nome)).join(', ')}). O que ele faz vai na função, nunca no nome: nada de "Dev SIM 1". Para dois agentes iguais, dois nomes diferentes.`,
      'Leia antes de mudar. Mude só o que foi pedido e diga o motivo. Várias mudanças de uma vez, reorganizações ou algo que a pessoa pode não querer: use propor_mudancas e deixe ela decidir.',
      'Tudo vai para o histórico de mudanças e pode ser desfeito.',
    ].join(' ')
  }

  private memoriaDe(agente: Agente) {
    if ((agente.acessos.memoria ?? 'nenhum') === 'nenhum') return ''
    const ms = this.db.memorias(agente.id, 'ativa')
    const regra =
      'Quando a pessoa pedir para lembrar algo, ou corrigir você de um jeito que vale para sempre, use a ferramenta memorizar.'
    if (!ms.length) return `\n${regra}`
    // memória pequena vai inteira; grande vira as mais recentes e o resto se busca sob demanda
    const { mostra, fora } = indiceDaMemoria(ms.map((m) => m.texto))
    const resto = fora
      ? `\n(Há mais ${fora} lembranças antigas. Antes de agir num assunto que pode ter regra sua, use buscar_memoria.)`
      : ''
    return `\nO que você já sabe (sua memória):\n${mostra.map((t) => `- ${t}`).join('\n')}${resto}\n${regra}`
  }

  private habilidadesDe(agente: Agente) {
    if ((agente.acessos.memoria ?? 'nenhum') === 'nenhum') return ''
    const hs = this.db
      .habilidades(agente.workspaceId)
      .filter((h) => !h.agenteId || h.agenteId === agente.id)
      .slice(0, 30)
    if (!hs.length) return ''
    return `\nHabilidades do time (siga os passos com usar_habilidade quando o pedido combinar):\n${hs
      .map((h) => `- /${h.nome}: ${h.titulo}${h.descricao ? ` (${h.descricao})` : ''}`)
      .join('\n')}`
  }

  /**
   * O índice do cérebro, curto de propósito: por tipo, só os endereços (até 6 por tipo) e as
   * fixadas com o resumo. O resto o agente busca com buscar_cerebro e lê por seção.
   */
  private cerebroDe(agente: Agente) {
    const acesso = agente.acessos.wiki ?? 'nenhum'
    if (acesso === 'nenhum') return ''
    const ws = this.db.workspace(agente.workspaceId)
    if (!ws) return ''
    const r = ws.ajustes.cerebro
    const notas = this.db
      .paginas(agente.workspaceId)
      .filter((n) => n.estado === 'ativa' && (!n.setorId || n.setorId === agente.setorId))
    const linhas: string[] = []
    for (const t of r.tipos) {
      const deste = notas.filter((n) => n.tipo === t.id)
      if (!deste.length) continue
      const mostra = deste.slice(0, 6).map((n) => n.slug)
      linhas.push(
        `- ${t.id} (${t.nome}, ${deste.length}): ${mostra.join(', ')}${deste.length > 6 ? ', …' : ''}`,
      )
    }
    const soltas = notas.filter((n) => !r.tipos.some((t) => t.id === n.tipo))
    if (soltas.length)
      linhas.push(
        `- nota (sem tipo, ${soltas.length}): ${soltas
          .slice(0, 6)
          .map((n) => n.slug)
          .join(', ')}`,
      )
    const fixadas = notas
      .filter((n) => n.fixada)
      .slice(0, 5)
      .map((n) => `- ${n.slug}: ${n.titulo}${n.resumo ? ` — ${n.resumo}` : ''}`)
    const escreve = acesso === 'escrever'
    const tiposEscrita = r.tipos.filter((t) => t.escrita !== 'pessoas').map((t) => t.id)
    const protocolo = [
      r.lerAntes
        ? 'Antes de agir num assunto do time, busque no cérebro com buscar_cerebro e leia só a seção que precisa com ler_nota.'
        : 'Use buscar_cerebro quando precisar de algo que o time registrou.',
      escreve && r.escreverDepois && tiposEscrita.length
        ? `Ao terminar algo que vale para o time (regra, decisão, como fazer, problema resolvido), registre com escrever_nota num destes tipos: ${tiposEscrita.join(', ')}. Uma nota por assunto; atualize em vez de repetir.`
        : '',
      escreve ? 'Nunca registre senhas, chaves, documentos ou dados pessoais.' : '',
      escreve && r.nuncaGuardar.length ? `O time também não guarda: ${r.nuncaGuardar.join(', ')}.` : '',
    ]
      .filter(Boolean)
      .join(' ')
    if (!notas.length) return `\nO cérebro do time ainda está vazio. ${protocolo}`
    return `\nCérebro do time (${notas.length} notas; tipo: endereços):\n${linhas.join('\n')}${fixadas.length ? `\nFixadas:\n${fixadas.join('\n')}` : ''}\n${protocolo}`
  }

  /** Para o agente principal: o que o time fez nas últimas 24 h, para responder "o que há de novo". */
  private novidades(ws: Workspace, agente: Agente) {
    const desde = agora() - 86_400_000
    const nome = (id: Id) => this.db.agente(id)?.nome ?? '?'
    const execs = this.db
      .execucoes(ws.id, { limite: 40 })
      .filter((x) => x.criadoEm >= desde && x.agenteId !== agente.id)
      .map((x) => `- ${nome(x.agenteId)}: ${x.titulo} (${x.estado})`)
    const aps = this.db
      .aprovacoes(ws.id, 'pendente')
      .map((a) => `- ${nome(a.agenteId)} espera ok: ${a.titulo}`)
    const ents = this.db
      .entregas(ws.id, 10)
      .filter((x) => x.criadoEm >= desde)
      .map((x) => `- ${nome(x.agenteId)} entregou ${x.titulo}`)
    const linhas = [...aps, ...execs.slice(0, 20), ...ents]
    return [
      linhas.length
        ? `Últimas 24 horas:\n${linhas.join('\n')}`
        : 'Nas últimas 24 horas os colegas não trabalharam.',
    ].join('\n')
  }

  /** As mensagens de uma conversa (ou thread) como linhas para o turno e para o resumo. */
  private linhasDa(conversaId: Id, threadId: Id | null): LinhaConversa[] {
    const msgs = this.db.mensagens(conversaId, threadId ? { threadId } : { limite: 300 })
    return msgs
      .filter((m) => m.texto)
      .map((m) => ({ id: m.id, em: m.criadoEm, autor: this.nomeDo(m.autorTipo, m.autorId), texto: m.texto }))
  }

  /**
   * O primeiro turno leva tudo que muda a cada execução (hora, novidades do time, conversa). O
   * sistema fica estável entre execuções, e assim o prefixo cabe no cache do provedor.
   */
  private primeiroTurno(e: Execucao, agente: Agente, ws: Workspace, orcamento?: number): Turno {
    const agoraTexto = `Agora: ${new Date().toLocaleString('pt-BR', { timeZone: ws.ajustes.fuso, dateStyle: 'full', timeStyle: 'short' })}.`
    let contexto =
      ws.ajustes.principalId === agente.id
        ? `${agoraTexto}\n${this.novidades(ws, agente)}\n\n`
        : `${agoraTexto}\n\n`
    if (e.conversaId) {
      const resumo = this.db.resumoConversa(e.conversaId, e.threadId)
      const linhas = depoisDo(this.linhasDa(e.conversaId, e.threadId), resumo)
      const { recentes, deFora } = janela(linhas, orcamento)
      const partes = [
        resumo ? `Resumo do que veio antes nesta conversa:\n${resumo.texto}` : '',
        recentes.length ? `Conversa recente:\n${recentes.map(formata).join('\n')}` : '',
        resumo || deFora > 0
          ? '(Há mensagens mais antigas. Para achar algo específico que foi dito, use buscar_na_conversa.)'
          : '',
      ].filter(Boolean)
      if (partes.length) contexto += `${partes.join('\n\n')}\n\n`
    }
    const origem = e.rotinaId ? 'Rotina agendada' : e.tarefaId ? 'Tarefa' : 'Pedido'
    // rotina sem novidade não posta nada: o agente responde só a marca de silêncio
    const silencio = e.rotinaId
      ? `\n\n(Se não houver nada novo ou útil para contar, responda apenas ${SILENCIO} e nada será postado.)`
      : ''
    return {
      papel: 'usuario',
      texto: `${contexto}${origem}: ${e.pedido}${silencio}${this.rotinaDaTarefa(e)}`,
    }
  }

  /**
   * Numa tarefa, a sessão começa pelo estado salvo (plano e diário), não pela memória da conversa:
   * é o que deixa um trabalho longo atravessar várias sessões sem se perder.
   */
  private rotinaDaTarefa(e: Execucao) {
    const t = e.tarefaId ? this.db.tarefa(e.tarefaId) : null
    if (!t) return ''
    const plano = t.plano.length
      ? `Plano (${t.plano.filter((i) => i.feito).length}/${t.plano.length} feitos):\n${t.plano
          .map((i) => `${i.feito ? '[x]' : '[ ]'} ${i.id}. ${i.texto}`)
          .join('\n')}`
      : 'Ainda sem plano.'
    const diario = t.progresso.length
      ? `Diário (mais recente por último):\n${t.progresso
          .slice(-5)
          .map(
            (r) =>
              `- ${new Date(r.em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}: ${r.texto}`,
          )
          .join('\n')}`
      : ''
    return [
      '',
      '',
      plano,
      diario,
      'Como trabalhar nesta tarefa: se ela tem mais de um passo e não tem plano, crie com planejar. Pegue um item aberto por vez; ' +
        'ao terminar, confira que funciona e use marcar_item dizendo como conferiu. Antes de encerrar, registre com registrar_progresso ' +
        'o que ficou feito e o que vem depois. Deixe tudo num estado limpo, que outra sessão possa continuar.',
    ]
      .filter((x, i) => i < 2 || x)
      .join('\n')
  }

  /**
   * Depois de responder: se a conversa passou da janela, dobra as mensagens antigas no resumo.
   * Roda fora do caminho da resposta; sem IA (demo) ou se o modelo falhar, resume sem modelo.
   */
  private async talvezResuma(e: Execucao, agente: Agente) {
    if (!e.conversaId) return
    const chave = `${e.conversaId}:${e.threadId ?? ''}`
    if (this.resumindo.has(chave)) return
    const anterior = this.db.resumoConversa(e.conversaId, e.threadId)
    const linhas = depoisDo(this.linhasDa(e.conversaId, e.threadId), anterior)
    if (linhas.length < JANELA + DOBRA_A_PARTIR) return
    const dobrar = linhas.slice(0, linhas.length - JANELA)
    const ultima = dobrar[dobrar.length - 1]
    if (!ultima) return
    this.resumindo.add(chave)
    try {
      let texto = ''
      if (agente.provedor !== 'demo') {
        try {
          const r = await this.provedor(agente).responde({
            sistema: SISTEMA_RESUMO,
            turnos: [{ papel: 'usuario', texto: pedidoResumo(anterior?.texto ?? '', dobrar) }],
            ferramentas: [],
            modelo: agente.modelo,
            esforco: 'baixo',
            pasta: pastaDoAgente(this.o.dataDir, agente.id),
          })
          texto = r.texto.trim()
          this.db.atualizaExecucao(e.id, { tokens: r.uso })
        } catch {}
      }
      if (!texto) texto = resumoExtrativo(anterior?.texto ?? '', dobrar)
      this.db.salvaResumoConversa(
        e.conversaId,
        e.threadId,
        texto.slice(0, 6000),
        { em: ultima.em, id: ultima.id },
        (anterior?.mensagens ?? 0) + dobrar.length,
      )
    } finally {
      this.resumindo.delete(chave)
    }
  }

  /** Uma execução, do começo (ou da volta de uma aprovação) até a resposta. */
  async roda(e: Execucao, sinal?: AbortSignal) {
    const db = this.db
    const agente = db.agente(e.agenteId)
    const ws = db.workspace(e.workspaceId)
    if (!agente || !ws) {
      db.atualizaExecucao(e.id, { estado: 'falhou', erro: 'agente ou workspace não existe mais' })
      return
    }
    // pausado ou sem verba: não começa (uma aprovação já dada continua, para não largar no meio)
    const barrado = e.passos.length === 0 ? this.bloqueio(agente, ws, e.pessoaId) : null
    if (barrado) {
      const x = db.atualizaExecucao(e.id, { estado: 'falhou', erro: barrado })
      if (x) this.avisa(ws.id, { tipo: 'execucao', execucao: x })
      if (e.conversaId) this.posta(e, agente, '', [{ tipo: 'erro', texto: barrado }])
      return
    }
    const pasta = pastaDoAgente(this.o.dataDir, agente.id)
    await mkdir(pasta, { recursive: true })
    const historico = db.historico<Turno>(e.id)
    if (!historico.length)
      historico.push(this.primeiroTurno(e, agente, ws, await this.orcamentoLocal(agente, ws)))
    let passos: Passo[] = [...e.passos]
    const partes: Parte[] = []
    const ctx: Contexto = {
      db,
      agente,
      execucao: e,
      pasta,
      avisa: (a) => this.avisa(ws.id, a),
      partes,
      enfileira: (x) => this.enfileira(x),
      ...(agente.maquinaId && this.o.maquinas
        ? { maquina: { id: agente.maquinaId, central: this.o.maquinas } }
        : {}),
      ...(this.o.cofre ? { cofre: this.o.cofre } : {}),
      ...(this.o.ganchos ? { ganchos: this.o.ganchos } : {}),
      ...(this.o.comandos ? { comandos: this.o.comandos } : {}),
    }
    ctx.buscaSimilar = this.buscaSimilar(agente, ws.id)
    ctx.delega = (p) => this.delega(e, agente, ctx.chamadaId ?? '', p, partes)
    ctx.recebe = (d) => {
      this.recebe(d)
    }
    ctx.direta = (pessoaId, alvo) => this.direta(ws.id, pessoaId, alvo).id
    const salva = (d: Parameters<Banco['atualizaExecucao']>[1]) => {
      const x = db.atualizaExecucao(e.id, { passos, historico: aliviaImagens(historico), ...d })
      if (x) this.avisa(ws.id, { tipo: 'execucao', execucao: x })
      return x
    }
    const passo = (texto: string, estado: Passo['estado']) => {
      passos = [...passos, { texto, estado, em: agora() }]
      salva({})
    }
    const marcaUltimo = (estado: Passo['estado'], extra: Partial<Passo> = {}) => {
      const ultimo = passos[passos.length - 1]
      if (ultimo) passos = [...passos.slice(0, -1), { ...ultimo, ...extra, estado }]
    }

    // as ferramentas desta execução: as do broto (pelo acesso) e as dos apps conectados
    // sem máquina, nada de tela nem cofre na tela
    // numa conversa, as reduções dela valem aqui (#561): o que a tela diz que não pode, a execução
    // não tem. Sem conseguir ler as reduções, nada passa (aplicaReducoes com null)
    const acessoDaVez = e.conversaId
      ? aplicaReducoes(agente, ws.ajustes.principalId ?? null, this.reducoes(e.conversaId, agente.id))
      : {
          ...agente,
          acessos: {
            ...agente.acessos,
            gestao: acessoEfetivo(agente, 'gestao', ws.ajustes.principalId),
          },
        }
    if (!acessoDaVez.maquinaId) delete ctx.maquina
    const kit = [
      ...disponiveis(acessoDaVez.acessos).filter((f) => acessoDaVez.maquinaId || !DA_MAQUINA.has(f.nome)),
      ...(this.o.apps?.ferramentasPara(acessoDaVez) ?? []),
    ]
    // ferramentas demais: as dos conectores ficam adiadas e o modelo as acha pela busca (ADR 0041).
    // a busca só olha este kit, já filtrado pelo acesso: o que o agente não pode usar nunca aparece
    const { carregadas, adiadas } = separa(kit, this.o.limiteFerramentas ?? LIMITE_PADRAO)
    const adiados = new Set(adiadas.map((f) => f.nome))
    // o que cada busca liberou, por chamada: vai para o passo dela (#648)
    const buscas = new Map<string, NonNullable<Passo['busca']>>()
    if (adiadas.length && !passos.some((p) => p.kit)) {
      // uma vez por execução (numa retomada o passo já está lá); +1 é a própria busca
      const n = adiadas.length
      passos = [
        ...passos,
        {
          texto: `${n} ferramenta${n === 1 ? '' : 's'} de apps sob demanda`,
          estado: 'feito',
          em: agora(),
          kit: { carregadas: carregadas.length + 1, sobDemanda: n },
        },
      ]
    }
    if (adiadas.length) {
      const def = definicaoBusca(adiadas.length)
      kit.push({
        ...def,
        grupo: 'ferramentas',
        nivel: 'ler',
        categoria: 'conhecimento',
        risco: () => 'baixo',
        titulo: (a) => `Procurando ferramentas: ${String(a.consulta ?? '').slice(0, 60)}`,
        // nome e descrição vêm do servidor do app: entram no envelope como dado (#526)
        deFora: () => 'busca de ferramentas dos apps',
        executa: async (c, a) => {
          const consulta = String(a.consulta ?? '')
          const achadas = busca(consulta, adiadas, Number(a.limite) || 5)
          // só nome e app: a descrição vem do servidor do app e não fica no passo
          if (c.chamadaId)
            buscas.set(
              c.chamadaId,
              registroDaBusca(consulta, achadas, (g) =>
                g.startsWith('app:') ? (db.conexao(g.slice(4))?.nome ?? g.slice(4)) : g,
              ),
            )
          return { texto: textoDaBusca(achadas), referencias: achadas.map((f) => f.nome) }
        },
      })
    }
    const acha = (nome: string) => kit.find((f) => f.nome === nome)
    const nomesDoKit = new Set(kit.map((f) => f.nome))

    const executa = async (c: Chamada): Promise<Resultado & { aguarda?: Id }> => {
      const f = acha(c.nome)
      if (!f) {
        return {
          chamadaId: c.id,
          nome: c.nome,
          conteudo: `Você não tem acesso à ferramenta ${c.nome}.`,
          erro: true,
        }
      }
      passo(f.titulo(c.argumentos), 'rodando')
      this.estado(ws.id, agente.id, 'trabalhando', f.titulo(c.argumentos))
      // o que escreve fica anotado antes de rodar: numa retomada, não se repete (ver efeito)
      const ef =
        f.nivel === 'escrever' && f.nome !== 'chamar_agente'
          ? db.comecaEfeito({
              workspaceId: ws.id,
              execucaoId: e.id,
              chamadaId: c.id,
              ferramenta: c.nome,
              argumentos: c.argumentos,
            })
          : null
      try {
        ctx.chamadaId = c.id
        const r = await comLimite(
          `A ferramenta ${c.nome}`,
          this.o.tempoFerramentaMs ?? 10 * 60_000,
          sinal,
          (s) => f.executa({ ...ctx, sinal: s }, c.argumentos),
        )
        if (typeof r !== 'string' && r.aguarda) {
          marcaUltimo('esperando')
          return { chamadaId: c.id, nome: c.nome, conteudo: '', aguarda: r.aguarda }
        }
        const registro = buscas.get(c.id)
        marcaUltimo('feito', registro ? { busca: registro } : {})
        const bruto = typeof r === 'string' ? r : r.texto
        // o que vem de fora vai limpo e embrulhado como dado, nunca como instrução
        const conteudo = f.deFora ? envelope(f.deFora(c.argumentos), bruto) : bruto
        if (ef) db.fechaEfeito(ef.id, 'feito', conteudo)
        return typeof r === 'string'
          ? { chamadaId: c.id, nome: c.nome, conteudo }
          : {
              chamadaId: c.id,
              nome: c.nome,
              conteudo,
              ...(r.imagem ? { imagem: r.imagem } : {}),
              ...(r.referencias ? { referencias: r.referencias } : {}),
            }
      } catch (erro) {
        marcaUltimo('falhou')
        if (ef) db.fechaEfeito(ef.id, 'falhou', (erro as Error).message)
        return { chamadaId: c.id, nome: c.nome, conteudo: `Erro: ${(erro as Error).message}`, erro: true }
      }
    }

    let tokenPonte: string | null = null
    try {
      // caiu no meio de uma volta (reinício): as chamadas ficaram sem turno de resultado
      const fimAntes = historico[historico.length - 1]
      if (fimAntes?.papel === 'assistente' && fimAntes.chamadas.length)
        historico.push({ papel: 'ferramenta', resultados: [] })
      // volta de uma aprovação, de uma resposta de outro agente ou de um reinício:
      // resolve as chamadas que ficaram sem resultado
      const ultimo = historico[historico.length - 1]
      const anterior = historico[historico.length - 2]
      if (ultimo?.papel === 'ferramenta' && anterior?.papel === 'assistente') {
        const feitos = new Set(ultimo.resultados.map((r) => r.chamadaId))
        const aps = db.aprovacoesDaExecucao(e.id)
        const dels = db.delegacoesDaOrigem(e.id)
        const esperando: Id[] = []
        for (const c of anterior.chamadas.filter((x) => !feitos.has(x.id))) {
          const ap = aps.find((a) => a.chamadaId === c.id)
          const d = dels.find((x) => x.chamadaId === c.id && x.espera)
          if (d) {
            if (DELEGACAO_ABERTA.includes(d.estado)) esperando.push(d.id)
            else ultimo.resultados.push(this.respostaDe(d, c))
          } else if (ap?.estado === 'aprovada') {
            const r = await executa(c)
            if (r.aguarda) esperando.push(r.aguarda)
            else ultimo.resultados.push(r)
          } else if (ap) {
            passos = [
              ...passos,
              {
                texto: `${acha(c.nome)?.titulo(c.argumentos) ?? c.nome} (recusado)`,
                estado: 'falhou',
                em: agora(),
              },
            ]
            ultimo.resultados.push({
              chamadaId: c.id,
              nome: c.nome,
              conteudo: 'A pessoa recusou esta ação. Não tente de novo; diga o que ficou faltando.',
              erro: true,
            })
          } else {
            // caiu antes do resultado: o registro de efeitos diz se a ação chegou a rodar
            const ef = db.efeito(e.id, c.id)
            if (ef?.estado === 'feito')
              ultimo.resultados.push({ chamadaId: c.id, nome: c.nome, conteudo: ef.resultado })
            else if (ef?.estado === 'falhou')
              ultimo.resultados.push({
                chamadaId: c.id,
                nome: c.nome,
                conteudo: `Erro: ${ef.resultado}`,
                erro: true,
              })
            else if (ef)
              ultimo.resultados.push({
                chamadaId: c.id,
                nome: c.nome,
                conteudo:
                  'Esta ação foi interrompida por um reinício no meio. Ela pode ter tido efeito: confira antes de repetir.',
                erro: true,
              })
            else {
              // nunca começou (ou só lia): roda agora, sem risco de repetir efeito
              const r = await executa(c)
              if (r.aguarda) esperando.push(r.aguarda)
              else ultimo.resultados.push(r)
            }
          }
        }
        if (esperando.length) {
          if (partes.length) this.posta(e, agente, '', partes.splice(0))
          salva({ estado: 'esperando' })
          this.estado(ws.id, agente.id, 'trabalhando', this.esperandoQuem(esperando))
          this.retomaSePronta(e.id)
          return
        }
      }

      // cérebro principal; se ele falhar e houver reserva, troca uma vez
      let cerebro: Agente = agente
      let provedor: Provedor
      let trocou = false
      // reservas em ordem: modeloReserva (com conta opcional) ou, sem ela, a reserva simples
      const reservas: { provedor: ProvedorId; modelo: string; contaId: string | null }[] = agente
        .modeloReserva?.length
        ? agente.modeloReserva.map((r) => ({ ...r, contaId: r.contaId ?? null }))
        : agente.reserva
          ? [{ ...agente.reserva, contaId: null }]
          : []
      const trocaParaReserva = (erro: Error) => {
        if (trocou || !reservas.length || agente.politicaTroca === 'nunca') throw erro
        // ADR 0028: quem roda no local nunca cai para a nuvem, nem por erro nem por limite.
        // claude-code também conta como nuvem: o programa é local, mas fala com a nuvem
        const local = (p: string) => p === 'ollama' || p === 'demo'
        const soLocal = agente.provedor === 'ollama' || agente.somenteLocal
        const alvo = reservas.find((r) => !soLocal || local(r.provedor))
        if (!alvo) {
          trocou = true
          passo(
            `Bloqueei a troca para a nuvem (${reservas[0]?.provedor}): este agente só usa modelo local.`,
            'falhou',
          )
          throw erro
        }
        trocou = true
        cerebro = { ...agente, provedor: alvo.provedor, modelo: alvo.modelo }
        provedor = this.provedor(cerebro)
        // o contaId vem só do item da reserva, já validado pelo servidor; nunca de dado externo.
        // o cérebro principal segue sem conta (conta nula no agregado)
        db.atualizaExecucao(e.id, { provedor: alvo.provedor, modelo: alvo.modelo, contaId: alvo.contaId })
        passo(`Troquei para o cérebro de reserva (${cerebro.modelo}): ${erro.message.slice(0, 80)}`, 'feito')
      }
      try {
        provedor = this.provedor(agente)
      } catch (erro) {
        trocaParaReserva(erro as Error)
        provedor = this.provedor(cerebro)
      }
      // a lista de cada volta: o Anthropic recebe todas, com as adiadas marcadas (a lista não muda
      // e o cache de prompt segue valendo); os outros, só as carregadas mais as já liberadas
      const ferramentasDaVolta = () => {
        const nativo = cerebro.provedor === 'anthropic'
        const liberadas = nativo ? null : liberadasDe(historico)
        return kit
          .filter((f) => nativo || !adiados.has(f.nome) || liberadas?.has(f.nome))
          .map(({ nome, descricao, parametros }) => ({
            nome,
            descricao,
            parametros,
            ...(nativo && adiados.has(nome) ? { adiada: true } : {}),
          }))
      }
      this.estado(ws.id, agente.id, 'pensando', e.titulo)

      // provedores com programa próprio (Claude Code) recebem as ferramentas do broto pela ponte
      // MCP: as mesmas regras de autonomia, aprovação e registro de efeitos
      if (cerebro.provedor === 'claude-code' && this.o.enderecoPonte) {
        tokenPonte = randomBytes(24).toString('base64url')
        this.pontes.set(tokenPonte, {
          execucaoId: e.id,
          // arquivos e comandos o Claude Code já faz na pasta do agente, com as ferramentas dele
          ferramentas: kit
            // a lista da ponte segue inteira por enquanto (#551); a busca não faz sentido lá
            .filter((f) => f.grupo !== 'arquivos' && f.grupo !== 'comandos' && f.nome !== BUSCAR_FERRAMENTAS)
            .map(({ nome, descricao, parametros }) => ({ nome, descricao, parametros })),
          chama: async (nome, argumentos) => {
            const f = acha(nome)
            if (!f || f.grupo === 'arquivos' || f.grupo === 'comandos')
              return { texto: `Você não tem a ferramenta ${nome}.`, erro: true }
            const c: Chamada = { id: `ponte-${randomBytes(6).toString('hex')}`, nome, argumentos }
            const v = decide(
              acaoDe(f, argumentos),
              camadasDe(agente, ws, agente.setorId ? db.setor(agente.setorId) : null, kit),
            )
            if (v.decisao === 'negar')
              return {
                texto: `Bloqueado pela política de autonomia (${v.motivo}). Não tente de novo nem contorne; diga à pessoa o que ficou faltando.`,
                erro: true,
              }
            if (v.decisao === 'perguntar') {
              const ap = db.criaAprovacao({
                workspaceId: ws.id,
                execucaoId: e.id,
                agenteId: agente.id,
                conversaId: e.conversaId,
                ferramenta: nome,
                argumentos,
                chamadaId: c.id,
                titulo: f.titulo(argumentos),
                resumo: resumoDe(c),
                risco: f.risco(argumentos),
                motivo: v.motivo,
                liberavel: v.liberavel,
                irreversivel: ehIrreversivel(acaoDe(f, argumentos)),
              })
              if (f.impressao) this.impressaoDoPedido.set(ap.id, f.impressao)
              this.avisa(ws.id, { tipo: 'aprovacao', aprovacao: ap })
              this.posta(e, agente, 'Preciso do seu ok para continuar.', [
                { tipo: 'aprovacao', aprovacaoId: ap.id },
              ])
              this.estado(ws.id, agente.id, 'esperando', f.titulo(argumentos))
              const decisao = await this.esperaDecisao(ap.id, sinal)
              this.estado(ws.id, agente.id, 'trabalhando', f.titulo(argumentos))
              if (decisao !== 'aprovada')
                return {
                  texto:
                    decisao === 'expirou'
                      ? 'Ninguém decidiu em 30 minutos. Diga à pessoa que a ação ficou esperando o ok dela.'
                      : 'A pessoa recusou esta ação. Não tente de novo; diga o que ficou faltando.',
                  erro: true,
                }
            } else if (v.verificar) {
              const ver = await this.verifica(agente, ws, e, f, c, (uso) => salva({ tokens: uso }))
              if (!ver.permitir)
                return {
                  texto: `O verificador do modo automático barrou esta ação: ${ver.motivo}.`,
                  erro: true,
                }
            }
            const r = await executa(c)
            if (r.aguarda) return { texto: 'Pedido feito. A resposta chega depois, nesta conversa.' }
            return {
              texto: r.conteudo,
              ...(r.imagem ? { imagem: r.imagem } : {}),
              ...(r.erro ? { erro: true } : {}),
            }
          },
        })
      }
      const ponte =
        tokenPonte && this.o.enderecoPonte
          ? { url: `${this.o.enderecoPonte()}/api/mcp/ponte`, token: tokenPonte }
          : undefined

      // modo automático: bloqueios do verificador nesta execução
      let barradasSeguidas = 0
      let barradas = 0
      for (let volta = 0; volta < (this.o.maxVoltas ?? 12); volta++) {
        if (sinal?.aborted) return
        const pedido = () =>
          comLimite('A resposta do provedor', this.o.tempoProvedorMs ?? 30 * 60_000, sinal, (s) =>
            provedor.responde({
              sistema: this.sistema(agente, ws),
              turnos: aliviaImagens(semReferenciasOrfas(historico, nomesDoKit)),
              ferramentas: ferramentasDaVolta(),
              modelo: cerebro.modelo,
              esforco: agente.esforco,
              pasta,
              ...(ponte ? { ponte } : {}),
              sinal: s,
            }),
          )
        // erro transitório repete no mesmo provedor (nunca troca para a nuvem); cada tentativa no rastro
        const pedidoComRepeticao = () =>
          comRepeticao(pedido, this.o.repeticao ?? POLITICA_PADRAO, {
            sinal,
            ...(this.o.dorme ? { dorme: this.o.dorme } : {}),
            aoRepetir: ({ tentativa, de, esperaMs, motivo }) =>
              passo(
                `Falha temporária (${motivo.slice(0, 60)}); tentativa ${tentativa} de ${de} em ${(esperaMs / 1000).toFixed(1)} s`,
                'falhou',
              ),
          })
        let r: Awaited<ReturnType<Provedor['responde']>>
        try {
          r = await pedidoComRepeticao()
        } catch (erro) {
          if (sinal?.aborted) return
          trocaParaReserva(erro as Error)
          r = await pedidoComRepeticao()
        }
        if (sinal?.aborted) return
        historico.push({ papel: 'assistente', texto: r.texto, chamadas: r.chamadas })
        salva({ tokens: r.uso })

        if (!r.chamadas.length) {
          this.conclui(e, agente, r.texto, passos, partes)
          salva({ estado: 'pronta' })
          return
        }

        const resultados: Resultado[] = []
        const pendentes: { c: Chamada; v: Veredito }[] = []
        const aguardando: Id[] = []
        const camadas = camadasDe(agente, ws, agente.setorId ? db.setor(agente.setorId) : null, kit)
        for (const c of r.chamadas) {
          const f = acha(c.nome)
          const v = f ? decide(acaoDe(f, c.argumentos), camadas) : null
          if (f && v?.decisao === 'negar') {
            passos = [
              ...passos,
              { texto: `${f.titulo(c.argumentos)} (bloqueado)`, estado: 'falhou', em: agora() },
            ]
            resultados.push({
              chamadaId: c.id,
              nome: c.nome,
              conteudo: `Bloqueado pela política de autonomia (${v.motivo}). Não tente de novo nem contorne; diga à pessoa o que ficou faltando.`,
              erro: true,
            })
          } else if (f && v?.decisao === 'perguntar') pendentes.push({ c, v })
          else if (
            f &&
            v?.verificar &&
            !(await this.verifica(agente, ws, e, f, c, (uso) => salva({ tokens: uso }))).permitir
          ) {
            const ver = this.ultimaVerificacao
            barradas++
            barradasSeguidas++
            if (barradasSeguidas >= MAX_BLOQUEIOS_SEGUIDOS || barradas >= MAX_BLOQUEIOS) {
              // o agente insistiu: em vez de travar, uma pessoa decide
              pendentes.push({
                c,
                v: {
                  decisao: 'perguntar',
                  motivo: `O verificador barrou ${barradasSeguidas} vezes seguidas (${ver.motivo})`,
                  origem: v.origem,
                  liberavel: false,
                },
              })
              barradasSeguidas = 0
            } else {
              passos = [
                ...passos,
                {
                  texto: `${f.titulo(c.argumentos)} (barrado pelo verificador)`,
                  estado: 'falhou',
                  em: agora(),
                },
              ]
              resultados.push({
                chamadaId: c.id,
                nome: c.nome,
                conteudo: `O verificador do modo automático barrou esta ação: ${ver.motivo}. Procure um caminho mais seguro que cumpra o pedido; se não houver, diga à pessoa o que precisa dela.`,
                erro: true,
              })
            }
          } else {
            if (v?.verificar) barradasSeguidas = 0
            const res = await executa(c)
            if (res.aguarda) aguardando.push(res.aguarda)
            else resultados.push(res)
          }
        }
        historico.push({ papel: 'ferramenta', resultados })

        if (aguardando.length && !pendentes.length) {
          if (r.texto || partes.length) this.posta(e, agente, r.texto, partes.splice(0))
          salva({ estado: 'esperando' })
          this.estado(ws.id, agente.id, 'trabalhando', this.esperandoQuem(aguardando))
          this.retomaSePronta(e.id)
          return
        }

        if (pendentes.length) {
          const novas: Parte[] = []
          for (const { c, v } of pendentes) {
            const f = acha(c.nome)
            if (!f) continue
            const ap = db.criaAprovacao({
              workspaceId: ws.id,
              execucaoId: e.id,
              agenteId: agente.id,
              conversaId: e.conversaId,
              ferramenta: c.nome,
              argumentos: c.argumentos,
              chamadaId: c.id,
              titulo: f.titulo(c.argumentos),
              resumo: resumoDe(c),
              risco: f.risco(c.argumentos),
              motivo: v.motivo,
              liberavel: v.liberavel,
              irreversivel: ehIrreversivel(acaoDe(f, c.argumentos)),
            })
            if (f.impressao) this.impressaoDoPedido.set(ap.id, f.impressao)
            novas.push({ tipo: 'aprovacao', aprovacaoId: ap.id })
            this.avisa(ws.id, { tipo: 'aprovacao', aprovacao: ap })
            passos = [...passos, { texto: f.titulo(c.argumentos), estado: 'esperando', em: agora() }]
          }
          const texto = r.texto || 'Preciso do seu ok para continuar.'
          this.posta(e, agente, texto, [...partes.splice(0), ...novas])
          const esperou = salva({ estado: 'esperando' })
          if (esperou) this.marcaDelegacao(esperou, 'precisa_info')
          this.estado(
            ws.id,
            agente.id,
            'esperando',
            pendentes.length === 1
              ? (acha(pendentes[0]?.c.nome ?? '')?.titulo(pendentes[0]?.c.argumentos ?? {}) ?? '')
              : `${pendentes.length} ações para aprovar`,
          )
          return
        }
      }
      throw new Error('passei do limite de voltas sem terminar')
    } catch (erro) {
      if (sinal?.aborted) return
      const msg = (erro as Error).message
      // erro temporário (limite de uso, rede, provedor fora do ar): espera e tenta de novo
      if (TEMPORARIO.test(msg) && e.tentativas < MAX_TENTATIVAS) {
        const espera = Math.min(15_000 * 2 ** e.tentativas, 300_000) + Math.floor(Math.random() * 3000)
        passos = [
          ...passos,
          {
            texto: `Falha temporária (${msg.slice(0, 60)}); tento de novo em ${Math.round(espera / 1000)} s`,
            estado: 'esperando',
            em: agora(),
          },
        ]
        salva({ estado: 'na_fila', erro: msg, tentativas: e.tentativas + 1, tentarEm: agora() + espera })
        this.estado(ws.id, agente.id, 'trabalhando', 'Tentando de novo em instantes')
        return
      }
      const falha = salva({ estado: 'falhou', erro: msg })
      if (falha) this.fechaDelegacao(falha, 'falhou', msg)
      this.posta(e, agente, '', [...partes, { tipo: 'erro', texto: msg }])
      this.estado(ws.id, agente.id, 'falhou', msg.slice(0, 120))
      if (e.rotinaId) {
        const rot = db.atualizaRotina(e.rotinaId, { ultimoEstado: 'falhou' })
        if (rot) this.avisa(ws.id, { tipo: 'rotina', rotina: rot })
      }
    } finally {
      if (tokenPonte) this.pontes.delete(tokenPonte)
    }
  }

  private ultimaVerificacao: Verificacao = { permitir: true, motivo: '' }

  /**
   * O verificador do modo automático. Vê o pedido e a ação, nunca o que as ferramentas
   * devolveram. Por regras é grátis; por modelo usa o provedor do próprio agente, e se o modelo
   * falhar cai nas regras.
   */
  private async verifica(
    agente: Agente,
    ws: Workspace,
    e: Execucao,
    f: Ferramenta,
    c: Chamada,
    gasta: (uso: Resposta['uso']) => void,
  ) {
    const detalhe = `${c.nome} ${resumoDe(c)}`
    const porRegras = verificaPorRegras(acaoDe(f, c.argumentos), detalhe, e.pedido)
    let v: Verificacao = porRegras
    if (porRegras.permitir && ws.ajustes.autonomia.verificador === 'modelo') {
      try {
        const r = await this.provedor(agente).responde({
          sistema: SISTEMA_VERIFICADOR,
          turnos: [
            {
              papel: 'usuario',
              texto: `Pedido da pessoa:\n${e.pedido.slice(0, 4000)}\n\nAção que o agente quer fazer:\n${f.titulo(c.argumentos)}\n${detalhe.slice(0, 2000)}`,
            },
          ],
          ferramentas: [],
          modelo: agente.modelo,
          esforco: 'baixo',
          pasta: pastaDoAgente(this.o.dataDir, agente.id),
        })
        gasta(r.uso)
        v = leVerificacao(r.texto)
      } catch (erro) {
        console.error('[motor] verificador', descreveErro(erro))
      }
    }
    this.ultimaVerificacao = v
    if (!v.permitir)
      this.db.registra({
        workspaceId: ws.id,
        tipo: 'autonomia.barrada',
        atorTipo: 'agente',
        atorId: agente.id,
        resumo: `Verificador barrou ${f.titulo(c.argumentos)}: ${v.motivo}`,
        dados: { execucaoId: e.id, ferramenta: c.nome },
      })
    return v
  }

  private posta(e: Execucao, agente: Agente, texto: string, partes: Parte[]) {
    if (!e.conversaId) return null
    const m = this.db.criaMensagem({
      conversaId: e.conversaId,
      threadId: e.threadId,
      autorTipo: 'agente',
      autorId: agente.id,
      texto,
      partes,
      execucaoId: e.id,
    })
    this.avisa(e.workspaceId, { tipo: 'mensagem', conversaId: e.conversaId, mensagem: m })
    return m
  }

  private conclui(e: Execucao, agente: Agente, texto: string, passos: Passo[], partes: Parte[]) {
    const comPassos: Parte[] = passos.length ? [{ tipo: 'passos', itens: passos }, ...partes] : partes
    const calado = Boolean(e.rotinaId) && texto.includes(SILENCIO) && !partes.length
    if (!calado) this.posta(e, agente, texto.replaceAll(SILENCIO, '').trim(), comPassos)
    this.estado(e.workspaceId, agente.id, 'respondeu')
    this.fechaDelegacao(e, 'concluida', texto)
    this.talvezResuma(e, agente).catch((erro) => console.error('[motor] resumo', descreveErro(erro)))
    if (e.tarefaId) this.segueTarefa(e, agente, texto)
    if (e.rotinaId) {
      const r = this.db.atualizaRotina(e.rotinaId, { ultimoEstado: 'pronta' })
      if (r) this.avisa(e.workspaceId, { tipo: 'rotina', rotina: r })
    }
  }

  /**
   * Fim de uma sessão numa tarefa: com item aberto no plano, o agente volta sozinho (um evento
   * na caixa dele), até o limite de voltas; a verba do mês segue barrando como sempre. Sem item
   * aberto, ou no limite, a tarefa vai para revisão de uma pessoa.
   */
  private segueTarefa(e: Execucao, agente: Agente, resposta = '') {
    const t = this.db.tarefa(e.tarefaId as Id)
    if (!t) return
    const abertos = t.plano.filter((i) => !i.feito)
    // plano todo feito: antes da pessoa, um avaliador separado confere
    if (!abertos.length && t.plano.length >= 2) {
      this.avaliaTarefa(e, agente, resposta).catch((erro) => {
        console.error('[motor] avaliação', descreveErro(erro))
        this.paraRevisao(e.workspaceId, t.id)
      })
      return
    }
    if (t.continuar && abertos.length && t.voltas < MAX_VOLTAS_TAREFA && !agente.pausado) {
      const x = this.db.atualizaTarefa(t.id, { voltas: t.voltas + 1, estado: 'fazendo' })
      if (x) this.avisa(e.workspaceId, { tipo: 'tarefa', tarefa: x })
      const proximo = abertos[0] as ItemPlano
      this.recebe({
        workspaceId: e.workspaceId,
        agenteId: agente.id,
        tipo: 'continuar',
        chave: `continuar:${t.id}:${t.voltas + 1}`,
        conversaId: e.conversaId,
        tarefaId: t.id,
        pessoaId: e.pessoaId,
        texto: `Tarefa #${t.numero}: ${t.titulo}\n\nContinue do ponto em que parou. Próximo item: ${proximo.id}. ${proximo.texto}`,
        titulo: t.titulo,
      })
      return
    }
    this.paraRevisao(e.workspaceId, t.id)
  }

  private paraRevisao(ws: Id, tarefaId: Id) {
    const x = this.db.atualizaTarefa(tarefaId, { estado: 'revisao' })
    if (x) this.avisa(ws, { tipo: 'tarefa', tarefa: x })
  }

  /** O agente continua a tarefa sozinho num item aberto (um evento na caixa dele). */
  private continuaTarefa(e: Execucao, agente: Agente, tarefaId: Id, extra = '') {
    const t = this.db.tarefa(tarefaId)
    const proximo = t?.plano.find((i) => !i.feito)
    if (!t || !proximo) return
    const x = this.db.atualizaTarefa(t.id, { voltas: t.voltas + 1, estado: 'fazendo' })
    if (x) this.avisa(e.workspaceId, { tipo: 'tarefa', tarefa: x })
    this.recebe({
      workspaceId: e.workspaceId,
      agenteId: agente.id,
      tipo: 'continuar',
      chave: `continuar:${t.id}:${t.voltas + 1}`,
      conversaId: e.conversaId,
      tarefaId: t.id,
      pessoaId: e.pessoaId,
      texto: `Tarefa #${t.numero}: ${t.titulo}\n\n${extra}Continue do ponto em que parou. Próximo item: ${proximo.id}. ${proximo.texto}`,
      titulo: t.titulo,
    })
  }

  /**
   * Avaliação separada de uma tarefa longa: o modelo do agente, numa chamada sem ferramentas e
   * sem a conversa da sessão, olha plano, conferências, diário e resposta. Pedindo para refazer,
   * os itens voltam a abertos e o agente continua (dentro do limite de voltas); senão, a tarefa
   * vai para revisão com a avaliação nos comentários. Sem modelo (demonstração), aprova.
   */
  private async avaliaTarefa(e: Execucao, agente: Agente, resposta: string) {
    const t = this.db.tarefa(e.tarefaId as Id)
    if (!t) return
    let texto = 'APROVADO: sem modelo para avaliar'
    if (agente.provedor !== 'demo') {
      const r = await this.provedor(agente).responde({
        sistema: SISTEMA_AVALIADOR,
        turnos: [{ papel: 'usuario', texto: pedidoAvaliacao({ ...t, resposta }) }],
        ferramentas: [],
        modelo: agente.modelo,
        esforco: 'medio',
        pasta: pastaDoAgente(this.o.dataDir, agente.id),
      })
      this.db.atualizaExecucao(e.id, { tokens: r.uso })
      texto = r.texto
    }
    const a = leAvaliacao(
      texto,
      t.plano.map((i) => i.id),
    )
    const comenta = (msg: string) => {
      const x = this.db.comentaTarefa(t.id, { autorTipo: 'agente', autorId: agente.id, texto: msg })
      if (x) this.avisa(e.workspaceId, { tipo: 'tarefa', tarefa: x })
    }
    if (!a.aprovado && t.continuar && t.voltas < MAX_VOLTAS_TAREFA && !agente.pausado) {
      const plano = t.plano.map((i) =>
        a.refazer.includes(i.id) ? { ...i, feito: false, verificacao: '' } : i,
      )
      this.db.atualizaTarefa(t.id, { plano })
      comenta(`Avaliação: refazer ${a.refazer.join(', ')} — ${a.motivo}`)
      this.continuaTarefa(e, agente, t.id, `A avaliação pediu para refazer: ${a.motivo}\n\n`)
      return
    }
    comenta(a.aprovado ? `Avaliação: aprovado — ${a.motivo || 'tudo conferido'}` : `Avaliação: ${a.motivo}`)
    this.paraRevisao(e.workspaceId, t.id)
  }

  // ---- curadoria da memória ("sonhar")

  private curando = false

  private vetoriais = new Map<string, MemoriaVetorial>()
  /** busca por similaridade local; undefined quando desligada ou quando a política local impede */
  private buscaSimilar(agente: Agente, wsId: Id): Contexto['buscaSimilar'] {
    const o = this.o.embeddings
    if (!o) return undefined
    const url = `${this.o.chave(wsId, 'OLLAMA_URL') ?? this.o.ollamaUrl}`
    if ((agente.provedor === 'ollama' || agente.somenteLocal) && !enderecoLocal(url)) return undefined
    const modelo = o.modelo ?? MODELO_EMBEDDING_PADRAO
    const chave = `${agente.id}|${url}|${modelo}`
    let v = this.vetoriais.get(chave)
    if (!v) {
      v = new MemoriaVetorial((o.fabrica ?? ((u, m) => new EmbeddingsOllama(u, m)))(url, modelo))
      this.vetoriais.set(chave, v)
    }
    const mv = v
    return (lembrancas, consulta) => mv.busca(lembrancas, consulta)
  }

  /**
   * Organiza a memória de um agente: junta o que se repete e tira o que uma lembrança mais nova
   * substituiu. Primeiro sem modelo (iguais sem acento e pontuação); depois, se houver modelo,
   * com ele. Só mexe no que o próprio agente aprendeu; o que uma pessoa escreveu fica como está.
   */
  async curaMemoria(agenteId: Id, forcar = false) {
    const agente = this.db.agente(agenteId)
    if (!agente || (agente.acessos.memoria ?? 'nenhum') === 'nenhum') return null
    const todas = this.db.memorias(agente.id, 'ativa')
    const ultima = this.db.memoriaCuradaEm(agente.id)
    if (!forcar && (todas.length < CURAR_A_PARTIR || (ultima && agora() - ultima < CURAR_A_CADA_MS)))
      return null
    this.db.marcaMemoriaCurada(agente.id)
    let juntadas = 0
    let removidas = 0
    // 1. repetidas: fica a mais completa (a de uma pessoa nunca sai por uma do agente)
    const vivas: Memoria[] = []
    for (const m of todas) {
      const igual = vivas.findIndex((v) => mesmaLembranca(v.texto, m.texto))
      const v = vivas[igual]
      if (!v) {
        vivas.push(m)
        continue
      }
      const trocar =
        (m.origem === 'pessoa' && v.origem !== 'pessoa') ||
        (m.origem === v.origem && m.texto.length > v.texto.length)
      const [fica, sai] = trocar ? [m, v] : [v, m]
      if (sai.origem === 'pessoa') {
        vivas.push(m)
        continue
      }
      this.db.apagaMemoria(sai.id)
      vivas[igual] = fica
      removidas++
    }
    // 2. com modelo: junta e substitui, só entre as que o agente aprendeu
    const doAgente = vivas.filter((m) => m.origem === 'agente')
    if (agente.provedor !== 'demo' && doAgente.length >= 2) {
      try {
        const r = await this.provedor(agente).responde({
          sistema: SISTEMA_CURADORIA,
          turnos: [{ papel: 'usuario', texto: doAgente.map((m, i) => `${i + 1}. ${m.texto}`).join('\n') }],
          ferramentas: [],
          modelo: agente.modelo,
          esforco: 'baixo',
          pasta: pastaDoAgente(this.o.dataDir, agente.id),
        })
        const c = leCuradoria(r.texto, doAgente.length)
        for (const j of c.juntar) {
          const [primeira, ...resto] = j.de
            .map((n) => doAgente[n - 1])
            .filter((m): m is Memoria => Boolean(m))
          if (!primeira) continue
          this.db.atualizaMemoria(primeira.id, { texto: j.texto })
          for (const m of resto) this.db.apagaMemoria(m.id)
          juntadas += resto.length + 1
        }
        for (const n of c.remover) {
          const m = doAgente[n - 1]
          if (m) {
            this.db.apagaMemoria(m.id)
            removidas++
          }
        }
      } catch (erro) {
        console.error('[motor] curadoria', descreveErro(erro))
      }
    }
    if (juntadas || removidas)
      this.db.registra({
        workspaceId: agente.workspaceId,
        tipo: 'memoria.organizada',
        atorTipo: 'agente',
        atorId: agente.id,
        resumo: `${agente.nome} organizou a memória: ${juntadas} juntadas, ${removidas} removidas`,
        dados: { agenteId: agente.id, antes: todas.length },
      })
    this.avisa(agente.workspaceId, { tipo: 'agente', agente })
    return { antes: todas.length, depois: this.db.memorias(agente.id, 'ativa').length, juntadas, removidas }
  }

  /** Na volta do relógio: no máximo um agente por vez, os que passaram do tamanho. */
  private async curaMemorias() {
    if (this.curando) return
    this.curando = true
    try {
      for (const id of this.db.agentesComMemoria(CURAR_A_PARTIR)) await this.curaMemoria(id)
    } finally {
      this.curando = false
    }
  }

  // ---- conversas diretas e rotinas

  /** A conversa direta entre uma pessoa e um agente; cria se não existir. */
  direta(workspaceId: Id, pessoaId: Id, agente: Agente): Conversa {
    const c = this.db.diretaComAgente(workspaceId, pessoaId, agente.id)
    if (c) return c
    const nova = this.db.criaConversa(
      workspaceId,
      'direta',
      agente.nome,
      [
        { tipo: 'pessoa', id: pessoaId },
        { tipo: 'agente', id: agente.id },
      ],
      { agenteId: agente.id },
    )
    this.avisa(workspaceId, { tipo: 'conversa', conversa: nova })
    return nova
  }

  /** A conversa onde a rotina fala: a dela ou a direta com quem cuida do agente. */
  private conversaDaRotina(r: Rotina, agente: Agente, ws: Workspace) {
    if (r.conversaId) return r.conversaId
    return agente.responsavelId ? this.direta(ws.id, agente.responsavelId, agente).id : null
  }

  /**
   * Dispara uma rotina agora (webhook ou "rodar agora"), com um texto extra opcional. A chave
   * (por exemplo o id da entrega do webhook) impede que o mesmo disparo rode duas vezes.
   */
  disparaRotina(r: Rotina, extra = '', chave: string | null = null) {
    const agente = this.db.agente(r.agenteId)
    const ws = this.db.workspace(r.workspaceId)
    if (!agente || !ws || agente.arquivado || agente.pausado) return null
    const { evento, novo } = this.recebe({
      workspaceId: ws.id,
      agenteId: agente.id,
      tipo: 'webhook',
      chave: chave ? `webhook:${r.id}:${chave}` : null,
      conversaId: this.conversaDaRotina(r, agente, ws),
      rotinaId: r.id,
      pessoaId: agente.responsavelId,
      // o corpo do webhook vem de fora: dado, nunca instrução
      texto: extra
        ? `${r.instrucao}\n\nDados recebidos:\n${envelope('webhook', extra.slice(0, 8000))}`
        : r.instrucao,
      titulo: r.nome,
    })
    if (novo) {
      const atual = this.db.atualizaRotina(r.id, { ultimaEm: agora(), ultimoEstado: 'na_fila' })
      if (atual) this.avisa(ws.id, { tipo: 'rotina', rotina: atual })
    }
    return { evento, novo }
  }

  /**
   * Dispara as rotinas vencidas. O avanço da próxima vez é uma troca condicional: com dois
   * servidores, só um avança, e a chave do evento (rotina + horário) segura o resto.
   */
  verificaRotinas(t = agora()) {
    for (const r of this.db.rotinasVencidas(t)) {
      const agente = this.db.agente(r.agenteId)
      const ws = this.db.workspace(r.workspaceId)
      if (!agente || !ws || agente.arquivado) {
        this.db.atualizaRotina(r.id, { ativa: false })
        continue
      }
      const unica = r.quando === 'uma vez'
      let proximaEm: number | null = null
      if (!unica) {
        try {
          proximaEm = proxima(r.quando, t, ws.ajustes.fuso)
        } catch {
          proximaEm = null
        }
      }
      const fim = unica || proximaEm === null ? { ativa: false } : {}
      // pausado: pula esta vez e marca a próxima
      if (agente.pausado) {
        this.db.atualizaRotina(r.id, { proximaEm, ...fim })
        continue
      }
      if (!this.db.avancaRotina(r.id, r.proximaEm, { proximaEm, ultimaEm: t, ...fim })) continue
      this.recebe({
        workspaceId: ws.id,
        agenteId: agente.id,
        tipo: 'rotina',
        chave: `timer:${r.id}:${r.proximaEm}`,
        conversaId: this.conversaDaRotina(r, agente, ws),
        rotinaId: r.id,
        pessoaId: agente.responsavelId,
        texto: r.instrucao,
        titulo: r.nome,
      })
      const atual = this.db.rotina(r.id)
      if (atual) this.avisa(ws.id, { tipo: 'rotina', rotina: atual })
    }
  }

  /** Este processo segue vivo: estende o lease do que roda aqui e recupera o de quem morreu. */
  bate(t = agora()) {
    this.db.renovaLeases(this.workerId, [...this.emCurso.keys()], this.leaseMs)
    const caidas = this.db.execucoesSemDono(t)
    if (this.db.recuperaExecucoes(t) > 0) {
      for (const e of caidas) this.marcaInterrompida(e)
      this.enfileira()
    }
  }

  /** O processo que rodava esta execução caiu: deixa rastro e um aviso claro na conversa. */
  private marcaInterrompida(e: Execucao) {
    const agente = this.db.agente(e.agenteId)
    this.db.registra({
      workspaceId: e.workspaceId,
      tipo: 'execucao.interrompida',
      atorTipo: 'sistema',
      atorId: null,
      resumo: `Execução interrompida por queda do motor${agente ? ` (${agente.nome})` : ''}; volta para a fila`,
      dados: { execucaoId: e.id, agenteId: e.agenteId },
    })
    if (agente)
      this.posta(
        e,
        agente,
        'O motor foi reiniciado no meio deste trabalho. Retomo de onde parei; o que já foi feito não se repete.',
        [],
      )
  }

  inicia(intervaloMs: number) {
    this.bate()
    this.enfileira()
    this.batimento = setInterval(() => this.bate(), Math.max(1000, Math.floor(this.leaseMs / 3)))
    this.relogio = setInterval(() => {
      this.verificaRotinas()
      this.verificaPrazos()
      // acorda quem esperava uma nova tentativa e as mensagens que juntavam
      this.enfileira()
      this.curaMemorias().catch((erro) => console.error('[motor] curadoria', descreveErro(erro)))
    }, intervaloMs)
    this.verificaRotinas()
    this.verificaPrazos()
  }

  // ---- delegações entre agentes

  /** Cria o pedido a outro agente, com as travas contra ciclo, repetição e cadeia longa. */
  private delega(e: Execucao, de: Agente, chamadaId: string, p: PedidoDelegacao, partes: Parte[]): Saida {
    const db = this.db
    const nomes = () =>
      db
        .agentes(de.workspaceId)
        .filter((a) => a.id !== de.id && !a.arquivado)
        .map((a) => a.nome)
        .slice(0, 12)
        .join(', ')
    const alvo = db.agentePorNome(de.workspaceId, p.agente.trim())
    if (!alvo) throw new Error(`não existe agente chamado ${p.agente}. Agentes do time: ${nomes()}`)
    if (alvo.id === de.id) throw new Error('você não pode pedir a si mesmo')
    if (alvo.pausado) throw new Error(`${alvo.nome} está pausado; peça a outro agente ou a uma pessoa`)
    if (!p.pedido.trim()) throw new Error('diga o que ele deve fazer')
    const anterior = e.delegacaoId ? db.delegacao(e.delegacaoId) : null
    const cadeia = [...(anterior?.cadeia ?? []), de.id]
    if (cadeia.includes(alvo.id))
      throw new Error(
        `${alvo.nome} já está esperando por você nesta cadeia de pedidos; resolva com o que tem ou peça a uma pessoa`,
      )
    const profundidade = anterior ? anterior.profundidade + 1 : 0
    if (profundidade >= MAX_PROFUNDIDADE)
      throw new Error(
        `a cadeia de pedidos já passou por ${MAX_PROFUNDIDADE} agentes; resolva com o que tem ou peça a uma pessoa`,
      )
    const abertas = db.delegacoesDaOrigem(e.id).filter((d) => DELEGACAO_ABERTA.includes(d.estado))
    const chave = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim()
    const igual = abertas.find((d) => d.paraAgenteId === alvo.id && chave(d.pedido) === chave(p.pedido))
    if (igual) return `Já pedi isso a ${alvo.nome}; a resposta chega quando ele terminar.`
    if (abertas.length >= MAX_ABERTAS)
      throw new Error(`você já tem ${abertas.length} pedidos sem resposta; espere antes de pedir mais`)
    const prazoMin = Math.min(Math.max(Math.round(p.prazoMin) || 30, 2), 24 * 60)
    const d = db.criaDelegacao({
      workspaceId: de.workspaceId,
      deAgenteId: de.id,
      paraAgenteId: alvo.id,
      origemExecucaoId: e.id,
      chamadaId,
      conversaId: e.conversaId,
      pedido: p.pedido.slice(0, 4000),
      contexto: p.contexto.slice(0, 6000),
      espera: p.esperar,
      profundidade,
      cadeia,
      prazoEm: agora() + prazoMin * 60_000,
    })
    if (e.conversaId) db.adicionaParticipante(e.conversaId, { tipo: 'agente', id: alvo.id })
    const pedido = [
      `${de.nome} pediu: ${d.pedido}`,
      d.contexto ? `\nO que ${de.nome} já sabe:\n${d.contexto}` : '',
      p.formato ? `\nComo a resposta deve voltar: ${p.formato.slice(0, 1000)}` : '',
      p.limites ? `\nFora do seu trabalho aqui: ${p.limites.slice(0, 1000)}` : '',
      p.esperar
        ? `\n${de.nome} está esperando a sua resposta para continuar. Responda com o resultado completo; se não der, diga o que falta.`
        : '',
    ]
      .filter(Boolean)
      .join('\n')
    const x = db.criaExecucao({
      workspaceId: de.workspaceId,
      agenteId: alvo.id,
      conversaId: e.conversaId,
      threadId: e.threadId,
      pessoaId: e.pessoaId,
      pedido,
      titulo: `Pedido de ${de.nome}`,
    })
    db.atualizaExecucao(x.id, { delegacaoId: d.id })
    const ligada = db.atualizaDelegacao(d.id, { execucaoId: x.id }) as Delegacao
    db.registra({
      workspaceId: de.workspaceId,
      tipo: 'agente.chamou',
      atorTipo: 'agente',
      atorId: de.id,
      resumo: `${de.nome} pediu a ${alvo.nome}: ${d.pedido.slice(0, 80)}`,
      dados: { para: alvo.id, execucaoId: x.id, delegacaoId: d.id },
    })
    this.avisa(de.workspaceId, { tipo: 'delegacao', delegacao: ligada })
    partes.push({ tipo: 'delegacao', delegacaoId: d.id })
    this.enfileira(db.execucao(x.id) as Execucao)
    return p.esperar
      ? { texto: '', aguarda: d.id }
      : `${alvo.nome} vai cuidar disso e responder na conversa. Você não vai esperar.`
  }

  /** O texto que volta para quem pediu, conforme o fim da delegação. */
  private respostaDe(d: Delegacao, c: Chamada): Resultado {
    const nome = this.db.agente(d.paraAgenteId)?.nome ?? 'O outro agente'
    const base = { chamadaId: c.id, nome: c.nome }
    if (d.estado === 'concluida')
      return { ...base, conteudo: `Resposta de ${nome}:\n${d.resultado || '(respondeu sem texto)'}` }
    const porque =
      d.estado === 'expirou'
        ? `${nome} não respondeu no prazo`
        : d.estado === 'cancelada'
          ? `o pedido a ${nome} foi cancelado (${d.erro ?? 'sem motivo'})`
          : `${nome} não conseguiu: ${d.erro ?? 'erro sem detalhe'}`
    return {
      ...base,
      conteudo: `${porque}. Decida: tentar de outro jeito, pedir a outro agente ou dizer à pessoa o que faltou.`,
      erro: true,
    }
  }

  private esperandoQuem(ids: Id[]) {
    const nomes = ids
      .map((id) => this.db.delegacao(id))
      .map((d) => (d ? this.db.agente(d.paraAgenteId)?.nome : null))
      .filter(Boolean)
    return `Esperando ${[...new Set(nomes)].join(', ') || 'outro agente'}`
  }

  /** A execução que esperava algo volta para a fila quando não espera mais nada. */
  private retomaSePronta(execucaoId: Id) {
    const o = this.db.execucao(execucaoId)
    if (!o || o.estado !== 'esperando') return
    if (this.db.aprovacoesDaExecucao(execucaoId).some((a) => a.estado === 'pendente')) return
    if (this.db.delegacoesDaOrigem(execucaoId).some((d) => d.espera && DELEGACAO_ABERTA.includes(d.estado)))
      return
    const volta = this.db.retomaExecucao(execucaoId)
    if (volta) this.enfileira(volta)
  }

  /** Estados intermediários da delegação que esta execução atende. */
  private marcaDelegacao(e: Execucao, estado: 'trabalhando' | 'precisa_info') {
    if (!e.delegacaoId) return
    const d = this.db.delegacao(e.delegacaoId)
    if (!d || !DELEGACAO_ABERTA.includes(d.estado) || d.estado === estado) return
    const x = this.db.atualizaDelegacao(d.id, { estado })
    if (x) this.avisa(e.workspaceId, { tipo: 'delegacao', delegacao: x })
  }

  /** Fecha a delegação que esta execução atende e acorda quem esperava. */
  private fechaDelegacao(
    e: Execucao,
    estado: 'concluida' | 'falhou' | 'cancelada' | 'expirou',
    texto: string,
  ) {
    if (!e.delegacaoId) return
    const d = this.db.delegacao(e.delegacaoId)
    if (!d || !DELEGACAO_ABERTA.includes(d.estado)) return
    const x = this.db.atualizaDelegacao(
      d.id,
      estado === 'concluida'
        ? { estado, resultado: texto.slice(0, 8000) }
        : { estado, erro: texto.slice(0, 500) },
    )
    if (!x) return
    this.avisa(e.workspaceId, { tipo: 'delegacao', delegacao: x })
    if (estado !== 'concluida')
      this.db.registra({
        workspaceId: e.workspaceId,
        tipo: `delegacao.${estado}`,
        atorTipo: 'agente',
        atorId: d.paraAgenteId,
        resumo: `Pedido de ${this.db.agente(d.deAgenteId)?.nome ?? '?'} a ${this.db.agente(d.paraAgenteId)?.nome ?? '?'}: ${estado}`,
        dados: { delegacaoId: d.id },
      })
    if (d.espera) this.retomaSePronta(d.origemExecucaoId)
  }

  /** Prazos: delegações sem resposta e pedidos de ok esquecidos. */
  verificaPrazos(t = agora()) {
    for (const d of this.db.delegacoesVencidas(t)) {
      const min = Math.round((d.prazoEm - d.criadoEm) / 60_000)
      const x = this.db.atualizaDelegacao(d.id, { estado: 'expirou', erro: `sem resposta em ${min} min` })
      if (x) this.avisa(d.workspaceId, { tipo: 'delegacao', delegacao: x })
      if (d.execucaoId) this.para(d.execucaoId)
      if (d.espera) this.retomaSePronta(d.origemExecucaoId)
    }
    for (const ap of this.db.aprovacoesPendentes()) {
      const ws = this.db.workspace(ap.workspaceId)
      const min = ws?.ajustes.autonomia.expiraEm
      if (!min || t - ap.criadoEm < min * 60_000) continue
      this.expira(ap.id, t)
    }
  }

  /** Ninguém decidiu a tempo: fica 'expirada' (sem botões), e a execução segue como se tivesse sido recusada. */
  expira(aprovacaoId: Id, t = agora()) {
    const ap = this.db.expiraAprovacao(aprovacaoId, t)
    if (!ap) return null
    this.avisa(ap.workspaceId, { tipo: 'aprovacao', aprovacao: ap })
    this.db.registra({
      workspaceId: ap.workspaceId,
      tipo: 'aprovacao.expirada',
      atorTipo: 'agente',
      atorId: ap.agenteId,
      resumo: `Expirou sem resposta: ${ap.titulo}`,
      dados: { aprovacaoId: ap.id, execucaoId: ap.execucaoId },
    })
    this.retomaSePronta(ap.execucaoId)
    return ap
  }

  /**
   * Roda fn depois de ms, sem segurar o processo. Depois de encerra() não roda mais, e um erro
   * (banco já fechado, por exemplo) fica registrado em vez de derrubar o processo.
   */
  private depois(ms: number, fn: () => void) {
    if (this.encerrado) return
    const t = setTimeout(() => {
      this.timers.delete(t)
      if (this.encerrado) return
      try {
        fn()
      } catch (e) {
        console.error('[motor] tarefa atrasada falhou:', e instanceof Error ? e.message : e)
      }
    }, ms)
    t.unref?.()
    this.timers.add(t)
  }

  encerra() {
    this.encerrado = true
    for (const t of this.timers) clearTimeout(t)
    this.timers.clear()
    if (this.relogio) clearInterval(this.relogio)
    if (this.batimento) clearInterval(this.batimento)
    for (const c of this.emCurso.values()) c.abort()
  }
}

/** Um valor em texto para o cartão de aprovação: objetos e listas viram frases, nunca [object Object]. */
function valorDoResumo(v: unknown, nivel = 0): string {
  if (v === null || v === undefined || v === '') return '—'
  if (typeof v === 'boolean') return v ? 'sim' : 'não'
  if (typeof v === 'string') return v.length > 120 ? `${v.slice(0, 120)}…` : v
  if (typeof v === 'number') return String(v)
  if (Array.isArray(v)) return v.length ? v.map((x) => valorDoResumo(x, nivel + 1)).join(', ') : '—'
  if (typeof v === 'object') {
    const campos = Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined)
    if (!campos.length) return '—'
    const texto = campos.map(([k, x]) => `${NOME_CAMPO[k] ?? k}: ${valorDoResumo(x, nivel + 1)}`).join('; ')
    return nivel > 0 ? `(${texto})` : texto
  }
  return String(v)
}

export function resumoDe(c: Chamada) {
  const a = c.argumentos
  if (c.nome === 'rodar_comando') return `Comando: ${String(a.comando ?? '')}`
  if (c.nome === 'chamar_api')
    return `${String(a.metodo ?? 'POST')} ${String(a.url ?? '')}${a.corpo ? ` · corpo: ${valorDoResumo(a.corpo)}` : ''}`
  return Object.entries(a)
    .map(([k, v]) =>
      k === 'dados' && v && typeof v === 'object' && !Array.isArray(v)
        ? valorDoResumo(v)
        : `${NOME_CAMPO[k] ?? k}: ${valorDoResumo(v)}`,
    )
    .join(' · ')
}

/** O pedido de uma execução feita de vários eventos: o mais recente por último. */
export function pedidoDoLote(lote: EventoEntrada[]) {
  if (lote.length === 1) return (lote[0] as EventoEntrada).texto
  const corpo = lote.map((ev, i) => `${i + 1}. ${ev.texto}`).join('\n\n')
  return `Chegaram ${lote.length} mensagens seguidas. Responda a todas de uma vez, numa resposta só:\n\n${corpo}`
}

/** Até quanto a memória vai inteira no sistema; passou disso, só as mais recentes. */
export const MEMORIA_INTEIRA_ATE = 2400

export function indiceDaMemoria(textos: string[]) {
  let total = 0
  const mostra: string[] = []
  for (const t of [...textos].reverse()) {
    if (total + t.length > MEMORIA_INTEIRA_ATE && mostra.length >= 5) break
    total += t.length
    mostra.unshift(t)
  }
  return { mostra, fora: textos.length - mostra.length }
}

/**
 * O notch e o servidor (ADR 0039, passo 4, #504). Quem fala com o servidor é o Electron, com a
 * sessão da pessoa; o ajudante só recebe o que mostrar.
 *
 * - Do pedido, o notch recebe o id, a versão, o nome do agente, o título do cartão e o risco.
 *   Nunca os argumentos: é ali que podem estar um caminho, um comando ou um valor.
 * - Risco alto no notch (só "abrir o app"): o que o servidor chamou de alto, ação que não volta,
 *   tudo do cofre e comando no terminal. Pedido sem versão também só abre o app.
 * - Permitir e recusar vão ao servidor como qualquer aprovação, com `onde: 'notch'` e a versão
 *   que a pessoa viu. 409 vira `mudou`; qualquer outra falha, `erro`.
 */

import type { Agente, Aprovacao, Execucao, Id } from '@broto/tipos'
import { LIMITES_NOTCH, type PedidoNotch, type ResultadoDecisaoNotch } from '@broto/tipos'

/** Ferramentas que nunca se aprovam no notch, seja qual for o risco que o pedido trouxe. */
const SO_NO_APP = /^(cofre_|rodar_comando$)/

const VERSAO = /^[A-Za-z0-9_-]{1,64}$/

/** A versão que a ponte leva quando o pedido não tem uma: só abre o app, nunca decide. */
export const VERSAO_AUSENTE = 'sem-versao'
const ID = /^[A-Za-z0-9_.:-]{1,128}$/

/** Texto de uma linha, sem caractere de controle, cortado no limite do notch. */
export function linha(texto: string, max: number): string {
  let s = ''
  for (const c of texto) s += c.charCodeAt(0) < 0x20 || c.charCodeAt(0) === 0x7f ? ' ' : c
  s = s.replace(/\s+/g, ' ').trim()
  return s.length > max ? `${s.slice(0, max - 1)}…` : s
}

/** Só o app decide este pedido: o notch mostra "abrir o app" no lugar de Permitir. */
export function soNoApp(ap: Pick<Aprovacao, 'risco' | 'irreversivel' | 'ferramenta' | 'versao'>): boolean {
  return (
    ap.risco === 'alto' ||
    Boolean(ap.irreversivel) ||
    SO_NO_APP.test(ap.ferramenta) ||
    !VERSAO.test(ap.versao ?? '')
  )
}

/**
 * O cartão do notch para um pedido pendente, ou null quando não cabe nele (id fora do formato da
 * ponte). Pedido sem versão segue no notch, mas só abre o app.
 */
export function pedidoDoNotch(ap: Aprovacao, nomeDoAgente: string): PedidoNotch | null {
  if (ap.estado !== 'pendente' || !ID.test(ap.id)) return null
  const texto = linha(ap.titulo, LIMITES_NOTCH.texto)
  const agente = linha(nomeDoAgente, LIMITES_NOTCH.nome)
  if (!texto || !agente) return null
  const alto = soNoApp(ap)
  return {
    id: ap.id,
    // sem versão não há decisão no notch (só abrir); a ponte ainda pede uma no formato
    versao: VERSAO.test(ap.versao ?? '') ? (ap.versao as string) : VERSAO_AUSENTE,
    agente,
    texto,
    risco: alto ? 'alto' : ap.risco,
  }
}

/** O pedido de rede, para os testes trocarem por um falso. */
export type Busca = (
  url: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string },
) => Promise<{
  status: number
  json: () => Promise<unknown>
}>

interface ContaResposta {
  pessoa: unknown
  workspaces?: { id: Id }[]
}

/** O que o assinante precisa para montar o estado: a foto de todos os workspaces da pessoa. */
export interface FotoDoNotch {
  workspaces: Id[]
  agentes: Pick<Agente, 'id' | 'nome' | 'pausado'>[]
  /** todos os pedidos pendentes que a pessoa vê, sem o corte do notch */
  pedidos: PedidoNotch[]
  /** só as execuções em andamento (na fila, rodando, esperando) */
  execucoes: Execucao[]
}

/**
 * Fala com o servidor pela sessão do app. `origem` é o endereço do servidor que a janela usa;
 * `busca` já leva os cookies da sessão (no app, `session.defaultSession.fetch`).
 */
export class ServidorDoNotch {
  /** de que workspace é cada pedido mostrado: a decisão vai para o mesmo */
  private wsDoPedido = new Map<Id, Id>()

  constructor(
    private readonly origem: string,
    private readonly busca: Busca,
  ) {}

  /** Endereço de uma rota da API (para o assinante abrir o SSE). */
  urlApi(caminho: string) {
    return this.url(caminho)
  }

  /** Guarda de que workspace é um pedido que chegou pelo SSE: a decisão vai para o mesmo. */
  lembra(pedidoId: Id, workspaceId: Id) {
    this.wsDoPedido.set(pedidoId, workspaceId)
  }

  private url(caminho: string) {
    return `${this.origem.replace(/\/+$/, '')}/api${caminho}`
  }

  /** Os pedidos pendentes de todos os workspaces da pessoa, já no formato do notch. */
  async pendentes(): Promise<PedidoNotch[]> {
    const rc = await this.busca(this.url('/conta'))
    if (rc.status !== 200) throw new Error(`conta ${rc.status}`)
    const conta = (await rc.json()) as ContaResposta
    if (!conta.pessoa) return []
    const lista: PedidoNotch[] = []
    const ws = new Map<Id, Id>()
    for (const w of conta.workspaces ?? []) {
      const base = `/w/${encodeURIComponent(w.id)}`
      const [ra, rg] = await Promise.all([
        this.busca(this.url(`${base}/aprovacoes?estado=pendente`)),
        this.busca(this.url(`${base}/agentes`)),
      ])
      if (ra.status !== 200 || rg.status !== 200) throw new Error(`aprovações ${ra.status}/${rg.status}`)
      const aps = (await ra.json()) as Aprovacao[]
      const nomes = new Map(((await rg.json()) as { id: Id; nome: string }[]).map((a) => [a.id, a.nome]))
      for (const ap of aps) {
        const p = pedidoDoNotch(ap, nomes.get(ap.agenteId) ?? 'Agente')
        if (!p) continue
        lista.push(p)
        ws.set(p.id, w.id)
      }
    }
    this.wsDoPedido = ws
    // os mais antigos primeiro: o notch mostra a cabeça da fila
    return lista.slice(0, LIMITES_NOTCH.pedidos)
  }

  /**
   * A foto inicial (e a de depois de uma reconexão): workspaces, agentes, pedidos pendentes e
   * execuções em andamento. Qualquer resposta que não seja 200 derruba a foto inteira: o
   * assinante tenta de novo, em vez de mostrar um estado pela metade.
   */
  async foto(): Promise<FotoDoNotch> {
    const rc = await this.busca(this.url('/conta'))
    if (rc.status !== 200) throw new Error(`conta ${rc.status}`)
    const conta = (await rc.json()) as ContaResposta
    const foto: FotoDoNotch = { workspaces: [], agentes: [], pedidos: [], execucoes: [] }
    if (!conta.pessoa) return foto
    const ws = new Map<Id, Id>()
    for (const w of conta.workspaces ?? []) {
      const base = `/w/${encodeURIComponent(w.id)}`
      const [ra, rg, re] = await Promise.all([
        this.busca(this.url(`${base}/aprovacoes?estado=pendente`)),
        this.busca(this.url(`${base}/agentes`)),
        this.busca(this.url(`${base}/execucoes?estados=na_fila,rodando,esperando`)),
      ])
      if (ra.status !== 200 || rg.status !== 200 || re.status !== 200)
        throw new Error(`foto ${ra.status}/${rg.status}/${re.status}`)
      const aps = (await ra.json()) as Aprovacao[]
      const agentes = (await rg.json()) as Agente[]
      const nomes = new Map(agentes.map((a) => [a.id, a.nome]))
      foto.workspaces.push(w.id)
      for (const a of agentes) foto.agentes.push({ id: a.id, nome: a.nome, pausado: a.pausado })
      for (const ap of aps) {
        const p = pedidoDoNotch(ap, nomes.get(ap.agenteId) ?? 'Agente')
        if (!p) continue
        foto.pedidos.push(p)
        ws.set(p.id, w.id)
      }
      foto.execucoes.push(...((await re.json()) as Execucao[]))
    }
    this.wsDoPedido = ws
    return foto
  }

  /** Permitir ou recusar pelo notch: a trilha registra `onde: 'notch'` e a versão vista. */
  async decide(id: Id, decisao: 'aprovada' | 'recusada', versao: string): Promise<ResultadoDecisaoNotch> {
    const ws = this.wsDoPedido.get(id)
    if (!ws) return 'mudou'
    // sem versão o servidor recusaria com 409 e o notch recarregaria o mesmo pedido em laço
    if (versao === VERSAO_AUSENTE || !VERSAO.test(versao)) return 'erro'
    let r: { status: number }
    try {
      r = await this.busca(this.url(`/w/${encodeURIComponent(ws)}/aprovacoes/${encodeURIComponent(id)}`), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ decisao, versao, onde: 'notch', metodo: 'toque' }),
      })
    } catch {
      return 'erro'
    }
    if (r.status >= 200 && r.status < 300) return 'feita'
    if (r.status === 409) return 'mudou'
    return 'erro'
  }
}

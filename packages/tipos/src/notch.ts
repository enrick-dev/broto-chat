/**
 * Protocolo da ponte entre o app de computador (Electron) e o ajudante do notch em Swift
 * (ADR 0039). Um JSON por linha, com a versão como primeiro campo: `{"v":1,"tipo":...}`.
 *
 * O ajudante não fala com o servidor e não guarda sessão nem segredo: recebe só o que mostrar e
 * devolve só o que a pessoa fez (permitir, recusar, abrir no app), com o id.
 *
 * O mesmo protocolo está em Swift (`apps/desktop/notch/Sources/NotchPonte`). Os dois lados leem
 * os exemplos de `apps/desktop/notch/protocolo/v1.json` nos testes, para não divergirem.
 *
 * Funções puras, sem Bun nem Node.
 */

export const VERSAO_NOTCH = 1

/** Linha maior que isso é descartada sem ler (os dois lados). */
export const LINHA_MAX_NOTCH = 64 * 1024

/** Limites de cada campo: o notch mostra pouco, e o ajudante não precisa de mais. */
export const LIMITES_NOTCH = {
  id: 128,
  /** a versão do pedido (#533): o servidor aceita até 64 */
  versao: 64,
  nome: 80,
  texto: 280,
  passo: 140,
  time: 32,
  pedidos: 50,
  execucoes: 20,
} as const

export type EstadoBrotoNotch = 'trabalhando' | 'esperando' | 'dormindo'
export type RiscoNotch = 'baixo' | 'medio' | 'alto'
export type ReacaoNotch = 'pedido' | 'entrega' | 'falha'

export interface AgenteNotch {
  id: string
  nome: string
  estado: EstadoBrotoNotch
}

export interface PedidoNotch {
  id: string
  /**
   * a versão do pedido que o notch mostra (#533, #557): volta no permitir e no recusar, e o
   * servidor recusa (409) a decisão sobre uma versão velha
   */
  versao: string
  /** nome do agente que pede */
  agente: string
  /** o mesmo texto do cartão no app */
  texto: string
  /** o mesmo risco do app; alto não se aprova no notch, só abre o app */
  risco: RiscoNotch
}

export interface ExecucaoNotch {
  id: string
  agente: string
  /** o passo atual */
  passo: string
}

/**
 * O que o servidor fez com um permitir ou recusar do notch (#504): `feita`, `mudou` (409: o pedido
 * mudou ou já foi decidido em outro lugar) ou `erro` (sessão, permissão, rede; o app abre no
 * pedido). Só o resultado: a mensagem do servidor nunca vai ao ajudante.
 */
export type ResultadoDecisaoNotch = 'feita' | 'mudou' | 'erro'

/** Electron → ajudante. */
export type EntradaNotch =
  | { v: 1; tipo: 'estado'; time: AgenteNotch[]; pedeVoce: number }
  | { v: 1; tipo: 'pedidos'; lista: PedidoNotch[] }
  | { v: 1; tipo: 'execucoes'; lista: ExecucaoNotch[] }
  | { v: 1; tipo: 'reacao'; agente: string; reacao: ReacaoNotch; texto: string }
  | { v: 1; tipo: 'decisao'; id: string; resultado: ResultadoDecisaoNotch }
  | { v: 1; tipo: 'encerrar' }

/** Ajudante → Electron. */
export type SaidaNotch =
  | { v: 1; tipo: 'pronto'; versoes: number[] }
  | { v: 1; tipo: 'permitir'; id: string; versao: string }
  | { v: 1; tipo: 'recusar'; id: string; versao: string }
  | { v: 1; tipo: 'abrir'; id: string | null }
  | { v: 1; tipo: 'erro'; motivo: MotivoErroNotch; recebida?: number }

export type MotivoErroNotch = 'versao_desconhecida' | 'invalida' | 'longa'

export type LeituraNotch<T> =
  | { ok: true; mensagem: T }
  | { ok: false; motivo: MotivoErroNotch; recebida?: number }

const ID = /^[A-Za-z0-9_.:-]{1,128}$/
const VERSAO = /^[A-Za-z0-9_-]{1,64}$/
const ESTADOS: readonly string[] = ['trabalhando', 'esperando', 'dormindo']
const RISCOS: readonly string[] = ['baixo', 'medio', 'alto']
const REACOES: readonly string[] = ['pedido', 'entrega', 'falha']
const RESULTADOS: readonly string[] = ['feita', 'mudou', 'erro']

type Obj = Record<string, unknown>

const ehObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x)
const ehId = (x: unknown): x is string => typeof x === 'string' && ID.test(x)
const ehVersao = (x: unknown): x is string => typeof x === 'string' && VERSAO.test(x)
/** Texto curto de uma linha: sem caractere de controle (quebra de linha, tab, escape de terminal). */
function semControle(x: string): boolean {
  for (let i = 0; i < x.length; i++) {
    const c = x.charCodeAt(i)
    if (c < 0x20 || c === 0x7f) return false
  }
  return true
}

/** Tamanho em unidades UTF-16, igual ao `utf16.count` do lado Swift. */
const ehTexto = (x: unknown, max: number): x is string =>
  typeof x === 'string' && x.length > 0 && x.length <= max && semControle(x)
const ehInteiro = (x: unknown, max: number): x is number =>
  typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= max

/** Só os campos esperados: campo a mais derruba a mensagem (nada passa escondido). */
function soCampos(o: Obj, campos: string[]): boolean {
  return Object.keys(o).every((k) => campos.includes(k))
}

function ehAgente(x: unknown): x is AgenteNotch {
  return (
    ehObj(x) &&
    soCampos(x, ['id', 'nome', 'estado']) &&
    ehId(x.id) &&
    ehTexto(x.nome, LIMITES_NOTCH.nome) &&
    typeof x.estado === 'string' &&
    ESTADOS.includes(x.estado)
  )
}

function ehPedido(x: unknown): x is PedidoNotch {
  return (
    ehObj(x) &&
    soCampos(x, ['id', 'versao', 'agente', 'texto', 'risco']) &&
    ehId(x.id) &&
    ehVersao(x.versao) &&
    ehTexto(x.agente, LIMITES_NOTCH.nome) &&
    ehTexto(x.texto, LIMITES_NOTCH.texto) &&
    typeof x.risco === 'string' &&
    RISCOS.includes(x.risco)
  )
}

function ehExecucao(x: unknown): x is ExecucaoNotch {
  return (
    ehObj(x) &&
    soCampos(x, ['id', 'agente', 'passo']) &&
    ehId(x.id) &&
    ehTexto(x.agente, LIMITES_NOTCH.nome) &&
    ehTexto(x.passo, LIMITES_NOTCH.passo)
  )
}

const ehLista = <T>(x: unknown, max: number, item: (y: unknown) => y is T): x is T[] =>
  Array.isArray(x) && x.length <= max && x.every(item)

/** Lê o envelope: tamanho, JSON, objeto e versão. A versão é conferida antes de qualquer campo. */
function envelope(linha: string): LeituraNotch<Obj> {
  if (linha.length > LINHA_MAX_NOTCH) return { ok: false, motivo: 'longa' }
  let dado: unknown
  try {
    dado = JSON.parse(linha)
  } catch {
    return { ok: false, motivo: 'invalida' }
  }
  if (!ehObj(dado)) return { ok: false, motivo: 'invalida' }
  if (typeof dado.v !== 'number' || !Number.isInteger(dado.v)) return { ok: false, motivo: 'invalida' }
  if (dado.v !== VERSAO_NOTCH) return { ok: false, motivo: 'versao_desconhecida', recebida: dado.v }
  if (typeof dado.tipo !== 'string') return { ok: false, motivo: 'invalida' }
  return { ok: true, mensagem: dado }
}

/** Lê uma linha que o Electron manda ao ajudante. */
export function leEntradaNotch(linha: string): LeituraNotch<EntradaNotch> {
  const e = envelope(linha)
  if (!e.ok) return e
  const m = e.mensagem
  const valida = (() => {
    switch (m.tipo) {
      case 'estado':
        return (
          soCampos(m, ['v', 'tipo', 'time', 'pedeVoce']) &&
          ehLista(m.time, LIMITES_NOTCH.time, ehAgente) &&
          ehInteiro(m.pedeVoce, 9999)
        )
      case 'pedidos':
        return soCampos(m, ['v', 'tipo', 'lista']) && ehLista(m.lista, LIMITES_NOTCH.pedidos, ehPedido)
      case 'execucoes':
        return soCampos(m, ['v', 'tipo', 'lista']) && ehLista(m.lista, LIMITES_NOTCH.execucoes, ehExecucao)
      case 'reacao':
        return (
          soCampos(m, ['v', 'tipo', 'agente', 'reacao', 'texto']) &&
          ehTexto(m.agente, LIMITES_NOTCH.nome) &&
          typeof m.reacao === 'string' &&
          REACOES.includes(m.reacao) &&
          ehTexto(m.texto, LIMITES_NOTCH.texto)
        )
      case 'decisao':
        return (
          soCampos(m, ['v', 'tipo', 'id', 'resultado']) &&
          ehId(m.id) &&
          typeof m.resultado === 'string' &&
          RESULTADOS.includes(m.resultado)
        )
      case 'encerrar':
        return soCampos(m, ['v', 'tipo'])
      default:
        return false
    }
  })()
  return valida ? { ok: true, mensagem: m as unknown as EntradaNotch } : { ok: false, motivo: 'invalida' }
}

/** Lê uma linha que o ajudante manda ao Electron. */
export function leSaidaNotch(linha: string): LeituraNotch<SaidaNotch> {
  const e = envelope(linha)
  if (!e.ok) return e
  const m = e.mensagem
  const valida = (() => {
    switch (m.tipo) {
      case 'pronto':
        return (
          soCampos(m, ['v', 'tipo', 'versoes']) &&
          Array.isArray(m.versoes) &&
          m.versoes.length > 0 &&
          m.versoes.length <= 8 &&
          m.versoes.every((x) => ehInteiro(x, 1000))
        )
      case 'permitir':
      case 'recusar':
        return soCampos(m, ['v', 'tipo', 'id', 'versao']) && ehId(m.id) && ehVersao(m.versao)
      case 'abrir':
        return soCampos(m, ['v', 'tipo', 'id']) && (m.id === null || ehId(m.id))
      case 'erro':
        return (
          soCampos(m, ['v', 'tipo', 'motivo', 'recebida']) &&
          (m.motivo === 'versao_desconhecida' || m.motivo === 'invalida' || m.motivo === 'longa') &&
          (m.recebida === undefined || (typeof m.recebida === 'number' && Number.isInteger(m.recebida)))
        )
      default:
        return false
    }
  })()
  return valida ? { ok: true, mensagem: m as unknown as SaidaNotch } : { ok: false, motivo: 'invalida' }
}

/** Escreve uma mensagem como linha, com `v` sempre primeiro. */
export function escreveNotch(m: EntradaNotch | SaidaNotch): string {
  const { v, tipo, ...resto } = m
  return `${JSON.stringify({ v, tipo, ...resto })}\n`
}

/** Ferramentas que nunca se aprovam no notch, seja qual for o risco que o pedido trouxe. */
const SO_NO_APP_NOTCH = /^(cofre_|rodar_comando$)/

/**
 * Pedido que só se aprova no app, nunca no notch (#655): risco alto, ação que não volta, tudo do
 * cofre e comando no terminal. Recusar pode vir de qualquer lugar. O app de computador usa a
 * mesma regra para mostrar "abrir o app" no lugar de Permitir; o servidor recusa com 403.
 */
export function aprovaSoNoApp(ap: { risco: string; irreversivel?: boolean; ferramenta: string }): boolean {
  return ap.risco === 'alto' || Boolean(ap.irreversivel) || SO_NO_APP_NOTCH.test(ap.ferramenta)
}

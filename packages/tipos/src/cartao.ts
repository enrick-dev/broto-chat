/**
 * Cartão nativo na Conversa (ADR 0032): catálogo fechado, esquema validado no servidor, texto puro,
 * segredo ocultado e origem definida pelo motor. Função pura, sem Bun nem Node.
 */
import { OCULTO } from './gravacao'
import { redige } from './logSeguro'

export const TIPOS_DE_CARTAO = ['tabela', 'resultado_tarefa'] as const
export type TipoDeCartao = (typeof TIPOS_DE_CARTAO)[number]
export const ACOES_DE_CARTAO = ['abrir', 'aprovar', 'ver_na_tela'] as const
export type AcaoDeCartao = (typeof ACOES_DE_CARTAO)[number]
export const ORIGENS_DE_CARTAO = ['pessoa', 'buscado', 'calculado', 'exemplo'] as const
export type OrigemDeCartao = (typeof ORIGENS_DE_CARTAO)[number]

export const LIMITES_CARTAO = {
  colunas: 8,
  linhas: 50,
  celula: 500,
  acoes: 8,
  itens: 20,
  titulo: 120,
  bytes: 64 * 1024,
} as const

export interface BotaoCartao {
  /** gerado pelo servidor, nunca pelo modelo */
  acaoId: string
  rotulo: string
  acao: AcaoDeCartao
  /** abrir: https ou rota interna; ver_na_tela: rota interna; aprovar: id da aprovação */
  alvo?: string
}

interface Base {
  v: 1
  titulo: string
  /** só o motor preenche */
  origem: OrigemDeCartao
  acoes: BotaoCartao[]
}
export interface CartaoTabela extends Base {
  tipo: 'tabela'
  colunas: string[]
  linhas: string[][]
}
export interface CartaoResultado extends Base {
  tipo: 'resultado_tarefa'
  resumo: string
  itens: { rotulo: string; valor: string }[]
}
export type Cartao = CartaoTabela | CartaoResultado

export type ResultadoValidacao = { ok: true; cartao: Cartao } | { ok: false; motivo: string }

const CARTAO_NUM = /\b(?:\d[ -]?){13,19}\b/
const CHAVE_LONGA = /\b[A-Za-z0-9_-]{32,}\b/
const JWT = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*/

/** Texto puro, sem segredo. Número vira texto; qualquer outra coisa vira vazio. */
export function textoDoCartao(v: unknown, max: number): string {
  const bruto = typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? String(v) : ''
  let t = redige(bruto)
  if (CARTAO_NUM.test(t) || CHAVE_LONGA.test(t) || JWT.test(t)) t = OCULTO
  return t.length > max ? t.slice(0, max) : t
}

/** Endereço só em ação `abrir`: https ou rota interna (começa com uma barra, não com duas). */
export function enderecoPermitido(a: string): boolean {
  // tab, CR e LF o navegador remove ao ler a URL (/\t/x.com viraria //x.com): nenhum controle nem espaço
  if ([...a].some((c) => c.charCodeAt(0) <= 0x20 || c.charCodeAt(0) === 0x7f)) return false
  // segredo no endereço (chave longa, JWT, token em texto) não pode ficar gravado
  if (redige(a) !== a || /[A-Za-z0-9_-]{32,}/.test(a) || /eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\./.test(a))
    return false
  if (a.startsWith('/')) return !a.startsWith('//') && !a.includes('\\')
  try {
    const u = new URL(a)
    return u.protocol === 'https:' && !u.username && !u.password
  } catch {
    return false
  }
}

const ehObjeto = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

function botoes(v: unknown, novoId: () => string): BotaoCartao[] | string {
  if (v === undefined) return []
  if (!Array.isArray(v)) return 'ações inválidas'
  if (v.length > LIMITES_CARTAO.acoes) return 'ações demais'
  const saida: BotaoCartao[] = []
  for (const b of v) {
    if (!ehObjeto(b) || !(ACOES_DE_CARTAO as readonly unknown[]).includes(b.acao))
      return 'ação fora do conjunto'
    const acao = b.acao as AcaoDeCartao
    const rotulo = textoDoCartao(b.rotulo, 60).trim()
    if (!rotulo) return 'ação sem rótulo'
    const alvo = typeof b.alvo === 'string' ? b.alvo.trim().slice(0, 500) : undefined
    if (acao === 'abrir' && (!alvo || !enderecoPermitido(alvo))) return 'endereço não permitido'
    if (acao === 'ver_na_tela' && (!alvo || !alvo.startsWith('/') || !enderecoPermitido(alvo)))
      return 'rota interna inválida'
    if (acao === 'aprovar' && (!alvo || !/^[\w-]{1,64}$/.test(alvo))) return 'aprovação sem alvo'
    saida.push({ acaoId: novoId(), rotulo, acao, ...(alvo ? { alvo } : {}) })
  }
  return saida
}

/**
 * Valida o cartão que o modelo pediu. `origem` vem do motor e substitui qualquer `origem` do modelo.
 * Campo desconhecido é descartado; esquema inválido devolve o motivo (o chamador mostra só texto).
 */
export function validaCartao(
  bruto: unknown,
  origem: OrigemDeCartao,
  novoId: () => string = () => crypto.randomUUID(),
): ResultadoValidacao {
  if (!ehObjeto(bruto)) return { ok: false, motivo: 'cartão inválido' }
  if (JSON.stringify(bruto).length > LIMITES_CARTAO.bytes)
    return { ok: false, motivo: 'cartão grande demais' }
  if (!(TIPOS_DE_CARTAO as readonly unknown[]).includes(bruto.tipo))
    return { ok: false, motivo: 'tipo fora do catálogo' }
  if (bruto.v !== undefined && bruto.v !== 1) return { ok: false, motivo: 'versão desconhecida' }
  const titulo = textoDoCartao(bruto.titulo, LIMITES_CARTAO.titulo).trim()
  if (!titulo) return { ok: false, motivo: 'cartão sem título' }
  const acoes = botoes(bruto.acoes, novoId)
  if (typeof acoes === 'string') return { ok: false, motivo: acoes }
  const base = { v: 1 as const, titulo, origem, acoes }

  if (bruto.tipo === 'tabela') {
    const { colunas, linhas } = bruto
    if (!Array.isArray(colunas) || !Array.isArray(linhas))
      return { ok: false, motivo: 'tabela sem colunas ou linhas' }
    if (colunas.length === 0 || colunas.length > LIMITES_CARTAO.colunas)
      return { ok: false, motivo: 'colunas fora do limite' }
    if (linhas.length > LIMITES_CARTAO.linhas) return { ok: false, motivo: 'linhas demais' }
    const cols = colunas.map((c) => textoDoCartao(c, LIMITES_CARTAO.celula))
    const lin: string[][] = []
    for (const l of linhas) {
      if (!Array.isArray(l) || l.length > cols.length) return { ok: false, motivo: 'linha fora das colunas' }
      lin.push(cols.map((_, i) => textoDoCartao(l[i], LIMITES_CARTAO.celula)))
    }
    return { ok: true, cartao: { ...base, tipo: 'tabela', colunas: cols, linhas: lin } }
  }

  const itensBrutos = bruto.itens === undefined ? [] : bruto.itens
  if (!Array.isArray(itensBrutos) || itensBrutos.length > LIMITES_CARTAO.itens)
    return { ok: false, motivo: 'itens fora do limite' }
  const itens = itensBrutos.map((i) => {
    const o = ehObjeto(i) ? i : {}
    return {
      rotulo: textoDoCartao(o.rotulo, 120),
      valor: textoDoCartao(o.valor, LIMITES_CARTAO.celula),
    }
  })
  return {
    ok: true,
    cartao: {
      ...base,
      tipo: 'resultado_tarefa',
      resumo: textoDoCartao(bruto.resumo, LIMITES_CARTAO.celula),
      itens,
    },
  }
}

/** Cartão gravado: o que o servidor guarda e manda à tela. */
export interface CartaoGravado {
  id: string
  workspaceId: string
  conversaId: string
  mensagemId: string | null
  pessoaId: string
  estado: 'aberto' | 'resolvido' | 'expirado'
  cartao: Cartao
  criadoEm: number
  expiraEm: number
}

export const EXPIRA_CARTAO_MS = 7 * 24 * 60 * 60 * 1000

/** O que o servidor devolve ao executar uma ação (igual em toda repetição). */
export type ResultadoAcaoCartao =
  | { acao: 'abrir'; abrir: string }
  | { acao: 'ver_na_tela'; rota: string }
  | { acao: 'aprovar'; encaminhado: 'aprovacao'; alvo: string }

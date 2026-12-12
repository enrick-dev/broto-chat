/**
 * Rascunho por conversa e thread (#683, spec na #682). Fica só neste aparelho, em texto puro,
 * por conta + workspace + conversa + thread. Nunca vai para o servidor nem para log.
 *
 * Lógica pura: recebe o armazém (localStorage na vida real) e a hora, para testar sem janela.
 */

export interface Armazem {
  getItem(chave: string): string | null
  setItem(chave: string, valor: string): void
  removeItem(chave: string): void
}

export interface ChaveRascunho {
  pessoa: string
  ws: string
  conversa: string
  thread: string | null
}

export interface Rascunho {
  texto: string
  em: number
}

/** onde todos os rascunhos moram no armazém */
export const CHAVE_ARMAZEM = 'broto:rascunhos:v1'
/** salva depois de a pessoa parar de digitar */
export const ESPERA_MS = 400
export const EXPIRA_MS = 30 * 864e5
export const MAXIMO = 100
/** mais novo que isso volta sem aviso */
export const SEM_AVISO_MS = 3_600_000

type Mapa = Record<string, Rascunho>

export const chaveDe = (c: ChaveRascunho) => JSON.stringify([c.pessoa, c.ws, c.conversa, c.thread ?? ''])

function partes(k: string): [string, string, string, string] | null {
  try {
    const p = JSON.parse(k)
    return Array.isArray(p) && p.length === 4 ? (p as [string, string, string, string]) : null
  } catch {
    return null
  }
}

/** Lê tudo, já sem os vencidos. Armazém quebrado ou cheio de lixo vira vazio. */
export function leTodos(arm: Armazem, agora: number): Mapa {
  let bruto: unknown
  try {
    bruto = JSON.parse(arm.getItem(CHAVE_ARMAZEM) ?? '{}')
  } catch {
    return {}
  }
  if (!bruto || typeof bruto !== 'object') return {}
  const fica: Mapa = {}
  for (const [k, v] of Object.entries(bruto as Record<string, unknown>)) {
    const r = v as Partial<Rascunho> | null
    if (!r || typeof r.texto !== 'string' || typeof r.em !== 'number') continue
    if (!r.texto.trim() || agora - r.em > EXPIRA_MS) continue
    fica[k] = { texto: r.texto, em: r.em }
  }
  return fica
}

function grava(arm: Armazem, m: Mapa) {
  // os mais velhos saem quando passa do máximo
  const ordem = Object.entries(m)
    .sort((a, b) => b[1].em - a[1].em)
    .slice(0, MAXIMO)
  try {
    if (ordem.length) arm.setItem(CHAVE_ARMAZEM, JSON.stringify(Object.fromEntries(ordem)))
    else arm.removeItem(CHAVE_ARMAZEM)
  } catch {
    // armazém cheio ou bloqueado: o rascunho só não fica guardado
  }
}

export function abre(arm: Armazem, c: ChaveRascunho, agora: number): Rascunho | null {
  return leTodos(arm, agora)[chaveDe(c)] ?? null
}

/** Guarda o texto; campo vazio apaga o rascunho. */
export function guarda(arm: Armazem, c: ChaveRascunho, texto: string, agora: number) {
  const m = leTodos(arm, agora)
  const k = chaveDe(c)
  if (texto.trim()) m[k] = { texto, em: agora }
  else delete m[k]
  grava(arm, m)
}

export function apaga(arm: Armazem, c: ChaveRascunho, agora: number) {
  guarda(arm, c, '', agora)
}

function apagaOnde(arm: Armazem, agora: number, sai: (p: [string, string, string, string]) => boolean) {
  const m = leTodos(arm, agora)
  for (const k of Object.keys(m)) {
    const p = partes(k)
    if (!p || sai(p)) delete m[k]
  }
  grava(arm, m)
}

/** Ao sair da conta: some todo rascunho daquela pessoa, de qualquer workspace. */
export const apagaDaConta = (arm: Armazem, pessoa: string, agora: number) =>
  apagaOnde(arm, agora, (p) => p[0] === pessoa)

/** Conversa apagada ou sem acesso: some o rascunho dela e o das threads, de quem for. */
export const apagaDaConversa = (arm: Armazem, ws: string, conversa: string, agora: number) =>
  apagaOnde(arm, agora, (p) => p[1] === ws && p[2] === conversa)

/** Some o rascunho das conversas que a pessoa não vê mais neste workspace. */
export const podaSemAcesso = (
  arm: Armazem,
  pessoa: string,
  ws: string,
  visiveis: ReadonlySet<string>,
  agora: number,
) => apagaOnde(arm, agora, (p) => p[0] === pessoa && p[1] === ws && !visiveis.has(p[2]))

/** O rascunho do topo de cada conversa desta pessoa neste workspace, para a lista lateral. */
export function daLista(arm: Armazem, pessoa: string, ws: string, agora: number): Map<string, string> {
  const r = new Map<string, string>()
  for (const [k, v] of Object.entries(leTodos(arm, agora))) {
    const p = partes(k)
    if (p && p[0] === pessoa && p[1] === ws && !p[3]) r.set(p[2], v.texto.replace(/\s+/g, ' ').trim())
  }
  return r
}

/**
 * Trocar de conversa: o texto que estava no campo fica como rascunho de onde veio, e o campo
 * recebe o rascunho da conversa nova (ou nada).
 */
export function trocaDeConversa(
  arm: Armazem,
  de: ChaveRascunho | null,
  textoDe: string,
  para: ChaveRascunho,
  agora: number,
): Rascunho | null {
  if (de && chaveDe(de) !== chaveDe(para)) guarda(arm, de, textoDe, agora)
  return abre(arm, para, agora)
}

const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const doisDigitos = (n: number) => String(n).padStart(2, '0')

/**
 * "Rascunho de ontem, 18:40" para o rascunho que volta; null se tem menos de 1 h (volta sem
 * aviso). Hora deste aparelho.
 */
export function quandoFoi(em: number, agora: number): string | null {
  if (agora - em < SEM_AVISO_MS) return null
  const d = new Date(em)
  const h = new Date(agora)
  const hora = `${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}`
  const dias = Math.round(
    (new Date(h.getFullYear(), h.getMonth(), h.getDate()).getTime() -
      new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) /
      864e5,
  )
  const dia =
    dias <= 0
      ? 'hoje'
      : dias === 1
        ? 'ontem'
        : dias < 7
          ? DIAS[d.getDay()]
          : `${d.getDate()} de ${MESES[d.getMonth()]}`
  return `Rascunho de ${dia}, ${hora}`
}

import type { Evento } from '@broto/tipos'

/** Nomes de campo que nunca saem na exportação, em qualquer nível. */
const SIGILOSO = /segredo|senha|password|token|secret|chave|key|cookie|authorization|valor|credencial/i

/** Copia o dado trocando o que parece segredo por [oculto]. */
export function ocultaSegredos(v: unknown, fundo = 0): unknown {
  if (fundo > 6) return '[oculto]'
  if (Array.isArray(v)) return v.map((x) => ocultaSegredos(x, fundo + 1))
  if (v && typeof v === 'object') {
    return Object.fromEntries(
      Object.entries(v).map(([k, x]) => [k, SIGILOSO.test(k) ? '[oculto]' : ocultaSegredos(x, fundo + 1)]),
    )
  }
  return v
}

export function eventoExportado(e: Evento): Evento {
  return { ...e, dados: ocultaSegredos(e.dados) as Record<string, unknown> }
}

export function emJsonLines(lista: Evento[]): string {
  return lista.map((e) => JSON.stringify(e)).join('\n') + (lista.length ? '\n' : '')
}

const paraMs = (v: string): number | null => {
  const n = /^\d+$/.test(v) ? Number(v) : Date.parse(v)
  return Number.isFinite(n) && n > 0 ? n : null
}

/** Lê desde/ate (data ISO ou milissegundos). Devolve o filtro ou a mensagem de erro. */
export function periodoDaAuditoria(desde?: string, ate?: string): { desde?: number; ate?: number } | string {
  const f: { desde?: number; ate?: number } = {}
  if (desde) {
    const n = paraMs(desde)
    if (n === null) return 'Início do período inválido. Use uma data como 2026-12-01.'
    f.desde = n
  }
  if (ate) {
    const n = paraMs(ate)
    if (n === null) return 'Fim do período inválido. Use uma data como 2026-12-31.'
    f.ate = n
  }
  if (f.desde !== undefined && f.ate !== undefined && f.desde >= f.ate) {
    return 'O início do período precisa ser antes do fim.'
  }
  return f
}

/** Envia ao webhook em JSON Lines. Falha vira resultado, nunca exceção; espera no máximo 10 s. */
export async function enviaAuditoria(
  url: string,
  lista: Evento[],
  f: typeof fetch,
): Promise<{ ok: true } | { ok: false; erro: string }> {
  try {
    const r = await f(url, {
      method: 'POST',
      headers: { 'content-type': 'application/x-ndjson' },
      body: emJsonLines(lista),
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
    })
    return r.ok ? { ok: true } : { ok: false, erro: `O webhook respondeu ${r.status}.` }
  } catch {
    return { ok: false, erro: 'Não consegui falar com o webhook.' }
  }
}

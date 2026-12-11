/**
 * Índice de memória: busca nas lembranças de um agente. A interface é o que o motor usa; a
 * implementação padrão é texto (FTS5 do SQLite), sem dependência nova. Embeddings são um ponto
 * de extensão: só entram se a pessoa ligar e houver um provedor, e a busca híbrida junta os
 * dois rankings (RRF). Desligado, a busca é só de texto.
 */
import type { Database } from 'bun:sqlite'

export interface ItemIndice {
  id: string
  agenteId: string
  texto: string
}

export interface Achado {
  id: string
  /** quanto maior, mais perto (só serve para ordenar dentro de uma busca) */
  pontos: number
}

export interface IndiceMemoria {
  /** insere ou atualiza (pelo id) */
  grava(item: ItemIndice): Promise<void>
  remove(id: string): Promise<void>
  busca(agenteId: string, consulta: string, limite?: number): Promise<Achado[]>
}

/** Ponto de extensão: gera o vetor de um texto. Só existe se a pessoa escolher um provedor. */
export interface Embeddings {
  vetoriza(texto: string): Promise<number[]>
}

/** Vira uma consulta FTS5 segura: palavras entre aspas, ligadas por OR. */
export function consultaFts(texto: string): string {
  const palavras = texto
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu)
  if (!palavras) return ''
  return [...new Set(palavras)].map((p) => `"${p}"`).join(' OR ')
}

export class IndiceFts implements IndiceMemoria {
  constructor(private sql: Database) {
    sql.exec(`CREATE VIRTUAL TABLE IF NOT EXISTS memorias_busca USING fts5(
      id UNINDEXED, agente_id UNINDEXED, texto,
      tokenize = 'unicode61 remove_diacritics 2'
    )`)
  }

  async grava(item: ItemIndice) {
    this.sql.transaction(() => {
      this.sql.query('DELETE FROM memorias_busca WHERE id = ?').run(item.id)
      this.sql
        .query('INSERT INTO memorias_busca (id, agente_id, texto) VALUES (?, ?, ?)')
        .run(item.id, item.agenteId, item.texto)
    })()
  }

  async remove(id: string) {
    this.sql.query('DELETE FROM memorias_busca WHERE id = ?').run(id)
  }

  async busca(agenteId: string, consulta: string, limite = 10): Promise<Achado[]> {
    const q = consultaFts(consulta)
    if (!q) return []
    const linhas = this.sql
      .query(
        'SELECT id, bm25(memorias_busca) AS r FROM memorias_busca WHERE memorias_busca MATCH ? AND agente_id = ? ORDER BY r LIMIT ?',
      )
      .all(q, agenteId, limite) as { id: string; r: number }[]
    // bm25 do SQLite é menor = melhor (e negativo): inverte para "maior = melhor"
    return linhas.map((l) => ({ id: l.id, pontos: -l.r }))
  }
}

export const cosseno = (a: number[], b: number[]) => {
  let p = 0
  let na = 0
  let nb = 0
  for (let i = 0; i < a.length; i++) {
    p += (a[i] as number) * (b[i] as number)
    na += (a[i] as number) ** 2
    nb += (b[i] as number) ** 2
  }
  return na && nb ? p / Math.sqrt(na * nb) : 0
}

/** Índice de vetores em memória, para quando há embeddings (sem extensão do SQLite). */
export class IndiceVetores implements IndiceMemoria {
  private itens = new Map<string, { agenteId: string; v: number[] }>()
  constructor(private emb: Embeddings) {}

  async grava(item: ItemIndice) {
    this.itens.set(item.id, { agenteId: item.agenteId, v: await this.emb.vetoriza(item.texto) })
  }
  async remove(id: string) {
    this.itens.delete(id)
  }
  async busca(agenteId: string, consulta: string, limite = 10) {
    const q = await this.emb.vetoriza(consulta)
    return [...this.itens.entries()]
      .filter(([, x]) => x.agenteId === agenteId && x.v.length === q.length)
      .map(([id, x]) => ({ id, pontos: cosseno(q, x.v) }))
      .filter((a) => a.pontos > 0)
      .sort((a, b) => b.pontos - a.pontos)
      .slice(0, limite)
  }
}

/** Junta dois rankings por posição (reciprocal rank fusion). */
export function fundeRankings(listas: Achado[][], limite = 10, k = 60): Achado[] {
  const soma = new Map<string, number>()
  for (const lista of listas) {
    for (const [i, a] of lista.entries()) soma.set(a.id, (soma.get(a.id) ?? 0) + 1 / (k + i + 1))
  }
  return [...soma.entries()]
    .map(([id, pontos]) => ({ id, pontos }))
    .sort((a, b) => b.pontos - a.pontos)
    .slice(0, limite)
}

/** Texto sempre; vetores só se houver (desligado por padrão). Falha nos vetores não derruba a busca. */
export class IndiceHibrido implements IndiceMemoria {
  constructor(
    private texto: IndiceMemoria,
    private vetores: IndiceMemoria | null = null,
  ) {}

  async grava(item: ItemIndice) {
    await this.texto.grava(item)
    await this.vetores?.grava(item).catch(() => {})
  }
  async remove(id: string) {
    await this.texto.remove(id)
    await this.vetores?.remove(id).catch(() => {})
  }
  async busca(agenteId: string, consulta: string, limite = 10) {
    const t = await this.texto.busca(agenteId, consulta, limite * 2)
    if (!this.vetores) return t.slice(0, limite)
    const v = await this.vetores.busca(agenteId, consulta, limite * 2).catch(() => [])
    return fundeRankings([t, v], limite)
  }
}

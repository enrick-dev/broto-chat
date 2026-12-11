/**
 * Busca por similaridade nas lembranças de um agente, com embeddings de um modelo local (Ollama).
 * Os vetores ficam só na memória do processo (id + hash do texto); nada sai da máquina e nada vai
 * ao banco. Qualquer falha devolve null e quem chama cai na busca textual (ADR 0033).
 */
import { createHash } from 'node:crypto'
import { cosseno, type Embeddings } from './indiceMemoria'

export const MODELO_EMBEDDING_PADRAO = 'nomic-embed-text'
/** lembranças vetorizadas por busca (as mais recentes), para não travar o modelo local */
export const MAX_VETORIZADAS = 500

/** O endereço é desta máquina ou de rede privada? (agente somente local só vetoriza aí) */
export function enderecoLocal(url: string): boolean {
  let host: string
  try {
    host = new URL(url).hostname.toLowerCase().replace(/^\[|\]$/g, '')
  } catch {
    return false
  }
  if (host === 'localhost' || host === '::1' || host.endsWith('.local')) return true
  const m = host.match(/^(\d+)\.(\d+)\.\d+\.\d+$/)
  if (!m) return false
  const [a, b] = [Number(m[1]), Number(m[2])]
  return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31)
}

export class EmbeddingsOllama implements Embeddings {
  constructor(
    private url: string,
    private modelo = MODELO_EMBEDDING_PADRAO,
    private tempoMs = 8000,
    private busca: typeof fetch = fetch,
  ) {}

  async vetoriza(texto: string): Promise<number[]> {
    const r = await this.busca(`${this.url.replace(/\/$/, '')}/api/embed`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: this.modelo, input: texto }),
      redirect: 'error',
      signal: AbortSignal.timeout(this.tempoMs),
    })
    if (!r.ok) throw new Error(`embedding ${r.status}`)
    const j = (await r.json()) as { embeddings?: number[][] }
    const v = j.embeddings?.[0]
    if (!Array.isArray(v) || !v.length) throw new Error('embedding vazio')
    return v
  }
}

const hash = (t: string) => createHash('sha1').update(t).digest('hex')

export class MemoriaVetorial {
  private cache = new Map<string, { h: string; v: number[] }>()
  constructor(private emb: Embeddings) {}

  /** ids das lembranças mais parecidas com a consulta, da mais perto para a mais longe; null se falhar */
  async busca(
    lembrancas: { id: string; texto: string }[],
    consulta: string,
    limite = 12,
  ): Promise<string[] | null> {
    try {
      const q = await this.emb.vetoriza(consulta)
      const ativas = new Set(lembrancas.map((l) => l.id))
      for (const id of this.cache.keys()) if (!ativas.has(id)) this.cache.delete(id)
      const pontos: { id: string; p: number }[] = []
      for (const l of lembrancas.slice(-MAX_VETORIZADAS)) {
        const h = hash(l.texto)
        let c = this.cache.get(l.id)
        if (!c || c.h !== h) {
          c = { h, v: await this.emb.vetoriza(l.texto) }
          this.cache.set(l.id, c)
        }
        if (c.v.length === q.length) pontos.push({ id: l.id, p: cosseno(q, c.v) })
      }
      return pontos
        .filter((x) => x.p > 0.3)
        .sort((a, b) => b.p - a.p)
        .slice(0, limite)
        .map((x) => x.id)
    } catch {
      return null
    }
  }
}

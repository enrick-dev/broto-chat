import { totalmem } from 'node:os'

/** Runtimes locais comuns: Ollama e LM Studio, só em 127.0.0.1. */
export const RUNTIMES_CONHECIDOS = [
  { nome: 'Ollama', base: 'http://127.0.0.1:11434/v1' },
  { nome: 'LM Studio', base: 'http://127.0.0.1:1234/v1' },
] as const

export type Capacidade = 'bom_com_ferramentas' | 'so_conversa' | 'nao_testado'

export type ModeloLocal = {
  id: string
  /** Estimativa em GB de RAM, a partir do tamanho no nome (ex.: 7b). */
  ramGb?: number
  aviso?: string
}

export type RuntimeLocal = { nome: string; base: string; modelos: ModeloLocal[] }

type Busca = (url: string, init?: RequestInit) => Promise<Response>

type Opcoes = {
  /** Troca o fetch (testes, sem rede). */
  busca?: Busca
  /** Tempo máximo de cada sondagem. Curto de propósito. */
  ms?: number
  /** RAM total da máquina em bytes. Padrão: lida do sistema. */
  ramBytes?: number
}

/** GB de RAM estimados para um modelo quantizado (≈0,6 GB por bilhão de parâmetros, mais folga). */
export function estimaRamGb(id: string): number | undefined {
  const m = /(\d+(?:[.,]\d+)?)\s*b(?![a-z])/i.exec(id)
  if (!m) return undefined
  const bilhoes = Number((m[1] as string).replace(',', '.'))
  if (!Number.isFinite(bilhoes) || bilhoes <= 0) return undefined
  return Math.round((bilhoes * 0.6 + 1) * 10) / 10
}

/** Texto de aviso quando o modelo tende a não caber na RAM; sem aviso devolve undefined. */
export function avisoDeHardware(id: string, ramBytes = totalmem()): string | undefined {
  const preciso = estimaRamGb(id)
  if (preciso === undefined) return undefined
  const ramGb = ramBytes / 1024 ** 3
  if (preciso <= ramGb * 0.7) return undefined
  return `Este modelo precisa de uns ${preciso} GB e a máquina tem ${Math.round(ramGb)} GB. Pode ficar lento ou travar.`
}

async function comLimite(busca: Busca, url: string, ms: number, init: RequestInit = {}) {
  const c = new AbortController()
  const t = setTimeout(() => c.abort(), ms)
  try {
    return await busca(url, { ...init, redirect: 'error', signal: c.signal })
  } finally {
    clearTimeout(t)
  }
}

/**
 * Sonda os runtimes conhecidos (GET /v1/models, timeout curto). Só lê a lista: não envia
 * nenhum dado da pessoa. Quem não responde é ignorado.
 */
export async function descobreRuntimes(opcoes: Opcoes = {}): Promise<RuntimeLocal[]> {
  const busca = opcoes.busca ?? fetch
  const ms = opcoes.ms ?? 800
  const ram = opcoes.ramBytes ?? totalmem()
  const achados = await Promise.all(
    RUNTIMES_CONHECIDOS.map(async (r): Promise<RuntimeLocal | null> => {
      try {
        const resp = await comLimite(busca, `${r.base}/models`, ms)
        if (!resp.ok) return null
        const d = (await resp.json()) as { data?: { id?: unknown }[] }
        const modelos = (d.data ?? [])
          .map((x) => x.id)
          .filter((id): id is string => typeof id === 'string' && id.length > 0)
          .map((id): ModeloLocal => {
            const ramGb = estimaRamGb(id)
            const aviso = avisoDeHardware(id, ram)
            return { id, ...(ramGb !== undefined ? { ramGb } : {}), ...(aviso ? { aviso } : {}) }
          })
        return { nome: r.nome, base: r.base, modelos }
      } catch {
        return null
      }
    }),
  )
  return achados.filter((x): x is RuntimeLocal => x !== null)
}

/**
 * Pede uma chamada de ferramenta inofensiva (`dizer_ola`, sem efeito). Se o modelo a chama
 * com os argumentos certos, é "bom com ferramentas"; senão, "só conversa". Falha de rede
 * ou do modelo vira "não testado", nunca um rótulo falso.
 */
export async function testaCapacidade(
  base: string,
  modelo: string,
  opcoes: Opcoes = {},
): Promise<Capacidade> {
  const busca = opcoes.busca ?? fetch
  const corpo = {
    model: modelo,
    messages: [{ role: 'user', content: 'Use a ferramenta dizer_ola com nome "teste".' }],
    tools: [
      {
        type: 'function',
        function: {
          name: 'dizer_ola',
          description: 'Diz olá. Não tem efeito.',
          parameters: {
            type: 'object',
            properties: { nome: { type: 'string' } },
            required: ['nome'],
          },
        },
      },
    ],
  }
  try {
    const resp = await comLimite(busca, `${base.replace(/\/$/, '')}/chat/completions`, opcoes.ms ?? 60_000, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(corpo),
    })
    if (!resp.ok) return 'nao_testado'
    const d = (await resp.json()) as {
      choices?: { message?: { tool_calls?: { function?: { name?: string; arguments?: string } }[] } }[]
    }
    const c = d.choices?.[0]?.message?.tool_calls?.[0]?.function
    if (c?.name !== 'dizer_ola') return 'so_conversa'
    try {
      const a = JSON.parse(c.arguments ?? '{}') as { nome?: unknown }
      return typeof a.nome === 'string' ? 'bom_com_ferramentas' : 'so_conversa'
    } catch {
      return 'so_conversa'
    }
  } catch {
    return 'nao_testado'
  }
}

/**
 * Lê o contexto real de um modelo do Ollama (POST /api/show). Vale o `num_ctx` do Modelfile;
 * sem ele, o Ollama usa um padrão baixo (4096), mesmo que o modelo aguente mais. Se o runtime
 * não for o Ollama ou falhar, devolve undefined e o motor segue com o orçamento padrão.
 */
export async function lerContextoLocal(
  base: string,
  modelo: string,
  opcoes: Opcoes = {},
): Promise<number | undefined> {
  const busca = opcoes.busca ?? fetch
  const origem = base.replace(/\/v1\/?$/, '').replace(/\/$/, '')
  try {
    const resp = await comLimite(busca, `${origem}/api/show`, opcoes.ms ?? 2000, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: modelo }),
    })
    if (!resp.ok) return undefined
    const d = (await resp.json()) as { parameters?: unknown }
    const m = typeof d.parameters === 'string' ? /^\s*num_ctx\s+(\d+)/m.exec(d.parameters) : null
    return m ? Number(m[1]) : PADRAO_OLLAMA_CTX
  } catch {
    return undefined
  }
}

/** Contexto padrão do Ollama quando o Modelfile não define `num_ctx`. */
export const PADRAO_OLLAMA_CTX = 4096

/**
 * Orçamento da conversa em caracteres para um contexto de N tokens: cerca de 35% da janela
 * (o resto fica para sistema, ferramentas e resposta), a ~3,5 caracteres por token.
 */
export function orcamentoDeContexto(tokens: number, padrao = 12_000): number {
  if (!Number.isFinite(tokens) || tokens <= 0) return padrao
  return Math.max(1500, Math.min(padrao, Math.round(tokens * 3.5 * 0.35)))
}

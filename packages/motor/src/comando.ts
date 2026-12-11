/** Roda um processo com tempo máximo e saída limitada, e diz se estourou. */

export const LIMITES_COMANDO = { segundos: 60, maxSaidaKb: 256 }

export interface ResultadoComando {
  codigo: number
  saida: string
  /** o comando foi encerrado: passou do tempo ou da saída permitida */
  estouro: 'tempo' | 'saida' | null
  ms: number
  bytes: number
}

async function le(
  fluxo: ReadableStream<Uint8Array>,
  orcamento: { resta: number },
  estourou: () => void,
): Promise<Uint8Array[]> {
  const partes: Uint8Array[] = []
  const leitor = fluxo.getReader()
  for (;;) {
    const { done, value } = await leitor.read()
    if (done) break
    if (orcamento.resta <= 0) continue
    const parte = value.length > orcamento.resta ? value.slice(0, orcamento.resta) : value
    orcamento.resta -= parte.length
    partes.push(parte)
    if (value.length > parte.length || orcamento.resta <= 0) estourou()
  }
  return partes
}

const junta = (partes: Uint8Array[]) => new TextDecoder().decode(Buffer.concat(partes))

export async function rodaComLimites(
  cmd: string[],
  opcoes: { cwd: string; env: Record<string, string | undefined>; sinal?: AbortSignal },
  limites: { segundos: number; maxSaidaKb: number } = LIMITES_COMANDO,
): Promise<ResultadoComando> {
  const inicio = Date.now()
  const proc = Bun.spawn(cmd, {
    cwd: opcoes.cwd,
    env: opcoes.env,
    stdout: 'pipe',
    stderr: 'pipe',
    ...(opcoes.sinal ? { signal: opcoes.sinal } : {}),
  })
  let estouro: 'tempo' | 'saida' | null = null
  const encerra = (motivo: 'tempo' | 'saida') => {
    if (estouro) return
    estouro = motivo
    proc.kill('SIGKILL')
  }
  const relogio = setTimeout(() => encerra('tempo'), limites.segundos * 1000)
  const orcamento = { resta: limites.maxSaidaKb * 1024 }
  try {
    const [o, er] = await Promise.all([
      le(proc.stdout, orcamento, () => encerra('saida')),
      le(proc.stderr, orcamento, () => encerra('saida')),
    ])
    const codigo = await proc.exited
    const saida = junta(o)
    const erro = junta(er)
    return {
      codigo,
      saida: `${saida}${erro ? `\n[stderr]\n${erro}` : ''}`,
      estouro,
      ms: Date.now() - inicio,
      bytes: limites.maxSaidaKb * 1024 - Math.max(0, orcamento.resta),
    }
  } finally {
    clearTimeout(relogio)
  }
}

export function avisoDeEstouro(
  estouro: 'tempo' | 'saida',
  limites: { segundos: number; maxSaidaKb: number },
) {
  return estouro === 'tempo'
    ? `[comando encerrado: passou de ${limites.segundos} s]`
    : `[comando encerrado: a saída passou de ${limites.maxSaidaKb} KB]`
}

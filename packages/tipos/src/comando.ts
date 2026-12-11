/** Roda um processo com tempo máximo e saída limitada, e diz se estourou. */

export interface ResultadoComando {
  codigo: number
  saida: string
  /** o comando foi encerrado: passou do tempo ou da saída permitida */
  estouro: 'tempo' | 'saida' | null
  ms: number
  bytes: number
}

export interface LimitesComando {
  segundos: number
  maxSaidaKb: number
}

const junta = (partes: Uint8Array[]) => new TextDecoder().decode(Buffer.concat(partes))

/**
 * Roda `cmd` num grupo de processos próprio. No estouro (tempo, saída ou cancelamento) o grupo
 * inteiro leva SIGKILL, então um filho como `sleep 300` não segura o pipe aberto, e os leitores
 * são cancelados mesmo se algum neto escapar do grupo.
 */
export async function rodaComLimites(
  cmd: string[],
  opcoes: { cwd: string; env: Record<string, string | undefined>; sinal?: AbortSignal },
  limites: LimitesComando,
): Promise<ResultadoComando> {
  const inicio = Date.now()
  const posix = process.platform !== 'win32'
  const proc = Bun.spawn(cmd, {
    cwd: opcoes.cwd,
    env: opcoes.env,
    stdout: 'pipe',
    stderr: 'pipe',
    ...(posix ? { detached: true } : {}),
  })
  const cancelamentos: (() => Promise<unknown>)[] = []
  let estouro: 'tempo' | 'saida' | null = null
  const mata = () => {
    try {
      if (posix) process.kill(-proc.pid, 'SIGKILL')
      else proc.kill('SIGKILL')
    } catch {
      try {
        proc.kill('SIGKILL')
      } catch {}
    }
    // quem escapou do grupo ainda pode segurar o pipe: não esperamos por ele
    setTimeout(() => {
      for (const c of cancelamentos) c().catch(() => {})
    }, 300)
  }
  const encerra = (motivo: 'tempo' | 'saida') => {
    if (estouro) return
    estouro = motivo
    mata()
  }
  const aoCancelar = () => mata()
  if (opcoes.sinal?.aborted) mata()
  else opcoes.sinal?.addEventListener('abort', aoCancelar, { once: true })
  const relogio = setTimeout(() => encerra('tempo'), limites.segundos * 1000)
  const orcamento = { resta: limites.maxSaidaKb * 1024 }
  const le = async (fluxo: ReadableStream<Uint8Array>) => {
    const partes: Uint8Array[] = []
    const leitor = fluxo.getReader()
    cancelamentos.push(() => leitor.cancel())
    try {
      for (;;) {
        const { done, value } = await leitor.read()
        if (done) break
        if (orcamento.resta <= 0) continue
        const parte = value.length > orcamento.resta ? value.slice(0, orcamento.resta) : value
        orcamento.resta -= parte.length
        partes.push(parte)
        if (value.length > parte.length || orcamento.resta <= 0) encerra('saida')
      }
    } catch {
      // leitor cancelado depois do estouro
    }
    return partes
  }
  try {
    const [o, er] = await Promise.all([le(proc.stdout), le(proc.stderr)])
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
    opcoes.sinal?.removeEventListener('abort', aoCancelar)
  }
}

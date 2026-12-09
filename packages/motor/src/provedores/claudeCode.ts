import type { Pedido, Provedor, Resposta } from '../historico'

/**
 * Claude Code CLI na máquina de quem usa (como o Gerenciador Local faz). O CLI tem as próprias
 * ferramentas e roda na pasta do agente; aqui entra só o pedido e sai a resposta final.
 */
export function claudeCode(bin: string): Provedor {
  return {
    async responde(p: Pedido): Promise<Resposta> {
      const ultimo = [...p.turnos].reverse().find((t) => t.papel === 'usuario')
      const prompt = `${p.sistema}\n\n${ultimo && ultimo.papel === 'usuario' ? ultimo.texto : ''}`
      const args = [bin, '-p', prompt, '--output-format', 'json', '--permission-mode', 'acceptEdits']
      if (p.modelo && p.modelo !== 'padrão') args.push('--model', p.modelo)
      const proc = Bun.spawn(args, { cwd: p.pasta, stdout: 'pipe', stderr: 'pipe' })
      p.sinal?.addEventListener('abort', () => proc.kill())
      const [saida, erro, codigo] = await Promise.all([
        new Response(proc.stdout).text(),
        new Response(proc.stderr).text(),
        proc.exited,
      ])
      if (codigo !== 0)
        throw new Error(`Claude Code saiu com ${codigo}: ${erro.slice(0, 300) || saida.slice(0, 300)}`)
      try {
        const d = JSON.parse(saida) as {
          result?: string
          usage?: { input_tokens?: number; output_tokens?: number }
        }
        return {
          texto: (d.result ?? '').trim(),
          chamadas: [],
          uso: { entrada: d.usage?.input_tokens ?? 0, saida: d.usage?.output_tokens ?? 0 },
        }
      } catch {
        return { texto: saida.trim(), chamadas: [], uso: { entrada: 0, saida: 0 } }
      }
    },
  }
}

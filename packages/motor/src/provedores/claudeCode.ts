import type { Pedido, Provedor, Resposta } from '../historico'

/**
 * Claude Code CLI na máquina de quem usa. O CLI tem as próprias ferramentas (arquivos, terminal)
 * e roda na pasta do agente; as do broto (criar agentes, tarefas, memória, cofre, mandar
 * trabalho…) chegam pela ponte MCP desta execução, com as mesmas regras de autonomia.
 */
export function claudeCode(bin: string): Provedor {
  return {
    async responde(p: Pedido): Promise<Resposta> {
      const ultimo = [...p.turnos].reverse().find((t) => t.papel === 'usuario')
      const prompt = `${p.sistema}\n\n${ultimo && ultimo.papel === 'usuario' ? ultimo.texto : ''}`
      const args = [bin, '-p', prompt, '--output-format', 'json', '--permission-mode', 'acceptEdits']
      if (p.modelo && p.modelo !== 'padrão') args.push('--model', p.modelo)
      if (p.ponte) {
        const mcp = {
          mcpServers: {
            broto: { type: 'http', url: p.ponte.url, headers: { Authorization: `Bearer ${p.ponte.token}` } },
          },
        }
        // as ferramentas do broto já passam pela autonomia do broto: o Claude Code não pergunta de novo
        args.push('--mcp-config', JSON.stringify(mcp), '--allowedTools', 'mcp__broto')
      }
      const proc = Bun.spawn(args, {
        cwd: p.pasta,
        stdout: 'pipe',
        stderr: 'pipe',
        // uma aprovação pode levar minutos: a chamada da ferramenta espera até 30
        env: { ...process.env, MCP_TOOL_TIMEOUT: String(30 * 60_000 + 30_000) },
      })
      if (p.sinal?.aborted) proc.kill()
      else p.sinal?.addEventListener('abort', () => proc.kill(), { once: true })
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

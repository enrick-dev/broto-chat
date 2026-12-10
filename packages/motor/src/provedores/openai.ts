import type { Chamada, Pedido, Provedor, Resposta, Turno } from '../historico'

/**
 * Chat Completions com ferramentas: serve para a OpenAI e para qualquer servidor compatível,
 * incluindo o Ollama local (`http://localhost:11434/v1`).
 */
export function openai(base: string, chave?: string): Provedor {
  return {
    async responde(p: Pedido): Promise<Resposta> {
      const corpo: Record<string, unknown> = {
        model: p.modelo,
        messages: [{ role: 'system', content: p.sistema }, ...traduz(p.turnos)],
      }
      if (p.ferramentas.length) {
        corpo.tools = p.ferramentas.map((f) => ({
          type: 'function',
          function: { name: f.nome, description: f.descricao, parameters: f.parametros },
        }))
      }
      const r = await fetch(`${base.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(chave ? { authorization: `Bearer ${chave}` } : {}),
        },
        body: JSON.stringify(corpo),
        ...(p.sinal ? { signal: p.sinal } : {}),
      })
      if (!r.ok) throw new Error(`${base} respondeu ${r.status}: ${(await r.text()).slice(0, 300)}`)
      const d = (await r.json()) as {
        choices: {
          message: {
            content?: string | null
            tool_calls?: { id: string; function: { name: string; arguments: string } }[]
          }
        }[]
        usage?: { prompt_tokens: number; completion_tokens: number }
      }
      const m = d.choices[0]?.message
      const chamadas: Chamada[] = (m?.tool_calls ?? []).map((c) => ({
        id: c.id,
        nome: c.function.name,
        argumentos: lerJson(c.function.arguments),
      }))
      return {
        texto: (m?.content ?? '').trim(),
        chamadas,
        uso: { entrada: d.usage?.prompt_tokens ?? 0, saida: d.usage?.completion_tokens ?? 0 },
      }
    },
  }
}

function lerJson(s: string): Record<string, unknown> {
  try {
    const v = JSON.parse(s)
    return v && typeof v === 'object' ? v : {}
  } catch {
    return {}
  }
}

function traduz(turnos: Turno[]) {
  const out: unknown[] = []
  for (const t of turnos) {
    if (t.papel === 'usuario') out.push({ role: 'user', content: t.texto })
    else if (t.papel === 'assistente') {
      out.push({
        role: 'assistant',
        content: t.texto || null,
        ...(t.chamadas.length
          ? {
              tool_calls: t.chamadas.map((c) => ({
                id: c.id,
                type: 'function',
                function: { name: c.nome, arguments: JSON.stringify(c.argumentos) },
              })),
            }
          : {}),
      })
    } else {
      for (const r of t.resultados) out.push({ role: 'tool', tool_call_id: r.chamadaId, content: r.conteudo })
      // a Chat Completions não aceita imagem no resultado: vai numa mensagem logo depois
      const fotos = t.resultados.filter((r) => r.imagem)
      if (fotos.length)
        out.push({
          role: 'user',
          content: fotos.map((r) => ({
            type: 'image_url',
            image_url: { url: `data:image/png;base64,${r.imagem}` },
          })),
        })
    }
  }
  return out
}

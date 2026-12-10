import type { Chamada, Pedido, Provedor, Resposta, Turno } from '../historico'

/** Anthropic Messages API, com ferramentas. */
export function anthropic(chave: string, base = 'https://api.anthropic.com'): Provedor {
  return {
    async responde(p: Pedido): Promise<Resposta> {
      const corpo = {
        model: p.modelo,
        max_tokens: p.esforco === 'alto' ? 8000 : 4000,
        system: p.sistema,
        messages: traduz(p.turnos),
        tools: p.ferramentas.map((f) => ({
          name: f.nome,
          description: f.descricao,
          input_schema: f.parametros,
        })),
      }
      const r = await fetch(`${base}/v1/messages`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': chave,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify(corpo),
        ...(p.sinal ? { signal: p.sinal } : {}),
      })
      if (!r.ok) throw new Error(`Anthropic respondeu ${r.status}: ${(await r.text()).slice(0, 300)}`)
      const d = (await r.json()) as {
        content: (
          | { type: 'text'; text: string }
          | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
        )[]
        usage?: { input_tokens: number; output_tokens: number }
      }
      const chamadas: Chamada[] = []
      let texto = ''
      for (const b of d.content) {
        if (b.type === 'text') texto += b.text
        else if (b.type === 'tool_use') chamadas.push({ id: b.id, nome: b.name, argumentos: b.input })
      }
      return {
        texto: texto.trim(),
        chamadas,
        uso: { entrada: d.usage?.input_tokens ?? 0, saida: d.usage?.output_tokens ?? 0 },
      }
    },
  }
}

function traduz(turnos: Turno[]) {
  return turnos.map((t) => {
    if (t.papel === 'usuario') return { role: 'user', content: t.texto }
    if (t.papel === 'assistente') {
      const content: unknown[] = []
      if (t.texto) content.push({ type: 'text', text: t.texto })
      for (const c of t.chamadas)
        content.push({ type: 'tool_use', id: c.id, name: c.nome, input: c.argumentos })
      return { role: 'assistant', content }
    }
    return {
      role: 'user',
      content: t.resultados.map((r) => ({
        type: 'tool_result',
        tool_use_id: r.chamadaId,
        content: r.imagem
          ? [
              { type: 'image', source: { type: 'base64', media_type: 'image/png', data: r.imagem } },
              { type: 'text', text: r.conteudo },
            ]
          : r.conteudo,
        is_error: r.erro ?? false,
      })),
    }
  })
}

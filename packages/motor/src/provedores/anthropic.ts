import type { Chamada, DefinicaoFerramenta, Pedido, Provedor, Resposta, Resultado, Turno } from '../historico'

/**
 * Anthropic Messages API, com ferramentas e cache de prompt. Três pontos de cache: o fim das
 * ferramentas, o fim do sistema (os dois estáveis entre execuções) e o último turno, para que
 * cada volta do laço releia o histórico do cache em vez de pagar a entrada inteira de novo.
 */
export function anthropic(chave: string, base = 'https://api.anthropic.com'): Provedor {
  return {
    async responde(p: Pedido): Promise<Resposta> {
      const corpo = {
        model: p.modelo,
        max_tokens: p.esforco === 'alto' ? 8000 : 4000,
        system: [{ type: 'text', text: p.sistema, cache_control: CACHE }],
        messages: comCache(traduz(p.turnos)),
        tools: ferramentas(p.ferramentas),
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
        usage?: {
          input_tokens: number
          output_tokens: number
          cache_creation_input_tokens?: number
          cache_read_input_tokens?: number
        }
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
        uso: { entrada: entradaDe(d.usage), saida: d.usage?.output_tokens ?? 0 },
      }
    },
  }
}

/**
 * As ferramentas como a API quer. As adiadas vão com `defer_loading` (ficam fora do contexto até
 * a busca devolver um tool_reference) e não podem levar `cache_control`: o ponto de cache fica na
 * última carregada. Como a lista é a mesma em todas as voltas, o prefixo cacheado não muda.
 */
export function ferramentas(lista: DefinicaoFerramenta[]) {
  const ultima = lista.findLastIndex((f) => !f.adiada)
  return lista.map((f, i) => ({
    name: f.nome,
    description: f.descricao,
    input_schema: f.parametros,
    ...(f.adiada ? { defer_loading: true } : {}),
    ...(i === ultima ? { cache_control: CACHE } : {}),
  }))
}

/** Resultado de uma busca de ferramentas: tool_reference, que a API expande nas definições. */
function conteudoDe(r: Resultado) {
  if (r.referencias?.length) return r.referencias.map((nome) => ({ type: 'tool_reference', tool_name: nome }))
  if (r.imagem)
    return [
      { type: 'image', source: { type: 'base64', media_type: 'image/png', data: r.imagem } },
      { type: 'text', text: r.conteudo },
    ]
  return r.conteudo
}

export function traduz(turnos: Turno[]) {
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
        content: conteudoDe(r),
        is_error: r.erro ?? false,
      })),
    }
  })
}

const CACHE = { type: 'ephemeral' } as const

/**
 * Tokens de entrada em "equivalentes de entrada", para a conta de custo seguir valendo: gravar
 * no cache custa 1,25× a entrada e ler dele custa 0,1×.
 */
function entradaDe(u?: {
  input_tokens: number
  cache_creation_input_tokens?: number
  cache_read_input_tokens?: number
}) {
  if (!u) return 0
  return Math.round(
    u.input_tokens + (u.cache_creation_input_tokens ?? 0) * 1.25 + (u.cache_read_input_tokens ?? 0) * 0.1,
  )
}

/** Marca o último bloco do último turno como ponto de cache. */
function comCache(msgs: ReturnType<typeof traduz>) {
  const ultima = msgs.at(-1)
  if (!ultima) return msgs
  const blocos: Record<string, unknown>[] =
    typeof ultima.content === 'string'
      ? [{ type: 'text', text: ultima.content }]
      : [...(ultima.content as Record<string, unknown>[])]
  const fim = blocos.at(-1)
  if (fim) blocos[blocos.length - 1] = { ...fim, cache_control: CACHE }
  return [...msgs.slice(0, -1), { ...ultima, content: blocos }]
}

import { afterAll, describe, expect, test } from 'bun:test'
import { openai } from './openai'

const pedido = {
  sistema: 's',
  turnos: [{ papel: 'usuario' as const, texto: 'oi' }],
  ferramentas: [],
  modelo: 'llama3',
  pasta: '.',
  esforco: 'medio' as const,
}

let corpo = ''
const servidor = Bun.serve({
  port: 0,
  async fetch(req) {
    const u = new URL(req.url)
    if (u.pathname === '/ok/chat/completions') {
      corpo = await req.text()
      return Response.json({
        choices: [{ message: { content: ' oi ' } }],
        usage: { prompt_tokens: 5, completion_tokens: 2 },
      })
    }
    return new Response('model "llama3" not found, try pulling it first', { status: 404 })
  },
})
afterAll(() => servidor.stop(true))
const url = `http://localhost:${servidor.port}`

describe('provedor openai compatível', () => {
  test('mede o uso em tokens', async () => {
    const r = await openai(`${url}/ok`, undefined, { local: true }).responde(pedido)
    expect(r.texto).toBe('oi')
    expect(r.uso).toEqual({ entrada: 5, saida: 2 })
    expect(JSON.parse(corpo).model).toBe('llama3')
  })

  test('local: modelo não baixado vira mensagem clara', async () => {
    await expect(openai(`${url}/x`, undefined, { local: true }).responde(pedido)).rejects.toThrow(
      'não está baixado',
    )
  })

  test('local: runtime offline vira mensagem clara', async () => {
    servidor.stop(true)
    await expect(openai(url, undefined, { local: true }).responde(pedido)).rejects.toThrow('não respondeu')
  })
})

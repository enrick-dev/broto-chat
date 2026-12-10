// Servidor MCP mínimo por stdio, só para os testes do motor.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'

const s = new McpServer({ name: 'eco', version: '1.0.0' })
s.registerTool(
  'eco',
  { description: 'Devolve o texto', inputSchema: { texto: z.string() }, annotations: { readOnlyHint: true } },
  async ({ texto }) => ({ content: [{ type: 'text', text: `eco: ${texto}` }] }),
)
await s.connect(new StdioServerTransport())

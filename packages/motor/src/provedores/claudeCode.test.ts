import { afterAll, describe, expect, test } from 'bun:test'
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { claudeCode } from './claudeCode'

const dir = mkdtempSync(join(tmpdir(), 'broto-cc-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

/** Um "claude" de mentira: grava os argumentos e o ambiente que recebeu e responde em JSON. */
function falso() {
  const saida = join(dir, 'args.json')
  const bin = join(dir, 'claude')
  writeFileSync(
    bin,
    `#!/bin/sh\nprintf '%s\\n' "$@" > "${saida}"\nprintf '%s' "$MCP_TOOL_TIMEOUT" > "${saida}.env"\necho '{"result":" oi ","usage":{"input_tokens":3,"output_tokens":4}}'\n`,
  )
  chmodSync(bin, 0o755)
  return {
    bin,
    args: () => readFileSync(saida, 'utf8').split('\n'),
    env: () => readFileSync(`${saida}.env`, 'utf8'),
  }
}

const base = {
  sistema: 'sistema',
  turnos: [{ papel: 'usuario' as const, texto: 'olá' }],
  ferramentas: [],
  modelo: 'padrão',
  esforco: 'medio' as const,
  pasta: dir,
}

describe('provedor Claude Code', () => {
  test('com ponte: só as ferramentas do broto são liberadas, sem pular permissões', async () => {
    const f = falso()
    const r = await claudeCode(f.bin).responde({
      ...base,
      ponte: { url: 'http://x/api/mcp/ponte', token: 'brt_abc' },
    })
    expect(r.texto).toBe('oi')
    expect(r.uso).toEqual({ entrada: 3, saida: 4 })
    const a = f.args()
    expect(a[a.indexOf('--allowedTools') + 1]).toBe('mcp__broto')
    expect(a).not.toContain('--dangerously-skip-permissions')
    expect(a[a.indexOf('--permission-mode') + 1]).toBe('acceptEdits')
    expect(a).not.toContain('--model')
    const mcp = JSON.parse(a[a.indexOf('--mcp-config') + 1] ?? '')
    expect(mcp.mcpServers.broto.headers.Authorization).toBe('Bearer brt_abc')
    expect(f.env()).toBe(String(30 * 60_000 + 30_000))
  })

  test('sem ponte não passa MCP nem libera ferramenta nenhuma; modelo explícito vai junto', async () => {
    const f = falso()
    await claudeCode(f.bin).responde({ ...base, modelo: 'sonnet' })
    const a = f.args()
    expect(a).not.toContain('--mcp-config')
    expect(a).not.toContain('--allowedTools')
    expect(a[a.indexOf('--model') + 1]).toBe('sonnet')
  })

  test('saída que não é JSON vira o texto; código de saída diferente de zero vira erro', async () => {
    const bin = join(dir, 'ruim')
    writeFileSync(bin, '#!/bin/sh\necho "texto solto"\n')
    chmodSync(bin, 0o755)
    expect((await claudeCode(bin).responde(base)).texto).toBe('texto solto')
    const quebra = join(dir, 'quebra')
    writeFileSync(quebra, '#!/bin/sh\necho "falhou" >&2\nexit 3\n')
    chmodSync(quebra, 0o755)
    await expect(claudeCode(quebra).responde(base)).rejects.toThrow('saiu com 3')
  })
})

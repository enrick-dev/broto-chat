import { describe, expect, test } from 'bun:test'
import { mkdtempSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { criaCifra, segredoMestre } from './cifra'

describe('cifra', () => {
  test('cifra e decifra de volta', async () => {
    const c = await criaCifra('s1')
    expect(await c.decifra(await c.cifra('sk-abc'))).toBe('sk-abc')
  })

  test('o texto não aparece no valor cifrado e o iv muda a cada vez', async () => {
    const c = await criaCifra('s1')
    const a = await c.cifra('sk-abc')
    const b = await c.cifra('sk-abc')
    expect(a).not.toContain('sk-abc')
    expect(a).not.toBe(b)
  })

  test('outro segredo não decifra', async () => {
    const a = await criaCifra('s1')
    const b = await criaCifra('s2')
    await expect(b.decifra(await a.cifra('x'))).rejects.toThrow()
  })

  test('valor adulterado ou malformado falha', async () => {
    const c = await criaCifra('s1')
    const [iv, dados] = (await c.cifra('x')).split('.')
    const alterado = `${iv}.${dados?.startsWith('A') ? 'B' : 'A'}${dados?.slice(1)}`
    await expect(c.decifra(alterado)).rejects.toThrow()
    await expect(c.decifra('semponto')).rejects.toThrow('segredo malformado')
  })

  test('segredo mestre gerado é persistido com modo 0600', () => {
    const dir = mkdtempSync(join(tmpdir(), 'broto-cifra-'))
    const s = segredoMestre(dir)
    expect(s.length).toBeGreaterThanOrEqual(32)
    expect(segredoMestre(dir)).toBe(s)
    expect(readFileSync(join(dir, 'segredo'), 'utf8').trim()).toBe(s)
    expect(statSync(join(dir, 'segredo')).mode & 0o777).toBe(0o600)
    expect(segredoMestre(dir, 'definido')).toBe('definido')
  })
})

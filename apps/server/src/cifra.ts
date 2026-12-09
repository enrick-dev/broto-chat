import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Cifra dos segredos (chaves de provedores) com AES-256-GCM. A chave deriva do BROTO_SECRET;
 * sem ele, um segredo aleatório é gerado uma vez em DATA_DIR/segredo.
 */
export function segredoMestre(dataDir: string, definido?: string) {
  if (definido) return definido
  mkdirSync(dataDir, { recursive: true })
  const arq = join(dataDir, 'segredo')
  if (existsSync(arq)) return readFileSync(arq, 'utf8').trim()
  const novo = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url')
  writeFileSync(arq, novo, { mode: 0o600 })
  return novo
}

export async function criaCifra(segredo: string) {
  const bruto = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`broto.chat:${segredo}`))
  const chave = await crypto.subtle.importKey('raw', bruto, 'AES-GCM', false, ['encrypt', 'decrypt'])
  return {
    async cifra(texto: string) {
      const iv = crypto.getRandomValues(new Uint8Array(12))
      const c = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, chave, new TextEncoder().encode(texto))
      return `${Buffer.from(iv).toString('base64url')}.${Buffer.from(c).toString('base64url')}`
    },
    async decifra(valor: string) {
      const [iv, c] = valor.split('.')
      if (!iv || !c) throw new Error('segredo malformado')
      const p = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: Buffer.from(iv, 'base64url') },
        chave,
        Buffer.from(c, 'base64url'),
      )
      return new TextDecoder().decode(p)
    },
  }
}

export type Cifra = Awaited<ReturnType<typeof criaCifra>>

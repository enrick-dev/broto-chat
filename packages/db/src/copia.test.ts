import { Database } from 'bun:sqlite'
import { expect, test } from 'bun:test'
import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Banco } from './index'

// a cópia noturna da VPS roda um binário que pode ser mais novo que o servidor ligado (#456):
// ela não pode migrar nem criar o banco de origem.

test('copiaDe não migra nem muda a origem com versão antiga', () => {
  const pasta = mkdtempSync(join(tmpdir(), 'broto-copiade-'))
  const origem = join(pasta, 'broto.db')
  const velho = new Database(origem, { create: true })
  velho.exec("CREATE TABLE t (x TEXT); INSERT INTO t VALUES ('oi'); PRAGMA user_version = 1;")
  velho.close()
  const antes = readFileSync(origem)

  const destino = join(pasta, 'copia.db')
  Banco.copiaDe(origem, destino)

  expect(readFileSync(origem).equals(antes)).toBe(true)
  const o = new Database(origem, { readonly: true })
  expect((o.query('PRAGMA user_version').get() as { user_version: number }).user_version).toBe(1)
  o.close()
  const c = new Database(destino, { readonly: true })
  expect((c.query('SELECT x FROM t').get() as { x: string }).x).toBe('oi')
  expect((c.query('PRAGMA user_version').get() as { user_version: number }).user_version).toBe(1)
  c.close()
})

test('copiaDe falha sem a origem e não cria banco vazio', () => {
  const pasta = mkdtempSync(join(tmpdir(), 'broto-copiade-'))
  const origem = join(pasta, 'broto.db')
  expect(() => Banco.copiaDe(origem, join(pasta, 'copia.db'))).toThrow('banco não encontrado')
  expect(existsSync(origem)).toBe(false)
  expect(existsSync(join(pasta, 'copia.db'))).toBe(false)
})

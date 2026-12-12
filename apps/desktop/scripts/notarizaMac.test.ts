import { afterAll, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { appsDoMac, resultadoDaNotarizacao } from './notarizaMac'

const raiz = mkdtempSync(join(tmpdir(), 'notariza-mac-'))
afterAll(() => rmSync(raiz, { recursive: true, force: true }))

test('acha os dois apps de Mac e o zip de cada um, com o nome do empacota.ts', () => {
  const build = join(raiz, 'build')
  for (const pasta of ['broto.chat-darwin-x64', 'broto.chat-darwin-arm64', 'broto.chat-win32-x64'])
    mkdirSync(join(build, 'pacote', pasta), { recursive: true })
  expect(appsDoMac(build, '0.3.0')).toEqual([
    {
      arch: 'arm64',
      app: join(build, 'pacote', 'broto.chat-darwin-arm64', 'broto.chat.app'),
      zip: join(build, 'broto.chat-0.3.0-mac-arm64.zip'),
    },
    {
      arch: 'x64',
      app: join(build, 'pacote', 'broto.chat-darwin-x64', 'broto.chat.app'),
      zip: join(build, 'broto.chat-0.3.0-mac-x64.zip'),
    },
  ])
})

test('sem build, nenhum app', () => {
  expect(appsDoMac(join(raiz, 'nada'), '0.3.0')).toEqual([])
})

test('lê a resposta do notarytool', () => {
  expect(resultadoDaNotarizacao('{"id":"abc-1","status":"Accepted","message":"ok"}')).toEqual({
    id: 'abc-1',
    aceito: true,
    status: 'Accepted',
  })
  expect(resultadoDaNotarizacao('{"id":"abc-2","status":"Invalid"}').aceito).toBe(false)
  expect(resultadoDaNotarizacao('{}')).toEqual({ id: '', aceito: false, status: 'desconhecido' })
  expect(() => resultadoDaNotarizacao('Error: HTTP 401')).toThrow('JSON')
})

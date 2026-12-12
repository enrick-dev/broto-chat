import { afterAll, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { appsDoMac, resultadoDaNotarizacao } from './notarizaMac'

const raiz = mkdtempSync(join(tmpdir(), 'notariza-mac-'))
afterAll(() => rmSync(raiz, { recursive: true, force: true }))

/** Um build com os apps e zips pedidos, como o empacota.ts deixa. */
function build(apps: string[], zips: string[]) {
  const b = mkdtempSync(join(raiz, 'build-'))
  for (const arch of apps)
    mkdirSync(join(b, 'pacote', `broto.chat-darwin-${arch}`, 'broto.chat.app'), { recursive: true })
  mkdirSync(join(b, 'pacote', 'broto.chat-win32-x64'), { recursive: true })
  for (const nome of zips) writeFileSync(join(b, nome), 'zip')
  return b
}

const ZIPS = ['broto.chat-0.3.0-mac-arm64.zip', 'broto.chat-0.3.0-mac-x64.zip']

test('acha os dois apps de Mac e o zip de cada um, com o nome do empacota.ts', () => {
  const b = build(['x64', 'arm64'], [...ZIPS, 'broto.chat-0.3.0-windows-x64.zip'])
  expect(appsDoMac(b, '0.3.0')).toEqual([
    {
      arch: 'arm64',
      app: join(b, 'pacote', 'broto.chat-darwin-arm64', 'broto.chat.app'),
      zip: join(b, 'broto.chat-0.3.0-mac-arm64.zip'),
    },
    {
      arch: 'x64',
      app: join(b, 'pacote', 'broto.chat-darwin-x64', 'broto.chat.app'),
      zip: join(b, 'broto.chat-0.3.0-mac-x64.zip'),
    },
  ])
})

test('falha quando o app arm64 sumiu e só o zip ficou (nunca publica sem notarizar)', () => {
  expect(() => appsDoMac(build(['x64'], ZIPS), '0.3.0')).toThrow('arm64')
})

test('falha quando falta o zip de uma arquitetura', () => {
  expect(() => appsDoMac(build(['arm64', 'x64'], [ZIPS[0] as string]), '0.3.0')).toThrow('x64')
})

test('falha com um zip de Mac que não é de nenhum app do build', () => {
  const b = build(['arm64', 'x64'], [...ZIPS, 'broto.chat-0.2.9-mac-arm64.zip'])
  expect(() => appsDoMac(b, '0.3.0')).toThrow('sem app')
})

test('sem build, falha', () => {
  expect(() => appsDoMac(join(raiz, 'nada'), '0.3.0')).toThrow('falta')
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

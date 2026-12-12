import { afterAll, expect, test } from 'bun:test'
import { config, VERSAO } from '@broto/config'
import { Banco } from '@broto/db'
import { criaApp } from './app'
import { criaCifra } from './cifra'
import { notasDaVersao } from './notasVersao'

const { app, motor } = criaApp({
  config: config({ DATA_DIR: '/tmp/broto-notas', OLLAMA_URL: 'http://127.0.0.1:1', CADASTRO_ABERTO: 'true' }),
  db: new Banco(),
  cifra: await criaCifra('n'.repeat(32)),
})
afterAll(() => motor.encerra())

const pede = (caminho: string, cookie = '', metodo = 'GET', corpo?: unknown) =>
  app.request(caminho, {
    method: metodo,
    headers: { 'content-type': 'application/json', cookie },
    ...(corpo ? { body: JSON.stringify(corpo) } : {}),
  })
const cadastra = async (email: string) =>
  (
    (
      await pede('/api/conta/cadastro', '', 'POST', { nome: 'Pessoa', email, senha: 'senha-bem-longa-1' })
    ).headers.get('set-cookie') ?? ''
  ).split(';')[0] as string

test('a versão em uso tem notas', () => {
  expect(notasDaVersao(VERSAO).length).toBeGreaterThan(0)
  expect(notasDaVersao('9.9.9')).toEqual([])
})

test('notas da versão atual: sem login 401; depois de ver, só quem viu fica como visto', async () => {
  expect((await pede('/api/conta/notas-versao')).status).toBe(401)
  const ana = await cadastra('ana@x.com')
  const bia = await cadastra('bia@x.com')
  const antes = (await (await pede('/api/conta/notas-versao', ana)).json()) as {
    versao: string
    notas: string[]
    visto: boolean
  }
  expect(antes).toMatchObject({ versao: VERSAO, visto: false })
  expect(antes.notas.length).toBeGreaterThan(0)
  expect((await pede('/api/conta/notas-versao/visto', ana, 'POST')).status).toBe(200)
  expect((await pede('/api/conta/notas-versao/visto', ana, 'POST')).status).toBe(200) // repetir não quebra
  expect(((await (await pede('/api/conta/notas-versao', ana)).json()) as { visto: boolean }).visto).toBe(true)
  expect(((await (await pede('/api/conta/notas-versao', bia)).json()) as { visto: boolean }).visto).toBe(
    false,
  )
}, 30_000)

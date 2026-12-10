/**
 * Contas de IA (#140, ADR 0028): várias por workspace, ordem, renomear, remover com volta,
 * e a credencial só no cofre de segredos. Sem rede e sem banco externo.
 */
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, spyOn, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { criaApp } from './app'
import { criaCifra } from './cifra'

setDefaultTimeout(30_000)

const dir = mkdtempSync(join(tmpdir(), 'broto-contas-ia-'))
const cfg = config({
  DATA_DIR: dir,
  OLLAMA_URL: 'http://127.0.0.1:1',
  PUBLIC_URL: 'http://broto.test',
  LIMITE_TENTATIVAS: '1000',
})
const banco = new Banco()
let app: ReturnType<typeof criaApp>

beforeAll(async () => {
  app = criaApp({ config: cfg, db: banco, cifra: await criaCifra('s'.repeat(32)) })
})
afterAll(() => {
  app.motor.encerra()
  rmSync(dir, { recursive: true, force: true })
})

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any

const pessoa = () => {
  let cookie = ''
  return async (metodo: string, caminho: string, corpo?: unknown) => {
    const r = await app.app.request(caminho, {
      method: metodo,
      headers: { 'content-type': 'application/json', cookie },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
    })
    const sc = r.headers.get('set-cookie')
    if (sc) cookie = sc.split(';')[0] ?? ''
    const texto = await r.text()
    let dados: Json = null
    try {
      dados = JSON.parse(texto)
    } catch {}
    return { status: r.status, dados, texto }
  }
}

const CHAVE = 'sk-ant-api03-SEGREDO-DE-TESTE-abcd1234'

describe('contas de IA', () => {
  const dona = pessoa()
  const outra = pessoa()
  let ws = ''
  let wsOutra = ''
  const base = () => `/api/w/${ws}/contas-ia`

  beforeAll(async () => {
    ws = (
      await dona('POST', '/api/conta/cadastro', {
        nome: 'Dona',
        email: 'dona@contas.test',
        senha: 'senha-bem-longa-1',
      })
    ).dados.workspaces[0].id
    wsOutra = (
      await outra('POST', '/api/conta/cadastro', {
        nome: 'Outra',
        email: 'outra@contas.test',
        senha: 'senha-bem-longa-1',
      })
    ).dados.workspaces[0].id
  })

  test('adiciona, lista na ordem e nunca devolve a credencial', async () => {
    const logs = [spyOn(console, 'log'), spyOn(console, 'error'), spyOn(console, 'warn')]
    const a = await dona('POST', base(), {
      provedor: 'anthropic',
      apelido: 'Pessoal',
      credencial: CHAVE,
      plano: 'Max',
    })
    const b = await dona('POST', base(), {
      provedor: 'anthropic',
      apelido: 'Trabalho',
      credencial: 'sk-ant-outra-9999',
    })
    expect(a.status).toBe(201)
    expect(a.dados.ordem).toBe(0)
    expect(b.dados.ordem).toBe(1)
    expect(a.dados.ultimos4).toBe('1234')
    const lista = await dona('GET', base())
    expect(lista.dados.map((x: Json) => x.apelido)).toEqual(['Pessoal', 'Trabalho'])
    for (const t of [a.texto, b.texto, lista.texto]) {
      expect(t).not.toContain(CHAVE)
      expect(t).not.toContain('SEGREDO-DE-TESTE')
      expect(t).not.toContain('credencial')
    }
    // nada de credencial em log
    for (const l of logs) {
      expect(JSON.stringify(l.mock.calls)).not.toContain('SEGREDO-DE-TESTE')
      l.mockRestore()
    }
    // no cofre de segredos, e cifrada
    const guardado = banco.segredo(ws, `conta-ia:${a.dados.id}`)
    expect(guardado).toBeTruthy()
    expect(guardado).not.toContain('SEGREDO-DE-TESTE')
    // o resto da API de leitura também não vaza
    for (const caminho of [`/api/w/${ws}`, `/api/w/${ws}/cofre`]) {
      expect((await dona('GET', caminho)).texto).not.toContain('SEGREDO-DE-TESTE')
    }
  })

  test('erro de validação não ecoa a credencial', async () => {
    const r = await dona('POST', base(), { provedor: 'nao-existe', apelido: 'X', credencial: CHAVE })
    expect(r.status).toBe(400)
    expect(r.texto).not.toContain('SEGREDO-DE-TESTE')
  })

  test('anthropic sem chave e apelido repetido são recusados', async () => {
    expect((await dona('POST', base(), { provedor: 'anthropic', apelido: 'Sem chave' })).status).toBe(400)
    expect(
      (await dona('POST', base(), { provedor: 'anthropic', apelido: 'pessoal', credencial: 'x-1234' }))
        .status,
    ).toBe(409)
  })

  test('renomeia e desativa', async () => {
    const [a] = (await dona('GET', base())).dados
    const r = await dona('PATCH', `${base()}/${a.id}`, { apelido: 'Casa', estado: 'desativada' })
    expect(r.status).toBe(200)
    expect(r.dados.apelido).toBe('Casa')
    expect(r.dados.estado).toBe('desativada')
    expect((await dona('PATCH', `${base()}/${a.id}`, { apelido: 'trabalho' })).status).toBe(409)
    // estado de limite e inválida só o servidor marca
    expect((await dona('PATCH', `${base()}/${a.id}`, { estado: 'limite' })).status).toBe(400)
  })

  test('reordena e recusa lista incompleta', async () => {
    const [a, b] = (await dona('GET', base())).dados
    expect((await dona('PATCH', `${base()}/reordenar`, { ids: [a.id] })).status).toBe(400)
    expect((await dona('PATCH', `${base()}/reordenar`, { ids: [a.id, a.id] })).status).toBe(400)
    const r = await dona('PATCH', `${base()}/reordenar`, { ids: [b.id, a.id] })
    expect(r.status).toBe(200)
    expect(r.dados.map((x: Json) => x.apelido)).toEqual(['Trabalho', 'Casa'])
  })

  test('remove, some da lista e volta; depois do prazo a credencial é apagada', async () => {
    const [b, a] = (await dona('GET', base())).dados
    expect((await dona('DELETE', `${base()}/${b.id}`)).status).toBe(200)
    expect((await dona('GET', base())).dados.map((x: Json) => x.id)).toEqual([a.id])
    const volta = await dona('POST', `${base()}/${b.id}/restaurar`)
    expect(volta.status).toBe(200)
    expect((await dona('GET', base())).dados.map((x: Json) => x.id)).toEqual([a.id, b.id])
    // remove de novo e passa do prazo
    await dona('DELETE', `${base()}/${b.id}`)
    const velhas = banco.purgaContasIaRemovidas(Date.now() + 1)
    expect(velhas.map((x) => x.id)).toEqual([b.id])
  })

  test('outro workspace não vê nem mexe nas contas', async () => {
    const [a] = (await dona('GET', base())).dados
    expect((await outra('GET', base())).status).toBeGreaterThanOrEqual(403)
    const dela = `/api/w/${wsOutra}/contas-ia`
    expect((await outra('GET', dela)).dados).toEqual([])
    expect((await outra('PATCH', `${dela}/${a.id}`, { apelido: 'invasão' })).status).toBe(404)
    expect((await outra('DELETE', `${dela}/${a.id}`)).status).toBe(404)
    expect((await outra('POST', `${dela}/${a.id}/restaurar`)).status).toBe(404)
  })

  test('sem login não abre', async () => {
    const anonimo = pessoa()
    expect((await anonimo('GET', base())).status).toBe(401)
  })

  test('fica no rastro, sem a credencial', async () => {
    const eventos = banco.eventos(ws, 100)
    expect(eventos.some((e) => e.tipo === 'conta_ia.criada')).toBe(true)
    expect(JSON.stringify(eventos)).not.toContain('SEGREDO-DE-TESTE')
  })
})

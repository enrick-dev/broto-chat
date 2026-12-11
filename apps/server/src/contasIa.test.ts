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
  CADASTRO_ABERTO: 'true',
  LIMITE_TENTATIVAS: '1000',
  MAX_CONTAS_IA: '5',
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

describe('segredos do workspace', () => {
  test('DELETE só aceita nomes conhecidos; o resto do cofre fica intacto', async () => {
    const u = pessoa()
    const id = (
      await u('POST', '/api/conta/cadastro', {
        nome: 'Seg',
        email: 'seg@contas.test',
        senha: 'senha-bem-longa-1',
      })
    ).dados.workspaces[0].id
    banco.guardaSegredo(id, 'conta-ia:abc', 'cifrado')
    expect((await u('DELETE', `/api/w/${id}/segredos/conta-ia:abc`)).status).toBe(400)
    expect(banco.segredo(id, 'conta-ia:abc')).toBe('cifrado')
    expect(banco.eventos(id, 50, { tipo: 'segredo.apagado' })).toHaveLength(0)
    banco.guardaSegredo(id, 'OPENAI_API_KEY', 'valor-secreto-xyz')
    expect((await u('DELETE', `/api/w/${id}/segredos/OPENAI_API_KEY`)).status).toBe(200)
    const apagados = banco.eventos(id, 50, { tipo: 'segredo.apagado' })
    expect(apagados).toHaveLength(1)
    expect(apagados[0]?.resumo).toBe('Apagou OPENAI_API_KEY')
    expect(JSON.stringify(apagados)).not.toContain('valor-secreto-xyz')
    const outro = pessoa()
    const idOutro = (
      await outro('POST', '/api/conta/cadastro', {
        nome: 'O',
        email: 'o2@contas.test',
        senha: 'senha-bem-longa-1',
      })
    ).dados.workspaces[0].id
    banco.guardaSegredo(id, 'OPENAI_API_KEY', 'cifrado')
    expect((await outro('DELETE', `/api/w/${id}/segredos/OPENAI_API_KEY`)).status).toBeGreaterThanOrEqual(403)
    expect(banco.segredo(id, 'OPENAI_API_KEY')).toBe('cifrado')
    expect(idOutro).not.toBe(id)
  })
})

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

  test('chave curta não mostra os últimos 4', async () => {
    const r = await dona('POST', base(), { provedor: 'openai', apelido: 'Curta', credencial: 'abc-1234' })
    expect(r.status).toBe(201)
    expect(r.dados.ultimos4).toBe('')
    expect(r.texto).not.toContain('abc-1234')
    await dona('DELETE', `${base()}/${r.dados.id}`)
  })

  test('conta inválida só volta a ativa trocando a credencial, que não aparece em lugar nenhum', async () => {
    const [a] = (await dona('GET', base())).dados
    banco.atualizaContaIa(a.id, { estado: 'invalida' })
    const logs = [spyOn(console, 'log'), spyOn(console, 'error'), spyOn(console, 'warn')]
    const sem = await dona('PATCH', `${base()}/${a.id}`, { estado: 'ativa' })
    expect(sem.status).toBe(409)
    const NOVA = 'sk-ant-api03-NOVA-CHAVE-DE-TESTE-wxyz'
    const antes = banco.segredo(ws, `conta-ia:${a.id}`)
    const r = await dona('PUT', `${base()}/${a.id}/credencial`, { credencial: NOVA })
    expect(r.status).toBe(200)
    expect(r.dados.estado).toBe('ativa')
    expect(r.dados.ultimos4).toBe('wxyz')
    expect(r.texto).not.toContain('NOVA-CHAVE')
    expect(banco.segredo(ws, `conta-ia:${a.id}`)).not.toBe(antes)
    expect(JSON.stringify(banco.eventos(ws, 100))).not.toContain('NOVA-CHAVE')
    for (const l of logs) {
      expect(JSON.stringify(l.mock.calls)).not.toContain('NOVA-CHAVE')
      l.mockRestore()
    }
    expect(
      (await outra('PUT', `/api/w/${wsOutra}/contas-ia/${a.id}/credencial`, { credencial: NOVA })).status,
    ).toBe(404)
    expect((await dona('PUT', `${base()}/${a.id}/credencial`, {})).status).toBe(400)
  })

  test('conta local: endereço obrigatório e válido, chave opcional, rastro, sem rede', async () => {
    const lista = `/api/w/${wsOutra}/contas-ia`
    const cria = (corpo: Json) => outra('POST', lista, corpo)
    expect((await cria({ provedor: 'ollama', apelido: 'Sem endereço' })).status).toBe(400)
    for (const ruim of [
      'localhost:11434',
      'ftp://x/v1',
      'http://eu:senha@localhost/v1',
      'lixo',
      'http://169.254.169.254/latest',
      'http://example.com/v1',
      'http://10.0.0.5:11434/v1',
      'http://qualquer.localhost:11434/v1',
    ])
      expect((await cria({ provedor: 'ollama', apelido: 'Ruim', enderecoBase: ruim })).status).toBe(400)
    expect(
      (
        await cria({
          provedor: 'anthropic',
          apelido: 'Nuvem',
          credencial: CHAVE,
          enderecoBase: 'http://localhost:1/v1',
        })
      ).status,
    ).toBe(400)
    const ok = await cria({
      provedor: 'ollama',
      apelido: 'Ollama do Mac',
      runtime: 'ollama',
      enderecoBase: 'http://localhost:11434/v1/',
      modelo: 'llama3.2',
    })
    expect(ok.status).toBe(201)
    expect(ok.dados.enderecoBase).toBe('http://localhost:11434/v1')
    expect(ok.dados.runtime).toBe('ollama')
    expect(ok.dados.modelo).toBe('llama3.2')
    expect(ok.dados.ultimos4).toBe('')
    expect((await outra('GET', lista)).dados.some((x: Json) => x.id === ok.dados.id)).toBe(true)
    expect((await outra('DELETE', `${lista}/${ok.dados.id}`)).status).toBe(200)
    const tipos = banco.eventos(wsOutra, 100).map((e) => e.tipo)
    expect(tipos).toContain('conta_ia.criada')
    expect(tipos).toContain('conta_ia.removida')
  })

  test('conta local ativa vira o endereço do motor (sem rede)', async () => {
    const lista = `/api/w/${wsOutra}/contas-ia`
    const c = await outra('POST', lista, {
      provedor: 'ollama',
      apelido: 'LM Studio',
      runtime: 'lmstudio',
      enderecoBase: 'http://localhost:1234/v1',
    })
    expect(c.status).toBe(201)
    const urls: string[] = []
    const f = spyOn(globalThis, 'fetch').mockImplementation((async (u: unknown) => {
      urls.push(String(u))
      return new Response(
        JSON.stringify({ choices: [{ message: { content: 'oi' }, finish_reason: 'stop' }], usage: {} }),
        { status: 200 },
      )
    }) as unknown as typeof fetch)
    try {
      const agente = { provedor: 'ollama', workspaceId: wsOutra } as Parameters<typeof app.motor.provedor>[0]
      await app.motor
        .provedor(agente)
        .responde({ modelo: 'm', sistema: 's', turnos: [], ferramentas: [] } as never)
    } finally {
      f.mockRestore()
    }
    expect(urls[0]).toBe('http://localhost:1234/v1/chat/completions')
    await outra('DELETE', `${lista}/${c.dados.id}`)
  })

  test('teto de contas em uso: 409 em português', async () => {
    let r = { status: 201 } as { status: number; dados?: Json }
    for (let i = 0; i < 6 && r.status === 201; i++)
      r = await dona('POST', base(), {
        provedor: 'ollama',
        apelido: `Local ${i}`,
        enderecoBase: 'http://localhost:11434/v1',
      })
    expect(r.status).toBe(409)
    expect(r.dados.erro ?? r.dados.mensagem ?? JSON.stringify(r.dados)).toContain('contas de IA')
    const lista = (await dona('GET', base())).dados
    expect(lista.length).toBe(5)
    // restaurar também respeita o teto
    const alvo = lista[lista.length - 1]
    await dona('DELETE', `${base()}/${alvo.id}`)
    await dona('POST', base(), {
      provedor: 'ollama',
      apelido: 'Ocupa a vaga',
      enderecoBase: 'http://localhost:11434/v1',
    })
    expect((await dona('POST', `${base()}/${alvo.id}/restaurar`)).status).toBe(409)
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

describe('runtimes locais (#254)', () => {
  const falso = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url)
    if (u.includes(':11434/v1/models')) return Response.json({ data: [{ id: 'llama3.1:8b' }] })
    if (u.endsWith('/chat/completions') && init?.method === 'POST')
      return Response.json({
        choices: [
          {
            message: {
              tool_calls: [{ function: { name: 'dizer_ola', arguments: '{"nome":"teste"}' } }],
            },
          },
        ],
      })
    throw new Error('sem rede')
  }) as typeof fetch

  const comFalso = async () => {
    const dir2 = mkdtempSync(join(tmpdir(), 'broto-locais-'))
    const a = criaApp({
      config: config({ DATA_DIR: dir2, PUBLIC_URL: 'http://broto.test', CADASTRO_ABERTO: 'true' }),
      db: new Banco(),
      cifra: await criaCifra('s'.repeat(32)),
      buscaLocal: falso,
    })
    return { a, dir2 }
  }

  test('lista o que achou e testa a capacidade, só em 127.0.0.1', async () => {
    const { a, dir2 } = await comFalso()
    let cookie = ''
    const chama = async (m: string, p: string, corpo?: unknown) => {
      const r = await a.app.request(p, {
        method: m,
        headers: { 'content-type': 'application/json', cookie },
        ...(corpo ? { body: JSON.stringify(corpo) } : {}),
      })
      const sc = r.headers.get('set-cookie')
      if (sc) cookie = sc.split(';')[0] ?? ''
      return { status: r.status, dados: (await r.json().catch(() => null)) as Json }
    }
    const cad = await chama('POST', '/api/conta/cadastro', {
      nome: 'Ana',
      email: 'ana@locais.test',
      senha: 'senha-bem-longa-1',
    })
    expect(cad.status).toBeLessThan(300)
    const slug = cad.dados.workspaces[0].id
    const l = await chama('GET', `/api/w/${slug}/contas-ia/locais`)
    expect(l.status).toBe(200)
    expect(l.dados.runtimes).toHaveLength(1)
    expect(l.dados.runtimes[0].nome).toBe('Ollama')
    const t = await chama('POST', `/api/w/${slug}/contas-ia/locais/testar`, {
      base: 'http://127.0.0.1:11434/v1',
      modelo: 'llama3.1:8b',
    })
    expect(t.dados.capacidade).toBe('bom_com_ferramentas')
    const fora = await chama('POST', `/api/w/${slug}/contas-ia/locais/testar`, {
      base: 'http://10.0.0.5:11434/v1',
      modelo: 'x',
    })
    expect(fora.status).toBe(400)
    a.motor.encerra()
    rmSync(dir2, { recursive: true, force: true })
  })
})

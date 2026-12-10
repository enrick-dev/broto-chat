import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { conectaMaquina } from '../../maquina/src/conecta'
import { filtroSomenteVer, recursos } from '../../maquina/src/tela'
import { criaApp } from './app'
import { criaCifra } from './cifra'

const dir = mkdtempSync(join(tmpdir(), 'broto-maq-'))
const banco = new Banco()
let app: ReturnType<typeof criaApp>
let srv: ReturnType<typeof Bun.serve>
let base = ''
let cookie = ''
let ws = ''
let maquina: ReturnType<typeof conectaMaquina> | null = null

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any
const pede = async (
  metodo: string,
  caminho: string,
  corpo?: unknown,
): Promise<{ status: number; dados: Json }> => {
  const r = await fetch(`${base}${caminho}`, {
    method: metodo,
    headers: { 'content-type': 'application/json', cookie },
    ...(corpo ? { body: JSON.stringify(corpo) } : {}),
  })
  const sc = r.headers.get('set-cookie')
  if (sc) cookie = sc.split(';')[0] ?? ''
  const tipo = r.headers.get('content-type') ?? ''
  return { status: r.status, dados: tipo.includes('json') ? await r.json() : await r.text() }
}
const ate = async (f: () => boolean | Promise<boolean>, ms = 8000) => {
  const fim = Date.now() + ms
  while (Date.now() < fim) {
    if (await f()) return true
    await Bun.sleep(50)
  }
  return false
}

beforeAll(async () => {
  const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' })
  app = criaApp({ config: cfg, db: banco, cifra: await criaCifra('y'.repeat(32)) })
  srv = Bun.serve({
    port: 0,
    fetch(req, s) {
      if (app.maquinas.upgrade(req, s)) return undefined
      return app.app.fetch(req)
    },
    websocket: app.maquinas.websocket,
  })
  base = `http://localhost:${srv.port}`
  const r = await pede('POST', '/api/conta/cadastro', {
    nome: 'Rita Souza',
    email: 'rita@ex.com',
    senha: '12345678',
  })
  ws = r.dados.workspaces[0].id
})

afterAll(() => {
  maquina?.para()
  app.maquinas.encerra()
  app.motor.encerra()
  srv.stop(true)
  rmSync(dir, { recursive: true, force: true })
})

describe('máquinas', () => {
  test('uma máquina conectada liga com o token, roda comandos e some ao ser removida', async () => {
    const r = await pede('POST', `/api/w/${ws}/maquinas`, { nome: 'Notebook', tipo: 'conectada' })
    expect(r.status).toBe(201)
    expect(r.dados.comando).toContain(r.dados.token)
    const id = r.dados.maquina.id
    maquina = conectaMaquina({ servidor: base, token: r.dados.token, raiz: join(dir, 'm') })
    expect(await ate(() => app.maquinas.ligada(id))).toBe(true)
    expect(await ate(() => banco.maquina(id)?.estado === 'ligada')).toBe(true)
    expect(banco.maquina(id)?.sistema?.cpus).toBeGreaterThan(0)
    const e = await app.maquinas.exec(id, {
      agente: 'a1',
      comando: 'echo oi-$FULANO; pwd',
      env: { FULANO: 'rita' },
    })
    expect(e.codigo).toBe(0)
    expect(e.saida).toContain('oi-rita')
    expect(e.saida).toContain(join(dir, 'm', 'agentes', 'a1'))
  })

  test('token errado é recusado', async () => {
    const m = conectaMaquina({ servidor: base, token: 'nada', raiz: join(dir, 'x') })
    await Bun.sleep(400)
    expect(app.maquinas.ligada('nada')).toBe(false)
    m.para()
  })

  test('o agente roda comando na máquina com chave do cofre e a saída não mostra o valor', async () => {
    const lista = (await pede('GET', `/api/w/${ws}/maquinas`)).dados
    const maq = lista[0]
    const w = await pede('GET', `/api/w/${ws}`)
    const lia = w.dados.agentes[0]
    await pede('PATCH', `/api/w/${ws}/agentes/${lia.id}`, {
      maquinaId: maq.id,
      acessos: { ...lia.acessos, comandos: 'escrever', cofre: 'escrever' },
      sempreAprovado: ['rodar_comando'],
    })
    const c = await pede('POST', `/api/w/${ws}/cofre`, {
      tipo: 'chave',
      nome: 'TOKEN_X',
      valor: 'segredo-123456',
    })
    expect(c.status).toBe(201)
    expect(JSON.stringify(c.dados)).not.toContain('segredo-123456')
    const minusculo = await pede('POST', `/api/w/${ws}/cofre`, { tipo: 'chave', nome: 'token', valor: 'x' })
    expect(minusculo.status).toBe(400)
    const { FERRAMENTAS } = await import('@broto/motor')
    const rodar = FERRAMENTAS.find((f) => f.nome === 'rodar_comando')
    const agente = banco.agente(lia.id)
    if (!rodar || !agente) throw new Error('faltou algo')
    const saida = await rodar.executa(
      {
        db: banco,
        agente,
        execucao: banco.criaExecucao({ workspaceId: ws, agenteId: agente.id, pedido: 'x' }),
        pasta: join(dir, 'p'),
        avisa: () => {},
        partes: [],
        enfileira: () => {},
        maquina: { id: maq.id, central: app.maquinas },
        cofre: async (id) => {
          const v = banco.valorCofre(id)
          return v ? (await criaCifra('y'.repeat(32))).decifra(v) : null
        },
      },
      { comando: 'echo "o token é $TOKEN_X"', segredos: ['TOKEN_X'] },
    )
    expect(String(saida)).toContain('o token é ••••')
    expect(String(saida)).not.toContain('segredo-123456')
    expect(banco.itemCofrePorNome(ws, 'TOKEN_X')?.usadoEm).toBeGreaterThan(0)
  })

  test('o filtro de só ver deixa passar pedidos de tela e descarta teclado e mouse', () => {
    const f = filtroSomenteVer()
    const inicio = Buffer.concat([Buffer.from('RFB 003.008\n'), Buffer.from([1]), Buffer.from([1])])
    const pedeTela = Buffer.from([3, 0, 0, 0, 0, 0, 5, 0, 3, 32])
    const tecla = Buffer.from([4, 1, 0, 0, 0, 0, 0, 0x61])
    const mouse = Buffer.from([5, 1, 0, 10, 0, 10])
    const cerca = Buffer.from([248, 0, 0, 0, 0, 0, 0, 1, 2, 7, 7])
    const continuo = Buffer.from([150, 1, 0, 0, 0, 0, 5, 0, 3, 32])
    const saida = Buffer.concat([
      f(Buffer.concat([inicio, pedeTela.subarray(0, 4)])),
      f(Buffer.concat([pedeTela.subarray(4), tecla, mouse, cerca.subarray(0, 5)])),
      f(Buffer.concat([cerca.subarray(5), continuo, pedeTela])),
    ])
    expect(saida).toEqual(Buffer.concat([inicio, pedeTela, cerca, continuo, pedeTela]))
  })

  test.skipIf(!recursos().tela)(
    'tela: foto, teclado e quem assiste pela central',
    async () => {
      const id = (await pede('GET', `/api/w/${ws}/maquinas`)).dados[0].id
      const lia = (await pede('GET', `/api/w/${ws}`)).dados.agentes[0]
      const t = await app.maquinas.tela(id, lia.id)
      expect(Buffer.from(t.png, 'base64').subarray(1, 4).toString()).toBe('PNG')
      const foto = await fetch(`${base}/api/w/${ws}/maquinas/${id}/tela/${lia.id}/foto`, {
        headers: { cookie },
      })
      expect(foto.headers.get('content-type')).toBe('image/png')
      // quem assume a tela recebe o RFB do VNC pela central
      const v = new WebSocket(
        `${base.replace('http', 'ws')}/api/w/${ws}/maquinas/${id}/tela/${lia.id}?modo=assumir`,
        {
          headers: { cookie },
        } as never,
      )
      v.binaryType = 'arraybuffer'
      const primeiro = await new Promise<string>((ok, falha) => {
        v.onmessage = (e) => ok(Buffer.from(e.data as ArrayBuffer).toString())
        v.onerror = () => falha(new Error('ws'))
        setTimeout(() => falha(new Error('sem resposta')), 8000)
      })
      expect(primeiro).toStartWith('RFB 003.008')
      expect(await ate(() => app.maquinas.assumidaPor(id, lia.id) !== null)).toBe(true)
      v.close()
      expect(await ate(() => app.maquinas.assumidaPor(id, lia.id) === null)).toBe(true)
    },
    30_000,
  )

  test('remover a máquina desliga e solta os agentes', async () => {
    const id = (await pede('GET', `/api/w/${ws}/maquinas`)).dados[0].id
    expect((await pede('DELETE', `/api/w/${ws}/maquinas/${id}`)).status).toBe(200)
    expect(await ate(() => !app.maquinas.ligada(id))).toBe(true)
    expect(banco.agentes(ws).every((a) => a.maquinaId === null)).toBe(true)
  })
})

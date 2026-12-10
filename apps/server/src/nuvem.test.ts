import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { criaApp } from './app'
import { criaCifra } from './cifra'
import { criaNuvens, nomeDeHost } from './nuvem'

const dir = mkdtempSync(join(tmpdir(), 'broto-nuvem-'))
const banco = new Banco()
// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any
const chamadas: { metodo: string; url: string; corpo: Json; auth: string | null }[] = []
const falso: typeof fetch = (async (url: string | URL | Request, init?: RequestInit) => {
  const u = String(url)
  chamadas.push({
    metodo: init?.method ?? 'GET',
    url: u,
    corpo: init?.body ? JSON.parse(String(init.body)) : null,
    auth: new Headers(init?.headers).get('authorization'),
  })
  if (init?.method === 'POST') return Response.json({ droplet: { id: 4242 } }, { status: 202 })
  if (init?.method === 'DELETE') return new Response(null, { status: 204 })
  return Response.json({ droplet: { networks: { v4: [{ type: 'public', ip_address: '203.0.113.7' }] } } })
}) as typeof fetch

let app: ReturnType<typeof criaApp>
let cookie = ''
let ws = ''
const pede = async (metodo: string, caminho: string, corpo?: unknown) => {
  const r = await app.app.request(caminho, {
    method: metodo,
    headers: { 'content-type': 'application/json', cookie },
    ...(corpo ? { body: JSON.stringify(corpo) } : {}),
  })
  const sc = r.headers.get('set-cookie')
  if (sc) cookie = sc.split(';')[0] ?? ''
  const tipo = r.headers.get('content-type') ?? ''
  return { status: r.status, dados: (tipo.includes('json') ? await r.json() : await r.text()) as Json }
}

beforeAll(async () => {
  const cfg = config({
    DATA_DIR: dir,
    OLLAMA_URL: 'http://127.0.0.1:1',
    PUBLIC_URL: 'https://broto.exemplo.com',
  })
  app = criaApp({ config: cfg, db: banco, cifra: await criaCifra('z'.repeat(32)), nuvens: criaNuvens(falso) })
  const r = await pede('POST', '/api/conta/cadastro', {
    nome: 'Rita',
    email: 'rita@ex.com',
    senha: '12345678',
  })
  ws = r.dados.workspaces[0].id
})

afterAll(() => {
  app.maquinas.encerra()
  app.motor.encerra()
  rmSync(dir, { recursive: true, force: true })
})

describe('máquinas na nuvem', () => {
  test('o instalador sai com o endereço do servidor e o programa é um arquivo só', async () => {
    const sh = await pede('GET', '/api/maquina/instalar.sh')
    expect(sh.dados).toContain('SERVIDOR="https://broto.exemplo.com"')
    expect(sh.dados).not.toContain('__SERVIDOR__')
    const js = await pede('GET', '/api/maquina/programa.js')
    expect(js.status).toBe(200)
    expect(js.dados).toContain('broto-maquina')
    expect(js.dados).not.toContain('@broto/tipos')
  })

  test('sem a chave no cofre, pede para guardar antes', async () => {
    const r = await pede('POST', `/api/w/${ws}/maquinas`, {
      nome: 'Nuvem',
      tipo: 'nuvem',
      provedor: 'digitalocean',
    })
    expect(r.status).toBe(400)
    expect(r.dados.erro).toContain('DIGITALOCEAN_TOKEN')
    const n = await pede('GET', `/api/w/${ws}/nuvens`)
    expect(n.dados.publico).toBe(true)
    expect(n.dados.provedores.find((p: Json) => p.id === 'digitalocean').temChave).toBe(false)
  })

  test('cria a VPS com o cloud-init que liga de volta, e apagar a máquina apaga a VPS', async () => {
    await pede('POST', `/api/w/${ws}/cofre`, {
      tipo: 'chave',
      nome: 'DIGITALOCEAN_TOKEN',
      valor: 'dop_v1_teste',
      agentes: [],
    })
    const r = await pede('POST', `/api/w/${ws}/maquinas`, {
      nome: 'Máquina da Seiva',
      tipo: 'nuvem',
      provedor: 'digitalocean',
      regiao: 'nyc3',
    })
    expect(r.status).toBe(201)
    expect(r.dados.maquina.nuvem).toMatchObject({
      provedor: 'digitalocean',
      idExterno: '4242',
      regiao: 'nyc3',
    })
    expect(r.dados.token).toBeUndefined()
    const cria = chamadas.find((c) => c.metodo === 'POST')
    expect(cria?.auth).toBe('Bearer dop_v1_teste')
    expect(cria?.corpo.name).toBe(nomeDeHost('Máquina da Seiva', r.dados.maquina.id))
    expect(cria?.corpo.user_data).toContain('https://broto.exemplo.com/api/maquina/instalar.sh')
    expect(cria?.corpo.user_data).toContain('--tela --servico')
    const del = await pede('DELETE', `/api/w/${ws}/maquinas/${r.dados.maquina.id}`)
    expect(del.status).toBe(200)
    expect(chamadas.some((c) => c.metodo === 'DELETE' && c.url.endsWith('/droplets/4242'))).toBe(true)
  })

  test('o nome da VPS só tem letras, números e hífen', () => {
    expect(nomeDeHost('Máquina  da Seiva!', 'abc123XYZ')).toBe('broto-maquina-da-seiva-123xyz')
  })
})

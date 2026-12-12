import { afterAll, beforeAll, describe, expect, setSystemTime, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { criaApp } from './app'
import { criaCifra } from './cifra'

const dir = mkdtempSync(join(tmpdir(), 'broto-escopo-'))
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' })
let app: ReturnType<typeof criaApp>
let cookie = ''
let ws = ''
let dm = ''
let seiva = ''

beforeAll(async () => {
  app = criaApp({ config: cfg, db: new Banco(), cifra: await criaCifra('x'.repeat(32)) })
  const r = await pede('POST', '/api/conta/cadastro', { nome: 'Ana', email: 'ana@ex.com', senha: '12345678' })
  ws = r.dados.workspaces[0].id
  const w = await pede('GET', `/api/w/${ws}`)
  const d = w.dados.conversas.find((c: { tipo: string }) => c.tipo === 'direta')
  dm = d.id
  seiva = d.agenteId
})
afterAll(() => {
  setSystemTime()
  app.motor.encerra()
  rmSync(dir, { recursive: true, force: true })
})

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste
type Json = any
async function pede(
  metodo: string,
  caminho: string,
  corpo?: unknown,
): Promise<{ status: number; dados: Json }> {
  const r = await app.app.request(caminho, {
    method: metodo,
    headers: { 'content-type': 'application/json', cookie },
    ...(corpo ? { body: JSON.stringify(corpo) } : {}),
  })
  const sc = r.headers.get('set-cookie')
  if (sc) cookie = sc.split(';')[0] ?? ''
  return { status: r.status, dados: await r.json().catch(() => null) }
}

const web = (e: Json) => [...e.pode, ...e.naoPode].find((x: { grupo: string }) => x.grupo === 'web')
const escopo = async () => (await pede('GET', `/api/w/${ws}/conversas/${dm}/escopo`)).dados[0].escopo

describe('escopo visível da Conversa (#294)', () => {
  test('mostra o escopo efetivo, com motivo em cada não pode', async () => {
    const e = await escopo()
    expect(e.restrito).toBe(false)
    expect(web(e).acesso).toBe('ler')
    const comandos = e.naoPode.find((x: { grupo: string }) => x.grupo === 'comandos')
    expect(comandos.motivo).toBe('desligado-no-agente')
  })

  test('mostra o mesmo acesso que a execução tem: sem máquina, sem tela', async () => {
    const e = await escopo()
    const tela = e.naoPode.find((x: { grupo: string }) => x.grupo === 'computador')
    expect(tela?.acesso).toBe('nenhum')
  })

  test('reduz só nesta conversa, deixa rastro e não amplia', async () => {
    const r = await pede('POST', `/api/w/${ws}/conversas/${dm}/escopo/reduzir`, {
      agenteId: seiva,
      grupo: 'web',
      acesso: 'nenhum',
    })
    expect(r.status).toBe(200)
    expect(web(r.dados.escopo)).toMatchObject({
      acesso: 'nenhum',
      motivo: 'tirado-na-conversa',
      doAgente: 'ler',
    })
    expect(r.dados.desfazerAte).toBeGreaterThan(Date.now())
    // o agente fora desta conversa continua igual
    const a = (await pede('GET', `/api/w/${ws}`)).dados.agentes.find((x: { id: string }) => x.id === seiva)
    expect(a.acessos.web ?? 'ler').toBe('ler')
    const rastro = JSON.stringify((await pede('GET', `/api/w/${ws}/auditoria`)).dados)
    expect(rastro).toContain('conversa.escopo.reduzido')
    // ampliar por esta rota é recusado
    const amplia = await pede('POST', `/api/w/${ws}/conversas/${dm}/escopo/reduzir`, {
      agenteId: seiva,
      grupo: 'web',
      acesso: 'ler',
    })
    expect(amplia.status).toBe(400)
  })

  test('desfazer volta o anterior uma vez só', async () => {
    const d = await pede('POST', `/api/w/${ws}/conversas/${dm}/escopo/desfazer`, {
      agenteId: seiva,
      grupo: 'web',
    })
    expect(d.status).toBe(200)
    expect(web(d.dados.escopo).acesso).toBe('ler')
    const outra = await pede('POST', `/api/w/${ws}/conversas/${dm}/escopo/desfazer`, {
      agenteId: seiva,
      grupo: 'web',
    })
    expect(outra.status).toBe(409)
  })

  test('depois de 10 s não desfaz mais', async () => {
    await pede('POST', `/api/w/${ws}/conversas/${dm}/escopo/reduzir`, {
      agenteId: seiva,
      grupo: 'web',
      acesso: 'nenhum',
    })
    setSystemTime(new Date(Date.now() + 11_000))
    const d = await pede('POST', `/api/w/${ws}/conversas/${dm}/escopo/desfazer`, {
      agenteId: seiva,
      grupo: 'web',
    })
    setSystemTime()
    expect(d.status).toBe(409)
    expect(web(await escopo()).acesso).toBe('nenhum')
  })

  test('agente de fora e grupo desconhecido são recusados', async () => {
    const fora = await pede('POST', `/api/w/${ws}/conversas/${dm}/escopo/reduzir`, {
      agenteId: 'x-fora',
      grupo: 'web',
      acesso: 'nenhum',
    })
    expect(fora.status).toBe(404)
    const grupo = await pede('POST', `/api/w/${ws}/conversas/${dm}/escopo/reduzir`, {
      agenteId: seiva,
      grupo: 'nada',
      acesso: 'nenhum',
    })
    expect(grupo.status).toBe(400)
    expect((await pede('GET', `/api/w/${ws}/conversas/${dm}/escopo?agente=x-fora`)).status).toBe(404)
  })
})

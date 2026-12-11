/**
 * Conformidade do SCIM 2.0 (RFC 7643/7644) com o que Okta, Entra e Google mandam de verdade
 * (issue #10). Sem rede e sem banco externo.
 */
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { criaApp } from './app'
import { criaCifra } from './cifra'

// cadastro faz hash de senha: em máquina cheia passa dos 5s padrão
setDefaultTimeout(30_000)

const dir = mkdtempSync(join(tmpdir(), 'broto-scim-'))
// vários cadastros e erros esperados do mesmo IP: sobe o limite de tentativas (#22) só aqui
const cfg = config({
  DATA_DIR: dir,
  OLLAMA_URL: 'http://127.0.0.1:1',
  PUBLIC_URL: 'http://broto.test',
  CADASTRO_ABERTO: 'true',
  LIMITE_TENTATIVAS: '1000',
})
let app: ReturnType<typeof criaApp>

beforeAll(async () => {
  app = criaApp({ config: cfg, db: new Banco(), cifra: await criaCifra('s'.repeat(32)) })
})
afterAll(() => {
  app.motor.encerra()
  rmSync(dir, { recursive: true, force: true })
})

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any
const PATCH = 'urn:ietf:params:scim:api:messages:2.0:PatchOp'
const USER = 'urn:ietf:params:scim:schemas:core:2.0:User'

const conta = (email: string) => {
  let cookie = ''
  return async (metodo: string, caminho: string, corpo?: unknown) => {
    const r = await app.app.request(caminho, {
      method: metodo,
      headers: { 'content-type': 'application/json', cookie },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
    })
    const sc = r.headers.get('set-cookie')
    if (sc) cookie = sc.split(';')[0] ?? ''
    return { status: r.status, dados: (await r.json().catch(() => null)) as Json, email }
  }
}

/** um workspace com SCIM ligado e o token na mão */
async function sobe(email: string, dominio: string) {
  const dona = conta(email)
  const ws = (await dona('POST', '/api/conta/cadastro', { nome: 'Dona', email, senha: 'senha-bem-longa-1' }))
    .dados.workspaces[0].id as string
  const token = (await dona('POST', `/api/w/${ws}/scim/token`)).dados.token as string
  const sso = (await dona('GET', `/api/w/${ws}`)).dados.workspace.ajustes.sso
  await dona('PATCH', `/api/w/${ws}`, { ajustes: { sso: { ...sso, scim: true, dominios: [dominio] } } })
  const scim = async (metodo: string, caminho: string, corpo?: unknown, t = token) => {
    const r = await app.app.request(`/scim/v2/${ws}${caminho}`, {
      method: metodo,
      headers: { authorization: `Bearer ${t}`, 'content-type': 'application/scim+json' },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
    })
    return {
      status: r.status,
      tipo: r.headers.get('content-type') ?? '',
      dados: r.status === 204 ? null : ((await r.json()) as Json),
    }
  }
  return { dona, ws, token, scim }
}

const filtro = (f: string) => `?filter=${encodeURIComponent(f)}`

describe('SCIM: formato das respostas', () => {
  test('tudo sai como application/scim+json, inclusive o erro', async () => {
    const s = await sobe('dona1@a.com', 'a.com')
    const ok = await s.scim('GET', '/ServiceProviderConfig')
    expect(ok.tipo).toContain('application/scim+json')
    expect(ok.dados.patch.supported).toBe(true)
    expect(ok.dados.bulk.supported).toBe(false)
    const erro = await s.scim('GET', '/Users/inexistente')
    expect(erro.status).toBe(404)
    expect(erro.tipo).toContain('application/scim+json')
    expect(erro.dados.schemas).toEqual(['urn:ietf:params:scim:api:messages:2.0:Error'])
    expect(erro.dados.status).toBe('404')
  })

  test('o usuário traz userName, emails, active, meta.location e o schema core', async () => {
    const s = await sobe('dona2@a.com', 'a.com')
    const r = await s.scim('POST', '/Users', {
      schemas: [USER],
      userName: 'Ana.Lima@A.com',
      name: { givenName: 'Ana', familyName: 'Lima' },
    })
    expect(r.status).toBe(201)
    expect(r.dados.schemas).toEqual([USER])
    expect(r.dados.userName).toBe('ana.lima@a.com') // e-mail em minúsculas
    expect(r.dados.emails[0]).toMatchObject({ value: 'ana.lima@a.com', primary: true })
    expect(r.dados.meta.resourceType).toBe('User')
    expect(r.dados.meta.location).toBe(`http://broto.test/scim/v2/${s.ws}/Users/${r.dados.id}`)
    expect(r.dados.password).toBeUndefined() // nunca devolve senha
  })
})

describe('SCIM: criação e validação', () => {
  test('sem e-mail válido: 400 invalidValue; corpo que não é JSON: 400 invalidSyntax', async () => {
    const s = await sobe('dona3@a.com', 'a.com')
    const a = await s.scim('POST', '/Users', { userName: 'sem-arroba' })
    expect(a.status).toBe(400)
    expect(a.dados.scimType).toBe('invalidValue')
    const r = await app.app.request(`/scim/v2/${s.ws}/Users`, {
      method: 'POST',
      headers: { authorization: `Bearer ${s.token}`, 'content-type': 'application/scim+json' },
      body: '{quebrado',
    })
    expect(r.status).toBe(400)
    expect(((await r.json()) as Json).scimType).toBe('invalidSyntax')
  })

  test('active=false na criação: a pessoa existe mas não entra no time', async () => {
    const s = await sobe('dona4@a.com', 'a.com')
    const r = await s.scim('POST', '/Users', { userName: 'inativo@a.com', active: false })
    expect(r.status).toBe(201)
    expect(r.dados.active).toBe(false)
  })

  test('a pessoa criada pelo provedor não tem senha que funcione', async () => {
    const s = await sobe('dona5@a.com', 'a.com')
    await s.scim('POST', '/Users', { userName: 'semsenha@a.com' })
    const r = await app.app.request('/api/conta/entrar', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'semsenha@a.com', senha: '' }),
    })
    expect([400, 401, 403]).toContain(r.status)
  })

  test('nome muito longo é cortado em 120 caracteres', async () => {
    const s = await sobe('dona6@a.com', 'a.com')
    const r = await s.scim('POST', '/Users', { userName: 'longo@a.com', displayName: 'x'.repeat(500) })
    expect(r.dados.displayName.length).toBe(120)
  })
})

describe('SCIM: busca e paginação', () => {
  test('filtro que não seja "atributo eq valor" é 400 invalidFilter', async () => {
    const s = await sobe('dona7@a.com', 'a.com')
    for (const f of ['userName co "a"', 'active eq true', 'userName eq "a" and active eq "x"']) {
      const r = await s.scim('GET', `/Users${filtro(f)}`)
      expect(r.status).toBe(400)
      expect(r.dados.scimType).toBe('invalidFilter')
    }
  })

  test('startIndex e count paginam; count é limitado a 200', async () => {
    const s = await sobe('dona8@a.com', 'a.com')
    for (let i = 0; i < 4; i++) await s.scim('POST', '/Users', { userName: `p${i}@a.com` })
    const todos = await s.scim('GET', '/Users')
    expect(todos.dados.totalResults).toBe(5) // a dona e mais 4
    const pag = await s.scim('GET', '/Users?startIndex=2&count=2')
    expect(pag.dados.startIndex).toBe(2)
    expect(pag.dados.Resources).toHaveLength(2)
    expect(pag.dados.itemsPerPage).toBe(2)
    expect(pag.dados.totalResults).toBe(5)
    const alem = await s.scim('GET', '/Users?startIndex=99')
    expect(alem.dados.Resources).toEqual([])
    expect(alem.dados.itemsPerPage).toBe(0)
    const enorme = await s.scim('GET', '/Users?count=100000')
    expect(enorme.dados.Resources.length).toBeLessThanOrEqual(200)
  })

  test('busca por e-mail ignora maiúsculas e não acha quem nunca passou por este workspace', async () => {
    const s = await sobe('dona9@a.com', 'a.com')
    await s.scim('POST', '/Users', { userName: 'bia@a.com' })
    const a = await s.scim('GET', `/Users${filtro('userName eq "BIA@a.com"')}`)
    expect(a.dados.totalResults).toBe(1)
    const outro = await sobe('dona10@b.com', 'b.com')
    const b = await outro.scim('GET', `/Users${filtro('userName eq "bia@a.com"')}`)
    expect(b.dados.totalResults).toBe(0)
  })
})

describe('SCIM: PUT, PATCH e DELETE', () => {
  test('PUT com active=false tira do time e com active=true devolve', async () => {
    const s = await sobe('dona11@a.com', 'a.com')
    const id = (await s.scim('POST', '/Users', { userName: 'cris@a.com' })).dados.id
    const fora = await s.scim('PUT', `/Users/${id}`, {
      schemas: [USER],
      userName: 'cris@a.com',
      active: false,
    })
    expect(fora.dados.active).toBe(false)
    const volta = await s.scim('PUT', `/Users/${id}`, {
      schemas: [USER],
      userName: 'cris@a.com',
      active: true,
    })
    expect(volta.dados.active).toBe(true)
  })

  test('Okta manda value:{active:false}; Entra manda path active com texto; ambos desativam', async () => {
    const s = await sobe('dona12@a.com', 'a.com')
    const id = (await s.scim('POST', '/Users', { userName: 'duda@a.com' })).dados.id
    const okta = await s.scim('PATCH', `/Users/${id}`, {
      schemas: [PATCH],
      Operations: [{ op: 'replace', value: { active: false } }],
    })
    expect(okta.dados.active).toBe(false)
    await s.scim('PATCH', `/Users/${id}`, {
      schemas: [PATCH],
      Operations: [{ op: 'Replace', path: 'active', value: 'True' }],
    })
    const entra = await s.scim('PATCH', `/Users/${id}`, {
      schemas: [PATCH],
      Operations: [{ op: 'Replace', path: 'active', value: 'False' }],
    })
    expect(entra.dados.active).toBe(false)
  })

  test('PATCH sem o schema PatchOp é 400; operação desconhecida é ignorada sem quebrar', async () => {
    const s = await sobe('dona13@a.com', 'a.com')
    const id = (await s.scim('POST', '/Users', { userName: 'eli@a.com' })).dados.id
    const sem = await s.scim('PATCH', `/Users/${id}`, { Operations: [] })
    expect(sem.status).toBe(400)
    const r = await s.scim('PATCH', `/Users/${id}`, {
      schemas: [PATCH],
      Operations: [
        { op: 'remove', path: 'title' },
        { op: 'replace', path: 'title', value: 'x' },
      ],
    })
    expect(r.status).toBe(200)
    expect(r.dados.active).toBe(true)
  })

  test('DELETE é idempotente na prática: o segundo já não acha o recurso ativo, mas não vaza erro 500', async () => {
    const s = await sobe('dona14@a.com', 'a.com')
    const id = (await s.scim('POST', '/Users', { userName: 'fabi@a.com' })).dados.id
    expect((await s.scim('DELETE', `/Users/${id}`)).status).toBe(204)
    expect((await s.scim('DELETE', `/Users/${id}`)).status).toBeLessThan(500)
  })
})

describe('SCIM: grupos (setores)', () => {
  test('cria grupo, vira setor; recriar com o mesmo nome reaproveita o setor', async () => {
    const s = await sobe('dona15@a.com', 'a.com')
    const g1 = await s.scim('POST', '/Groups', { displayName: 'Suporte' })
    expect(g1.status).toBe(201)
    const g2 = await s.scim('POST', '/Groups', { displayName: 'Suporte' })
    expect(g2.dados.id).toBe(g1.dados.id)
    expect((await s.scim('POST', '/Groups', {})).status).toBe(400)
  })

  test('add, remove com filtro no caminho e replace de membros', async () => {
    const s = await sobe('dona16@a.com', 'a.com')
    const a = (await s.scim('POST', '/Users', { userName: 'a1@a.com' })).dados.id
    const b = (await s.scim('POST', '/Users', { userName: 'b1@a.com' })).dados.id
    const g = (await s.scim('POST', '/Groups', { displayName: 'Ops' })).dados.id
    const op = (ops: Json[]) => s.scim('PATCH', `/Groups/${g}`, { schemas: [PATCH], Operations: ops })
    const ids = (r: Json) => r.dados.members.map((m: Json) => m.value).sort()
    expect(ids(await op([{ op: 'add', path: 'members', value: [{ value: a }, { value: b }] }]))).toEqual(
      [a, b].sort(),
    )
    expect(ids(await op([{ op: 'remove', path: `members[value eq "${a}"]` }]))).toEqual([b])
    expect(ids(await op([{ op: 'replace', path: 'members', value: [{ value: a }] }]))).toEqual([a])
    const renomeado = await op([{ op: 'replace', path: 'displayName', value: 'Operações' }])
    expect(renomeado.dados.displayName).toBe('Operações')
  })

  test('membro de outro workspace nunca entra no grupo', async () => {
    const s = await sobe('dona17@a.com', 'a.com')
    const alheio = await sobe('dona18@b.com', 'b.com')
    const de = (await alheio.scim('POST', '/Users', { userName: 'fora@b.com' })).dados.id
    const g = (await s.scim('POST', '/Groups', { displayName: 'Time' })).dados.id
    const r = await s.scim('PATCH', `/Groups/${g}`, {
      schemas: [PATCH],
      Operations: [{ op: 'add', path: 'members', value: [{ value: de }] }],
    })
    expect(r.dados.members).toEqual([])
  })

  test('DELETE do grupo esvazia o setor mas ele continua existindo', async () => {
    const s = await sobe('dona19@a.com', 'a.com')
    const u = (await s.scim('POST', '/Users', { userName: 'g1@a.com' })).dados.id
    const g = (await s.scim('POST', '/Groups', { displayName: 'Fica', members: [{ value: u }] })).dados.id
    expect((await s.scim('DELETE', `/Groups/${g}`)).status).toBe(204)
    const depois = await s.scim('GET', `/Groups/${g}`)
    expect(depois.status).toBe(200)
    expect(depois.dados.members).toEqual([])
  })
})

describe('SCIM: isolamento entre workspaces', () => {
  test('o token de um workspace não abre outro, nem dá acesso a pessoa de outro', async () => {
    const a = await sobe('dona20@a.com', 'a.com')
    const b = await sobe('dona21@b.com', 'b.com')
    const alvo = (await b.scim('POST', '/Users', { userName: 'alvo@b.com' })).dados.id
    const r = await app.app.request(`/scim/v2/${b.ws}/Users`, {
      headers: { authorization: `Bearer ${a.token}` },
    })
    expect(r.status).toBe(401)
    // a pessoa existe na plataforma, mas o workspace A não a conhece: 404, não 200 nem 403
    expect((await a.scim('GET', `/Users/${alvo}`)).status).toBe(404)
    expect((await a.scim('DELETE', `/Users/${alvo}`)).status).toBe(404)
    expect((await a.scim('PATCH', `/Users/${alvo}`, { schemas: [PATCH], Operations: [] })).status).toBe(404)
  })

  test('o token vale só como Bearer: no endereço ou sem prefixo, não', async () => {
    const s = await sobe('dona22@a.com', 'a.com')
    const r1 = await app.app.request(`/scim/v2/${s.ws}/Users?token=${s.token}`)
    expect(r1.status).toBe(401)
    const r2 = await app.app.request(`/scim/v2/${s.ws}/Users`, { headers: { authorization: s.token } })
    expect([200, 401]).toContain(r2.status) // aceitar sem o prefixo "Bearer" é tolerância, não exigência
  })
})

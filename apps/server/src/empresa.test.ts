import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { inflateRawSync } from 'node:zlib'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { SignedXml } from 'xml-crypto'
import { criaApp } from './app'
import { criaCifra } from './cifra'

const dir = mkdtempSync(join(tmpdir(), 'broto-empresa-'))
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', PUBLIC_URL: 'http://broto.test' })
let app: ReturnType<typeof criaApp>
const banco = new Banco()

const dns = new Map<string, string[][]>()

beforeAll(async () => {
  app = criaApp({
    config: cfg,
    db: banco,
    cifra: await criaCifra('z'.repeat(32)),
    txt: async (nome) => dns.get(nome) ?? [],
  })
})
afterAll(() => {
  app.motor.encerra()
  rmSync(dir, { recursive: true, force: true })
})

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any

const navegador = () => {
  let cookie = ''
  return async (
    metodo: string,
    caminho: string,
    corpo?: unknown,
  ): Promise<{ status: number; dados: Json }> => {
    const r = await app.app.request(caminho, {
      method: metodo,
      headers: { 'content-type': 'application/json', cookie },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
    })
    const sc = r.headers.get('set-cookie')
    if (sc) cookie = sc.split(';')[0] ?? ''
    const tipo = r.headers.get('content-type') ?? ''
    return { status: r.status, dados: tipo.includes('json') ? await r.json() : await r.text() }
  }
}

const dona = navegador()
const caio = navegador()
let ws = ''
let caioId = ''
let vendas = ''

describe('escopo de visão', () => {
  test('membro restrito não vê agentes, tarefas, notas nem auditoria de outro setor', async () => {
    ws = (
      await dona('POST', '/api/conta/cadastro', { nome: 'Rita', email: 'rita@acme.com', senha: '12345678' })
    ).dados.workspaces[0].id
    const cv = await dona('POST', `/api/w/${ws}/convites`, { email: 'caio@acme.com' })
    caioId = (
      await caio('POST', '/api/conta/cadastro', {
        nome: 'Caio',
        email: 'caio@acme.com',
        senha: '12345678',
        convite: cv.dados.link.split('/convite/')[1],
      })
    ).dados.pessoa.id
    vendas = (await dona('POST', `/api/w/${ws}/setores`, { nome: 'Vendas' })).dados.id
    const financas = (await dona('POST', `/api/w/${ws}/setores`, { nome: 'Finanças' })).dados.id
    const max = (await dona('POST', `/api/w/${ws}/agentes`, { nome: 'Max', setorId: vendas })).dados.agente
    const rui = (await dona('POST', `/api/w/${ws}/agentes`, { nome: 'Rui', setorId: financas })).dados.agente
    // o principal (Seiva) fica de fora dos setores; quem é restrito vê ele sempre
    await dona('PATCH', `/api/w/${ws}/agentes/${max.id}`, { setorId: vendas })
    await dona('PATCH', `/api/w/${ws}/agentes/${rui.id}`, { setorId: financas })
    await dona('PATCH', `/api/w/${ws}/membros/${caioId}`, { setores: [vendas], escopo: 'setores' })
    await dona('POST', `/api/w/${ws}/tarefas`, { titulo: 'Proposta', agenteId: max.id })
    await dona('POST', `/api/w/${ws}/tarefas`, { titulo: 'Fechamento', agenteId: rui.id })
    await dona('POST', `/api/w/${ws}/wiki`, { titulo: 'Margem mínima', conteudo: 'x', setorId: financas })
    banco.registra({
      workspaceId: ws,
      tipo: 'agente.chamou',
      atorTipo: 'agente',
      atorId: rui.id,
      resumo: 'Rui fechou o mês',
      dados: {},
    })

    const agentes = (await caio('GET', `/api/w/${ws}/agentes`)).dados.map((a: Json) => a.nome)
    expect(agentes).toContain('Max')
    expect(agentes).not.toContain('Rui')
    const tarefas = (await caio('GET', `/api/w/${ws}/tarefas`)).dados.map((t: Json) => t.titulo)
    expect(tarefas).toEqual(['Proposta'])
    const wiki = (await caio('GET', `/api/w/${ws}/wiki`)).dados
    expect(wiki.some((n: Json) => n.titulo === 'Margem mínima')).toBe(false)
    // quem vê tudo continua vendo tudo
    expect((await dona('GET', `/api/w/${ws}/tarefas`)).dados).toHaveLength(2)
  })

  test('lista de aprovações respeita o escopo: restrito só vê as de agente visível', async () => {
    const lista = (await dona('GET', `/api/w/${ws}/agentes`)).dados as Json[]
    const pede = (nome: string) => {
      const a = lista.find((x) => x.nome === nome)
      const e = banco.criaExecucao({ workspaceId: ws, agenteId: a.id, pedido: 'x' })
      banco.criaAprovacao({
        workspaceId: ws,
        execucaoId: e.id,
        agenteId: a.id,
        conversaId: null,
        ferramenta: 'rodar_comando',
        argumentos: { comando: 'ls' },
        chamadaId: `c-${nome}`,
        titulo: `Pedido de ${nome}`,
        resumo: '',
        risco: 'medio',
        motivo: 'teste',
        liberavel: true,
      })
    }
    pede('Max')
    pede('Rui')
    const doCaio = (await caio('GET', `/api/w/${ws}/aprovacoes?estado=pendente`)).dados.map(
      (a: Json) => a.titulo,
    )
    expect(doCaio).toEqual(['Pedido de Max'])
    const todas = (await dona('GET', `/api/w/${ws}/aprovacoes?estado=pendente`)).dados.map(
      (a: Json) => a.titulo,
    )
    expect(todas.sort()).toEqual(['Pedido de Max', 'Pedido de Rui'])
  })

  test('auditoria no escopo: o que a pessoa fez e o que envolve agente que ela vê', async () => {
    // dá ao Caio a permissão de ver auditoria por um cargo do time
    const cargo = await dona('POST', `/api/w/${ws}/cargos`, {
      nome: 'Auditor',
      permissoes: ['auditoria.ver'],
    })
    expect(cargo.status).toBe(201)
    await dona('PATCH', `/api/w/${ws}/membros/${caioId}`, { cargos: [cargo.dados.id] })
    const a = await caio('GET', `/api/w/${ws}/auditoria`)
    expect(a.status).toBe(200)
    const resumos = a.dados.map((e: Json) => e.resumo)
    expect(resumos).not.toContain('Rui fechou o mês')
    expect((await dona('GET', `/api/w/${ws}/auditoria`)).dados.map((e: Json) => e.resumo)).toContain(
      'Rui fechou o mês',
    )
  })
})

describe('SCIM 2.0', () => {
  let token = ''
  const scim = async (metodo: string, caminho: string, corpo?: unknown, t = token) => {
    const r = await app.app.request(`/scim/v2/${ws}${caminho}`, {
      method: metodo,
      headers: { authorization: `Bearer ${t}`, 'content-type': 'application/scim+json' },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
    })
    return { status: r.status, dados: r.status === 204 ? null : ((await r.json()) as Json) }
  }

  test('sem token ou com SCIM desligado, nada passa', async () => {
    token = (await dona('POST', `/api/w/${ws}/scim/token`)).dados.token
    expect(token).toStartWith('scim_')
    expect((await scim('GET', '/Users')).status).toBe(401) // o SCIM ainda está desligado
    const sso = (await dona('GET', `/api/w/${ws}`)).dados.workspace.ajustes.sso
    await dona('PATCH', `/api/w/${ws}`, { ajustes: { sso: { ...sso, scim: true, dominios: ['acme.com'] } } })
    expect((await scim('GET', '/Users', undefined, 'scim_errado')).status).toBe(401)
    expect((await scim('GET', '/Users')).status).toBe(200)
  })

  test('cria, acha por e-mail, põe no grupo e desativa (sai do time na hora)', async () => {
    const novo = await scim('POST', '/Users', {
      schemas: ['urn:ietf:params:scim:schemas:core:2.0:User'],
      userName: 'ze@acme.com',
      name: { givenName: 'Zé', familyName: 'Souza' },
      emails: [{ value: 'ze@acme.com', primary: true }],
      active: true,
    })
    expect(novo.status).toBe(201)
    expect(novo.dados.active).toBe(true)
    const id = novo.dados.id
    expect((await scim('POST', '/Users', { userName: 'ze@acme.com' })).status).toBe(409)
    const achado = await scim('GET', `/Users?filter=${encodeURIComponent('userName eq "ze@acme.com"')}`)
    expect(achado.dados.totalResults).toBe(1)

    const grupos = await scim('GET', `/Groups?filter=${encodeURIComponent('displayName eq "Vendas"')}`)
    expect(grupos.dados.Resources[0].id).toBe(vendas)
    await scim('PATCH', `/Groups/${vendas}`, {
      schemas: ['urn:ietf:params:scim:api:messages:2.0:PatchOp'],
      Operations: [{ op: 'add', path: 'members', value: [{ value: id }] }],
    })
    const membros = (await dona('GET', `/api/w/${ws}`)).dados.membros
    expect(membros.find((m: Json) => m.id === id)?.setores).toEqual([vendas])

    // Entra ID manda assim: path active, valor como texto
    const fora = await scim('PATCH', `/Users/${id}`, {
      schemas: ['urn:ietf:params:scim:api:messages:2.0:PatchOp'],
      Operations: [{ op: 'Replace', path: 'active', value: 'False' }],
    })
    expect(fora.dados.active).toBe(false)
    expect((await dona('GET', `/api/w/${ws}`)).dados.membros.some((m: Json) => m.id === id)).toBe(false)
    // quem saiu ainda é achado por e-mail, para o provedor reativar sem duplicar
    const volta = await scim('PATCH', `/Users/${id}`, {
      schemas: ['urn:ietf:params:scim:api:messages:2.0:PatchOp'],
      Operations: [{ op: 'replace', value: { active: true } }],
    })
    expect(volta.dados.active).toBe(true)
    expect((await scim('DELETE', `/Users/${id}`)).status).toBe(204)
    const aud = (await dona('GET', `/api/w/${ws}/auditoria`)).dados.map((e: Json) => e.resumo)
    expect(aud.some((r: string) => r.includes('desativado pelo provedor'))).toBe(true)
  })

  test('dono não é desativado por SCIM', async () => {
    const rita = (await scim('GET', `/Users?filter=${encodeURIComponent('userName eq "rita@acme.com"')}`))
      .dados.Resources[0]
    const r = await scim('DELETE', `/Users/${rita.id}`)
    expect(r.status).toBe(409)
  })

  test('revogar o token corta o acesso', async () => {
    await dona('DELETE', `/api/w/${ws}/scim/token`)
    expect((await scim('GET', '/Users')).status).toBe(401)
  })
})

describe('SSO por SAML 2.0', () => {
  const chaves = mkdtempSync(join(tmpdir(), 'broto-saml-'))
  execFileSync('openssl', [
    'req',
    '-x509',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-keyout',
    join(chaves, 'k.pem'),
    '-out',
    join(chaves, 'c.pem'),
    '-days',
    '2',
    '-subj',
    '/CN=idp.acme.test',
  ])
  const chave = readFileSync(join(chaves, 'k.pem'), 'utf8')
  const cert = readFileSync(join(chaves, 'c.pem'), 'utf8')
  rmSync(chaves, { recursive: true, force: true })

  const resposta = (pedidoId: string, email: string, assina = true) => {
    const agora = new Date()
    const depois = new Date(agora.getTime() + 5 * 60_000).toISOString()
    const sp = `http://broto.test/api/sso/${ws}/saml/metadata`
    const acs = `http://broto.test/api/sso/${ws}/saml/acs`
    const xml = `<samlp:Response xmlns:samlp="urn:oasis:names:tc:SAML:2.0:protocol" xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion" ID="_r1" Version="2.0" IssueInstant="${agora.toISOString()}" Destination="${acs}" InResponseTo="${pedidoId}"><saml:Issuer>https://idp.acme.test</saml:Issuer><samlp:Status><samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:Success"/></samlp:Status><saml:Assertion ID="_a1" Version="2.0" IssueInstant="${agora.toISOString()}"><saml:Issuer>https://idp.acme.test</saml:Issuer><saml:Subject><saml:NameID Format="urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress">${email}</saml:NameID><saml:SubjectConfirmation Method="urn:oasis:names:tc:SAML:2.0:cm:bearer"><saml:SubjectConfirmationData InResponseTo="${pedidoId}" NotOnOrAfter="${depois}" Recipient="${acs}"/></saml:SubjectConfirmation></saml:Subject><saml:Conditions NotBefore="${new Date(agora.getTime() - 60_000).toISOString()}" NotOnOrAfter="${depois}"><saml:AudienceRestriction><saml:Audience>${sp}</saml:Audience></saml:AudienceRestriction></saml:Conditions><saml:AuthnStatement AuthnInstant="${agora.toISOString()}"><saml:AuthnContext><saml:AuthnContextClassRef>urn:oasis:names:tc:SAML:2.0:ac:classes:Password</saml:AuthnContextClassRef></saml:AuthnContext></saml:AuthnStatement><saml:AttributeStatement><saml:Attribute Name="displayName"><saml:AttributeValue>Bia Lima</saml:AttributeValue></saml:Attribute><saml:Attribute Name="groups"><saml:AttributeValue>vendas</saml:AttributeValue></saml:Attribute></saml:AttributeStatement></saml:Assertion></samlp:Response>`
    if (!assina) return Buffer.from(xml).toString('base64')
    const sig = new SignedXml({
      privateKey: chave,
      publicCert: cert,
      signatureAlgorithm: 'http://www.w3.org/2001/04/xmldsig-more#rsa-sha256',
      canonicalizationAlgorithm: 'http://www.w3.org/2001/10/xml-exc-c14n#',
    })
    sig.addReference({
      xpath: "//*[local-name(.)='Assertion']",
      digestAlgorithm: 'http://www.w3.org/2001/04/xmlenc#sha256',
      transforms: [
        'http://www.w3.org/2000/09/xmldsig#enveloped-signature',
        'http://www.w3.org/2001/10/xml-exc-c14n#',
      ],
    })
    sig.computeSignature(xml, {
      location: { reference: "//*[local-name(.)='Assertion']/*[local-name(.)='Issuer']", action: 'after' },
    })
    return Buffer.from(sig.getSignedXml()).toString('base64')
  }

  const comeca = async () => {
    // o começo é um só; com protocolo SAML ele manda para o início SAML
    const r0 = await app.app.request(`/api/sso/${ws}/inicio`)
    const samlInicio = new URL(r0.headers.get('location') ?? '')
    expect(samlInicio.pathname).toBe(`/api/sso/${ws}/saml/inicio`)
    const r = await app.app.request(samlInicio.pathname)
    const ida = new URL(r.headers.get('location') ?? '')
    const pedido = inflateRawSync(Buffer.from(ida.searchParams.get('SAMLRequest') ?? '', 'base64')).toString()
    return { ida, id: pedido.match(/ID="([^"]+)"/)?.[1] ?? '' }
  }
  const posta = (corpo: string) =>
    app.app.request(`/api/sso/${ws}/saml/acs`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ SAMLResponse: corpo, RelayState: ws }).toString(),
    })

  test('metadado do broto para configurar no provedor', async () => {
    const r = await app.app.request(`/api/sso/${ws}/saml/metadata`)
    const xml = await r.text()
    expect(xml).toContain(`entityID="http://broto.test/api/sso/${ws}/saml/metadata"`)
    expect(xml).toContain(`/api/sso/${ws}/saml/acs`)
  })

  test('resposta assinada entra, vira membro e cai no setor do grupo', async () => {
    const sso = (await dona('GET', `/api/w/${ws}`)).dados.workspace.ajustes.sso
    const aj = await dona('PATCH', `/api/w/${ws}`, {
      ajustes: {
        sso: {
          ...sso,
          ativo: true,
          protocolo: 'saml',
          dominios: ['acme.com'],
          provisionar: true,
          grupos: [{ grupo: 'vendas', cargoTimeId: null, setorId: vendas }],
          saml: { entrada: 'https://idp.acme.test/sso', emissor: 'https://idp.acme.test', certificado: cert },
        },
      },
    })
    expect(aj.status).toBe(200)
    // prova acme.com por DNS (#688)
    const dom = ((await dona('GET', `/api/w/${ws}/sso/dominios`)).dados as Json[])[0]
    dns.set(dom.registro, [[dom.valor]])
    expect(
      (await dona('POST', `/api/w/${ws}/sso/dominios/provar`, { dominio: 'acme.com' })).dados.provado,
    ).toBe(true)
    const { ida, id } = await comeca()
    expect(ida.origin).toBe('https://idp.acme.test')
    expect(id).not.toBe('')
    const v = await posta(resposta(id, 'bia@acme.com'))
    expect(v.headers.get('location')).toBe(`http://broto.test/w/${ws}`)
    const membros = (await dona('GET', `/api/w/${ws}`)).dados.membros
    const bia = membros.find((m: Json) => m.email === 'bia@acme.com')
    expect(bia?.nome).toBe('Bia Lima')
    expect(bia?.setores).toEqual([vendas])
  })

  test('conta que já existia (com senha) não é tomada pelo SAML sem a pessoa ligar (#688)', async () => {
    const a = await comeca()
    const r = await posta(resposta(a.id, 'caio@acme.com'))
    expect(decodeURIComponent(r.headers.get('location') ?? '')).toContain('Entre com sua senha e ligue o SSO')
    expect(r.headers.get('set-cookie') ?? '').not.toContain('broto_sessao=')
    // a Bia, criada por este SSO, entra de novo
    const b = await comeca()
    const bia = await posta(resposta(b.id, 'bia@acme.com'))
    expect(bia.headers.get('location')).toBe(`http://broto.test/w/${ws}`)
  })

  test('o Caio, logado, liga o SAML na conta e depois entra por ele (#688)', async () => {
    const cookieDoCaio = await (async () => {
      const r = await app.app.request('/api/conta/entrar', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'caio@acme.com', senha: '12345678' }),
      })
      return r.headers.get('set-cookie')
    })()
    // acme.com exige SSO? aqui não: então a senha ainda vale e abre a sessão
    const cookie = (cookieDoCaio ?? '').match(/broto_sessao=[^;]+/)?.[0] ?? ''
    expect(cookie).not.toBe('')
    const r = await app.app.request(`/api/sso/${ws}/ligar`, {
      method: 'POST',
      headers: { cookie, 'sec-fetch-site': 'same-origin' },
    })
    expect(r.status).toBe(200)
    const ida = new URL(((await r.json()) as { url: string }).url)
    const relay = ida.searchParams.get('RelayState') ?? ''
    expect(relay).toStartWith('ligar:')
    const pedido = inflateRawSync(Buffer.from(ida.searchParams.get('SAMLRequest') ?? '', 'base64')).toString()
    const id = pedido.match(/ID="([^"]+)"/)?.[1] ?? ''
    const ligou = await app.app.request(`/api/sso/${ws}/saml/acs`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        SAMLResponse: resposta(id, 'caio@acme.com'),
        RelayState: relay,
      }).toString(),
    })
    expect(ligou.headers.get('location')).toBe(`http://broto.test/w/${ws}?sso=ligado`)
    const a = await comeca()
    const v = await posta(resposta(a.id, 'caio@acme.com'))
    expect(v.headers.get('location')).toBe(`http://broto.test/w/${ws}`)
    expect(v.headers.get('set-cookie') ?? '').toContain('broto_sessao=')
  })

  test('sem assinatura, de outro domínio ou repetida, não entra', async () => {
    const a = await comeca()
    const semAssinatura = await posta(resposta(a.id, 'leo@acme.com', false))
    expect(semAssinatura.headers.get('location')).toContain('/entrar?erro=')
    const b = await comeca()
    const fora = await posta(resposta(b.id, 'leo@outra.com'))
    expect(decodeURIComponent(fora.headers.get('location') ?? '')).toContain('não é de um domínio')
    // um pedido que o broto não fez (ou que já foi usado) não serve
    const repetida = await posta(resposta('_pedido_inventado', 'leo@acme.com'))
    expect(repetida.headers.get('location')).toContain('/entrar?erro=')
  })
})

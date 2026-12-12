import { createHash, timingSafeEqual } from 'node:crypto'
import type { Banco } from '@broto/db'
import type { Id, Pessoa, Workspace } from '@broto/tipos'
import { SAML, ValidateInResponseTo } from '@node-saml/node-saml'
import type { Context, Env, Hono } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { abreSessao, hashSenha, pessoaDoPedido } from './auth'
import type { Cifra } from './cifra'
import { aleatorio, descobre, dominioDe, Pendentes, pkce, verificaIdToken } from './sso'

/** O cookie que prende o login OIDC ao navegador que começou (contra login CSRF, #688). */
const COOKIE_SSO = 'broto_sso'

/** Quem já tem conta e não está ligado ao SSO deste workspace (#688). */
export const LIGUE_O_SSO =
  'Essa conta já existe no broto. Entre com sua senha e ligue o SSO em Ajustes da conta.'

/** A identidade do provedor como o broto a guarda: config do SSO + quem (#688). */
export const origemOidc = (emissor: string, clienteId: string, iss: string) =>
  `oidc|${emissor.replace(/\/+$/, '')}|${clienteId}|${iss}`
export const origemSaml = (entrada: string, certificado: string) =>
  `saml|${entrada}|${createHash('sha256').update(certificado.replace(/\s+/g, '')).digest('hex')}`

const iguais = (a: string, b: string) => {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

/** O nome do segredo do cliente OIDC no cofre de segredos do workspace. */
export const SEGREDO_SSO = 'sso:segredo'

export interface OpcoesSso<E extends Env> {
  app: Hono<E>
  db: Banco
  cifra: Cifra
  publico: string
  seguro: boolean
  avisa: (ws: Id, a: { tipo: 'membros' }) => void
}

/**
 * Workspaces que entram pelo SSO com este domínio de e-mail: só o que provou o domínio por DNS
 * (#688). Sem prova, o domínio não exige SSO nem aparece na descoberta.
 */
export function workspacesDoDominio(db: Banco, email: string): Workspace[] {
  const d = dominioDe(email)
  if (!d) return []
  const dono = db.donoDoDominioSso(d)
  if (!dono) return []
  return db
    .workspacesComSso()
    .filter((w) => w.id === dono && w.ajustes.sso.ativo && w.ajustes.sso.dominios.includes(d))
}

export function rotasSso<E extends Env>({ app, db, cifra, publico, seguro, avisa }: OpcoesSso<E>) {
  const pendentes = new Pendentes()
  /** Ligar o SSO na conta (SAML): RelayState → quem pediu. */
  const ligandoSaml = new Map<string, { workspaceId: Id; pessoaId: Id; ate: number }>()
  const volta = (ws: Id) => `${publico}/api/sso/${ws}/volta`
  const erroNaTela = (texto: string) => `${publico}/entrar?erro=${encodeURIComponent(texto)}`

  /**
   * Quem o provedor confirmou (por OIDC ou SAML) entra no workspace (#688, ADR 0046):
   * - identidade já ligada (origem + sujeito) entra na conta ligada;
   * - senão, só pelo e-mail de um domínio que este workspace provou: conta criada por este SSO
   *   (ou pelo SCIM dele) entra; conta que já existia sem ligação é recusada (a pessoa liga com
   *   a senha); conta nova é criada se o provisionamento estiver ligado.
   * Depois vira membro e recebe cargos e setores pelos grupos do provedor.
   */
  const entra = async (
    ws: Workspace,
    quem: { email: string; nome: string; grupos: string[]; via: string; origem: string; sujeito: string },
  ): Promise<Pessoa> => {
    const sso = ws.ajustes.sso
    const email = quem.email.trim().toLowerCase()
    const ligada = db.pessoaDoSso(ws.id, quem.origem, quem.sujeito)
    let pessoa: Pessoa | null = ligada ? db.pessoa(ligada) : null
    if (!pessoa) {
      const dominio = dominioDe(email)
      if (!sso.dominios.includes(dominio)) throw new Error(`${email} não é de um domínio deste workspace`)
      if (db.donoDoDominioSso(dominio) !== ws.id)
        throw new Error(`o domínio ${dominio} ainda não foi provado por este workspace`)
      const existente = db.pessoaPorEmail(email)
      if (existente) {
        if (!db.contaSso(ws.id, existente.id)?.dona) throw new Error(LIGUE_O_SSO)
        pessoa = {
          id: existente.id,
          email: existente.email,
          nome: existente.nome,
          criadoEm: existente.criadoEm,
        }
        db.ligaSso(ws.id, pessoa.id, { origem: quem.origem, sujeito: quem.sujeito, dona: true })
      } else {
        if (!sso.provisionar) throw new Error('Peça um convite a quem cuida do workspace.')
        pessoa = db.criaPessoa(
          email,
          quem.nome || email.split('@')[0] || email,
          await hashSenha(aleatorio(32)),
        )
        db.ligaSso(ws.id, pessoa.id, { origem: quem.origem, sujeito: quem.sujeito, dona: true })
      }
    }
    if (!db.cargo(ws.id, pessoa.id)) {
      if (!sso.provisionar) throw new Error('Peça um convite a quem cuida do workspace.')
      db.adicionaMembro(ws.id, pessoa.id, sso.cargoPadrao)
      db.registra({
        workspaceId: ws.id,
        tipo: 'pessoa.entrou',
        atorTipo: 'pessoa',
        atorId: pessoa.id,
        resumo: `${pessoa.nome} entrou pelo ${quem.via}`,
        dados: { email: pessoa.email },
      })
    }
    // grupos do provedor viram cargos do time e setores
    const grupos = new Set(quem.grupos)
    const m = db.membro(ws.id, pessoa.id)
    if (m && grupos.size) {
      const cargos = new Set(m.cargos)
      const setores = new Set(m.setores)
      for (const g of sso.grupos) {
        if (!grupos.has(g.grupo)) continue
        if (g.cargoTimeId) cargos.add(g.cargoTimeId)
        if (g.setorId) setores.add(g.setorId)
      }
      db.mudaCargosDoMembro(ws.id, pessoa.id, [...cargos])
      db.mudaVisaoDoMembro(ws.id, pessoa.id, { setores: [...setores] })
    }
    avisa(ws.id, { tipo: 'membros' })
    return pessoa
  }

  /**
   * A própria pessoa, logada, liga o SSO na conta dela (#688). O e-mail do provedor tem de ser o
   * da conta: assim um login começado por outra pessoa não liga a identidade errada.
   */
  const liga = (ws: Workspace, pessoaId: Id, quem: { email: string; origem: string; sujeito: string }) => {
    const p = db.pessoa(pessoaId)
    if (!p || !db.cargo(ws.id, p.id)) throw new Error('Você não está neste workspace.')
    if (p.email.toLowerCase() !== quem.email.trim().toLowerCase())
      throw new Error(`o provedor confirmou ${quem.email}, mas a sua conta é ${p.email}`)
    if (!quem.origem || !quem.sujeito) throw new Error('o provedor não mandou quem é você')
    db.ligaSso(ws.id, p.id, { origem: quem.origem, sujeito: quem.sujeito, dona: false })
    db.registra({
      workspaceId: ws.id,
      tipo: 'pessoa.sso_ligado',
      atorTipo: 'pessoa',
      atorId: p.id,
      resumo: `${p.nome} ligou o SSO na conta`,
      dados: { email: p.email },
    })
  }
  /** Quem pede para ligar: precisa estar logado (senha e 2FA já passaram). */
  const quemLiga = (c: Context, ws: Workspace) => {
    const p = pessoaDoPedido(c, db)
    return p && db.cargo(ws.id, p.id) ? p : null
  }
  const ligadoNaTela = (ws: Id) => `${publico}/w/${ws}?sso=ligado`

  // ---- SAML 2.0: o mesmo provisionamento, outra conversa com o provedor
  const acs = (ws: Id) => `${publico}/api/sso/${ws}/saml/acs`
  const spId = (ws: Id) => `${publico}/api/sso/${ws}/saml/metadata`
  const samls = new Map<Id, { chave: string; saml: SAML }>()
  /** Um cliente SAML por workspace; refeito quando os ajustes mudam. */
  const samlDo = (ws: Workspace) => {
    const a = ws.ajustes.sso.saml
    const chave = `${a.entrada}|${a.emissor}|${a.certificado}`
    const ja = samls.get(ws.id)
    if (ja?.chave === chave) return ja.saml
    const saml = new SAML({
      entryPoint: a.entrada,
      issuer: spId(ws.id),
      callbackUrl: acs(ws.id),
      audience: spId(ws.id),
      idpCert: a.certificado,
      ...(a.emissor ? { idpIssuer: a.emissor } : {}),
      wantAssertionsSigned: true,
      wantAuthnResponseSigned: false,
      validateInResponseTo: ValidateInResponseTo.always,
      requestIdExpirationPeriodMs: 10 * 60_000,
      acceptedClockSkewMs: 60_000,
      identifierFormat: 'urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress',
    })
    samls.set(ws.id, { chave, saml })
    return saml
  }
  const samlPronto = (ws: Workspace | null) =>
    ws?.ajustes.sso.ativo &&
    ws.ajustes.sso.protocolo === 'saml' &&
    ws.ajustes.sso.saml.entrada &&
    ws.ajustes.sso.saml.certificado

  app.get('/api/sso/:ws/saml/metadata', (c) => {
    const ws = db.workspace(c.req.param('ws'))
    if (!ws) return c.text('Workspace não encontrado.', 404)
    // os ajustes podem estar vazios: o metadado do broto não depende do provedor
    const saml = new SAML({ issuer: spId(ws.id), callbackUrl: acs(ws.id), idpCert: 'x' })
    c.header('content-type', 'application/samlmetadata+xml')
    return c.body(saml.generateServiceProviderMetadata(null, null))
  })

  app.get('/api/sso/:ws/saml/inicio', async (c) => {
    const ws = db.workspace(c.req.param('ws'))
    if (!ws || !samlPronto(ws)) return c.redirect(erroNaTela('SSO por SAML não está ligado.'))
    let relay = ws.id
    if (c.req.query('ligar')) {
      const p = quemLiga(c, ws)
      if (!p) return c.redirect(erroNaTela('Entre com sua senha antes de ligar o SSO.'))
      const t = aleatorio(24)
      const agora = Date.now()
      for (const [k, v] of ligandoSaml) if (v.ate < agora) ligandoSaml.delete(k)
      ligandoSaml.set(t, { workspaceId: ws.id, pessoaId: p.id, ate: agora + 10 * 60_000 })
      relay = `ligar:${t}`
    }
    try {
      return c.redirect(await samlDo(ws).getAuthorizeUrlAsync(relay, undefined, {}))
    } catch (e) {
      return c.redirect(erroNaTela(`Não deu para falar com o provedor: ${(e as Error).message}`))
    }
  })

  app.post('/api/sso/:ws/saml/acs', async (c) => {
    const ws = db.workspace(c.req.param('ws'))
    if (!ws || !samlPronto(ws)) return c.redirect(erroNaTela('SSO por SAML não está ligado.'))
    try {
      const form = await c.req.parseBody()
      const resposta = typeof form.SAMLResponse === 'string' ? form.SAMLResponse : ''
      if (!resposta) throw new Error('o provedor não mandou a resposta')
      const { profile } = await samlDo(ws).validatePostResponseAsync({ SAMLResponse: resposta })
      if (!profile) throw new Error('resposta sem usuário')
      const attr = (profile.attributes ?? {}) as Record<string, unknown>
      const lista = (v: unknown) => (Array.isArray(v) ? v.map(String) : v ? [String(v)] : [])
      const um = (...nomes: string[]) => nomes.map((n) => lista(attr[n] ?? profile[n])[0]).find(Boolean) ?? ''
      const email =
        um('email', 'mail', 'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress') ||
        (profile.nameID?.includes('@') ? profile.nameID : '')
      const nome = um('displayName', 'name', 'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name')
      const grupos = [
        ...lista(attr.groups),
        ...lista(attr.memberOf),
        ...lista(attr['http://schemas.microsoft.com/ws/2008/06/identity/claims/groups']),
        ...lista(attr['http://schemas.microsoft.com/ws/2008/06/identity/claims/role']),
      ]
      const origem = origemSaml(ws.ajustes.sso.saml.entrada, ws.ajustes.sso.saml.certificado)
      const sujeito = profile.nameID ?? ''
      const relay = typeof form.RelayState === 'string' ? form.RelayState : ''
      if (relay.startsWith('ligar:')) {
        const t = relay.slice(6)
        const l = ligandoSaml.get(t)
        ligandoSaml.delete(t)
        if (!l || l.ate < Date.now() || l.workspaceId !== ws.id)
          throw new Error('o pedido para ligar expirou')
        liga(ws, l.pessoaId, { email, origem, sujeito })
        return c.redirect(ligadoNaTela(ws.id))
      }
      const pessoa = await entra(ws, { email, nome, grupos, via: 'SSO (SAML)', origem, sujeito })
      abreSessao(c, db, pessoa, seguro)
      return c.redirect(`${publico}/w/${ws.id}`)
    } catch (e) {
      return c.redirect(erroNaTela(`Não deu para entrar: ${(e as Error).message}`))
    }
  })

  // qual workspace atende este e-mail (a tela de entrar pergunta antes de mandar para o SSO)
  app.get('/api/sso/descobrir', (c) => {
    const email = c.req.query('email') ?? ''
    return c.json(
      workspacesDoDominio(db, email).map((w) => ({ id: w.id, nome: w.nome, exigir: w.ajustes.sso.exigir })),
    )
  })

  app.get('/api/sso/:ws/inicio', async (c) => {
    const ws = db.workspace(c.req.param('ws'))
    const sso = ws?.ajustes.sso
    // um só começo para a tela: o protocolo decide o caminho
    if (ws && sso?.protocolo === 'saml') return c.redirect(`${publico}/api/sso/${ws.id}/saml/inicio`)
    if (!ws || !sso?.ativo || !sso.emissor || !sso.clienteId)
      return c.redirect(erroNaTela('SSO não está ligado.'))
    try {
      const d = await descobre(sso.emissor)
      const { verificador, desafio } = await pkce()
      const nonce = aleatorio(16)
      let pessoaId: Id | undefined
      if (c.req.query('ligar')) {
        const p = quemLiga(c, ws)
        if (!p) return c.redirect(erroNaTela('Entre com sua senha antes de ligar o SSO.'))
        pessoaId = p.id
      }
      const state = pendentes.guarda({
        workspaceId: ws.id,
        verificador,
        nonce,
        ...(pessoaId ? { pessoaId } : {}),
      })
      // o state volta só para este navegador (#688)
      setCookie(c, COOKIE_SSO, state, {
        httpOnly: true,
        sameSite: 'Lax',
        secure: seguro,
        path: '/api/sso',
        maxAge: 600,
      })
      const u = new URL(d.authorization_endpoint)
      u.search = new URLSearchParams({
        response_type: 'code',
        client_id: sso.clienteId,
        redirect_uri: volta(ws.id),
        scope: 'openid email profile',
        state,
        nonce,
        code_challenge: desafio,
        code_challenge_method: 'S256',
        ...(c.req.query('email') ? { login_hint: String(c.req.query('email')) } : {}),
      }).toString()
      return c.redirect(u.toString())
    } catch (e) {
      return c.redirect(erroNaTela(`Não deu para falar com o provedor: ${(e as Error).message}`))
    }
  })

  app.get('/api/sso/:ws/volta', async (c) => {
    const state = c.req.query('state') ?? ''
    // login começado em outro navegador (link com o code de outra pessoa) não entra (#688)
    const preso = getCookie(c, COOKIE_SSO) ?? ''
    if (!state || !preso || !iguais(preso, state))
      return c.redirect(erroNaTela('O login expirou. Tente de novo.'))
    deleteCookie(c, COOKIE_SSO, { path: '/api/sso' })
    const p = pendentes.pega(state)
    if (!p || p.workspaceId !== c.req.param('ws'))
      return c.redirect(erroNaTela('O login expirou. Tente de novo.'))
    if (c.req.query('error'))
      return c.redirect(erroNaTela(c.req.query('error_description') ?? 'O provedor recusou o login.'))
    const ws = db.workspace(p.workspaceId)
    const sso = ws?.ajustes.sso
    if (!ws || !sso?.ativo) return c.redirect(erroNaTela('SSO não está ligado.'))
    try {
      const d = await descobre(sso.emissor)
      const cifrado = db.segredo(ws.id, SEGREDO_SSO)
      const segredo = cifrado ? await cifra.decifra(cifrado) : ''
      const r = await fetch(d.token_endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: c.req.query('code') ?? '',
          redirect_uri: volta(ws.id),
          client_id: sso.clienteId,
          code_verifier: p.verificador,
          ...(segredo ? { client_secret: segredo } : {}),
        }),
        signal: AbortSignal.timeout(10_000),
      })
      if (!r.ok) throw new Error(`o provedor respondeu ${r.status} ao trocar o código`)
      const { id_token } = (await r.json()) as { id_token?: string }
      if (!id_token) throw new Error('o provedor não mandou o id_token')
      const quem = await verificaIdToken(id_token, {
        descoberta: d,
        clienteId: sso.clienteId,
        nonce: p.nonce,
      })
      const origem = origemOidc(sso.emissor, sso.clienteId, quem.iss)
      if (p.pessoaId) {
        liga(ws, p.pessoaId, { email: quem.email ?? '', origem, sujeito: quem.sub ?? '' })
        return c.redirect(ligadoNaTela(ws.id))
      }
      const pessoa = await entra(ws, {
        email: quem.email ?? '',
        nome: quem.name || quem.preferred_username || '',
        grupos: [...(quem.groups ?? []), ...(quem.roles ?? [])],
        via: 'SSO',
        origem,
        sujeito: quem.sub ?? '',
      })
      abreSessao(c, db, pessoa, seguro)
      return c.redirect(`${publico}/w/${ws.id}`)
    } catch (e) {
      return c.redirect(erroNaTela(`Não deu para entrar: ${(e as Error).message}`))
    }
  })
}

import type { Banco } from '@broto/db'
import type { Id, Pessoa, Workspace } from '@broto/tipos'
import { SAML, ValidateInResponseTo } from '@node-saml/node-saml'
import type { Env, Hono } from 'hono'
import { abreSessao, hashSenha } from './auth'
import type { Cifra } from './cifra'
import { aleatorio, descobre, dominioDe, Pendentes, pkce, verificaIdToken } from './sso'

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

/** Workspaces que entram pelo SSO com este domínio de e-mail. */
export function workspacesDoDominio(db: Banco, email: string): Workspace[] {
  const d = dominioDe(email)
  if (!d) return []
  return db.workspacesComSso().filter((w) => w.ajustes.sso.ativo && w.ajustes.sso.dominios.includes(d))
}

export function rotasSso<E extends Env>({ app, db, cifra, publico, seguro, avisa }: OpcoesSso<E>) {
  const pendentes = new Pendentes()
  const volta = (ws: Id) => `${publico}/api/sso/${ws}/volta`
  const erroNaTela = (texto: string) => `${publico}/entrar?erro=${encodeURIComponent(texto)}`

  /**
   * Quem o provedor confirmou (por OIDC ou SAML) entra no workspace: confere o domínio, cria a
   * pessoa se for o caso (sem senha que funcione aqui), vira membro e recebe cargos e setores
   * pelos grupos do provedor.
   */
  const entra = async (
    ws: Workspace,
    quem: { email: string; nome: string; grupos: string[]; via: string },
  ): Promise<Pessoa> => {
    const sso = ws.ajustes.sso
    const email = quem.email.trim().toLowerCase()
    if (!sso.dominios.includes(dominioDe(email)))
      throw new Error(`${email} não é de um domínio deste workspace`)
    const existente = db.pessoaPorEmail(email)
    if (!existente && !sso.provisionar) throw new Error('Peça um convite a quem cuida do workspace.')
    const pessoa: Pessoa = existente
      ? { id: existente.id, email: existente.email, nome: existente.nome, criadoEm: existente.criadoEm }
      : db.criaPessoa(email, quem.nome || email.split('@')[0] || email, await hashSenha(aleatorio(32)))
    if (!db.cargo(ws.id, pessoa.id)) {
      if (!sso.provisionar) throw new Error('Peça um convite a quem cuida do workspace.')
      db.adicionaMembro(ws.id, pessoa.id, sso.cargoPadrao)
      db.registra({
        workspaceId: ws.id,
        tipo: 'pessoa.entrou',
        atorTipo: 'pessoa',
        atorId: pessoa.id,
        resumo: `${pessoa.nome} entrou pelo ${quem.via}`,
        dados: { email },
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
    try {
      return c.redirect(await samlDo(ws).getAuthorizeUrlAsync(ws.id, undefined, {}))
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
      const pessoa = await entra(ws, { email, nome, grupos, via: 'SSO (SAML)' })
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
      const state = pendentes.guarda({ workspaceId: ws.id, verificador, nonce })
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
    const p = pendentes.pega(c.req.query('state') ?? '')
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
      const pessoa = await entra(ws, {
        email: quem.email ?? '',
        nome: quem.name || quem.preferred_username || '',
        grupos: [...(quem.groups ?? []), ...(quem.roles ?? [])],
        via: 'SSO',
      })
      abreSessao(c, db, pessoa, seguro)
      return c.redirect(`${publico}/w/${ws.id}`)
    } catch (e) {
      return c.redirect(erroNaTela(`Não deu para entrar: ${(e as Error).message}`))
    }
  })
}

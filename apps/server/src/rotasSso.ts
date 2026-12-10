import type { Banco } from '@broto/db'
import type { Id, Pessoa, Workspace } from '@broto/tipos'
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
      const email = (quem.email ?? '').toLowerCase()
      if (!sso.dominios.includes(dominioDe(email)))
        throw new Error(`${email} não é de um domínio deste workspace`)

      const existente = db.pessoaPorEmail(email)
      if (!existente && !sso.provisionar) throw new Error('Peça um convite a quem cuida do workspace.')
      // sem senha que funcione: quem entra pelo SSO não tem senha aqui
      const pessoa: Pessoa = existente
        ? { id: existente.id, email: existente.email, nome: existente.nome, criadoEm: existente.criadoEm }
        : db.criaPessoa(
            email,
            quem.name || quem.preferred_username || email.split('@')[0] || email,
            await hashSenha(aleatorio(32)),
          )
      if (!db.cargo(ws.id, pessoa.id)) {
        if (!sso.provisionar) throw new Error('Peça um convite a quem cuida do workspace.')
        db.adicionaMembro(ws.id, pessoa.id, sso.cargoPadrao)
        db.registra({
          workspaceId: ws.id,
          tipo: 'pessoa.entrou',
          atorTipo: 'pessoa',
          atorId: pessoa.id,
          resumo: `${pessoa.nome} entrou pelo SSO`,
          dados: { email },
        })
      }
      // grupos do provedor viram cargos do time e setores
      const grupos = new Set([...(quem.groups ?? []), ...(quem.roles ?? [])])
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
      abreSessao(c, db, pessoa, seguro)
      return c.redirect(`${publico}/w/${ws.id}`)
    } catch (e) {
      return c.redirect(erroNaTela(`Não deu para entrar: ${(e as Error).message}`))
    }
  })
}

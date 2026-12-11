import { createHmac, createSign, timingSafeEqual } from 'node:crypto'
import { enderecoLocal } from '@broto/config'
import type { Banco } from '@broto/db'
import type { Id } from '@broto/tipos'
import type { Context, Hono } from 'hono'
import type { Cifra } from './cifra'
import { Limitador, recusaComEspera } from './limite'
import { aleatorio } from './sso'

/**
 * GitHub App do servidor (#435, ADR 0037): fluxo manifest, instalação e token de instalação de
 * curta duração. A chave privada, o segredo do webhook e o segredo do cliente só existem cifrados
 * no cofre de segredos; o token de instalação só existe em memória. Nada disso entra em log,
 * resposta de API ou rastro.
 */

/** O único co-author que um commit do app leva (regra do Enrick). */
export const COAUTOR_GITHUB = 'Co-authored-by: Claude Sonnet 5.5 <noreply@anthropic.com>'

/** Tira qualquer co-author da mensagem e põe só o do Claude no fim. */
export function mensagemDeCommit(mensagem: string): string {
  const limpa = mensagem
    .split('\n')
    .filter((l) => !/^\s*co-authored-by:/i.test(l))
    .join('\n')
    .trimEnd()
  return `${limpa}\n\n${COAUTOR_GITHUB}\n`
}

/** Permissões mínimas do app (ADR 0037). Mudar a lista exige ADR novo. */
export const PERMISSOES_GITHUB = {
  metadata: 'read',
  contents: 'write',
  pull_requests: 'write',
  issues: 'write',
} as const

export const SEGREDO_GITHUB_APP = 'github-app:credenciais'
export const SEGREDO_GITHUB_INSTALACAO = 'github-app:instalacao'

const API = 'https://api.github.com'
const HEADERS_API = { accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' }

type Credenciais = {
  appId: number
  slug: string
  clientId: string
  clientSecret: string
  pem: string
  webhookSecret: string
}
type Instalacao = { id: number; conta: string }

export type EstadoGithubApp = {
  estado: 'nao_criado' | 'criado' | 'instalado' | 'erro'
  podeConectar: boolean
  motivo: string | null
  app: { id: number; slug: string } | null
  instalacao: { id: number; conta: string } | null
  erro: string | null
}

/** Só https alcançável de fora serve: o GitHub precisa chamar o servidor. */
export function urlPublicaValida(publico: string): boolean {
  return publico.startsWith('https://') && !enderecoLocal(publico)
}

type Pendente = { pessoaId: Id; workspaceId: Id; tipo: 'manifest' | 'instalar'; ate: number }

/** state de uso único, 10 min, atrelado à pessoa e ao workspace (anti CSRF). */
class Estados {
  private readonly m = new Map<string, Pendente>()
  guarda(p: Omit<Pendente, 'ate'>) {
    const state = aleatorio(24)
    this.m.set(state, { ...p, ate: Date.now() + 10 * 60_000 })
    if (this.m.size > 500) for (const [k, v] of this.m) if (v.ate < Date.now()) this.m.delete(k)
    return state
  }
  pega(state: string) {
    const p = this.m.get(state)
    this.m.delete(state)
    return p && p.ate > Date.now() ? p : null
  }
}

const b64u = (x: Buffer | string) => Buffer.from(x).toString('base64url')

/** JWT RS256 do app (até 10 minutos), para trocar por token de instalação. */
export function jwtDoApp(appId: number, pem: string, agora = Date.now()): string {
  const iat = Math.floor(agora / 1000) - 30
  const corpo = `${b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64u(JSON.stringify({ iat, exp: iat + 9 * 60, iss: String(appId) }))}`
  const s = createSign('RSA-SHA256')
  s.update(corpo)
  return `${corpo}.${s.sign(pem).toString('base64url')}`
}

/** Confere a assinatura de uma entrega do GitHub em tempo constante. */
export function assinaturaValida(
  segredo: string,
  corpoBruto: string,
  cabecalho: string | undefined,
): boolean {
  if (!cabecalho?.startsWith('sha256=')) return false
  const esperado = Buffer.from(`sha256=${createHmac('sha256', segredo).update(corpoBruto).digest('hex')}`)
  const dado = Buffer.from(cabecalho)
  return dado.length === esperado.length && timingSafeEqual(dado, esperado)
}

/** teto do corpo de uma entrega do webhook */
const TETO_WEBHOOK = 1_000_000

// biome-ignore lint/suspicious/noExplicitAny: variáveis do Hono tipadas em app.ts
type Rotas = Hono<any>

export interface OpcoesGithubApp {
  app: Rotas
  /** as rotas de dentro do workspace (já com sessão e cargo) */
  w: Rotas
  db: Banco
  cifra: Cifra
  publico: string
  buscaGithub: typeof fetch
  /** IP de quem pediu, para o limite do webhook (padrão: um só para todos) */
  ipDe?: (c: Context) => string
  erro: new (status: 400 | 401 | 403 | 404 | 409 | 502, mensagem: string) => Error
}

export function rotasGithubApp(o: OpcoesGithubApp) {
  const { app, w, db, cifra, publico, erro: Erro } = o
  const gh = o.buscaGithub
  const base = publico.replace(/\/$/, '')
  const pendentes = new Estados()
  const erros = new Map<Id, string>()
  const tokens = new Map<Id, { token: string; ate: number }>()
  // webhook: sem sessão, então limite por IP, teto de corpo, 1 rastro de recusa por minuto por
  // workspace e memória das entregas já vistas (contra repetição)
  const limiteWebhook = new Limitador(20, 60_000)
  const recusaEm = new Map<Id, number>()
  const entregas = new Map<string, number>()

  // o Context das rotas de dentro do workspace traz pessoa, workspace e cargo
  // biome-ignore lint/suspicious/noExplicitAny: variáveis do Hono tipadas em app.ts
  type Ctx = Context<any>

  const exigeDono = (c: Ctx) => {
    if (c.get('cargo') !== 'dono') throw new Erro(403, 'Só quem é dono do servidor conecta o GitHub.')
  }
  const exigeUrlPublica = () => {
    if (!urlPublicaValida(publico))
      throw new Erro(
        400,
        'O GitHub precisa chamar este servidor: defina PUBLIC_URL com um endereço https público. Enquanto isso, use o gh da sua máquina pela ponte do Claude Code.',
      )
  }
  const rastro = (
    ws: Id,
    tipo: string,
    resumo: string,
    quem: Id | null,
    dados: Record<string, unknown> = {},
  ) =>
    db.registra({
      workspaceId: ws,
      tipo,
      atorTipo: quem ? 'pessoa' : 'sistema',
      atorId: quem,
      resumo,
      dados,
    })

  const credenciais = async (ws: Id): Promise<Credenciais | null> => {
    const v = db.segredo(ws, SEGREDO_GITHUB_APP)
    return v ? (JSON.parse(await cifra.decifra(v)) as Credenciais) : null
  }
  const instalacao = async (ws: Id): Promise<Instalacao | null> => {
    const v = db.segredo(ws, SEGREDO_GITHUB_INSTALACAO)
    return v ? (JSON.parse(await cifra.decifra(v)) as Instalacao) : null
  }

  const pedeGithub = async (caminho: string, init: RequestInit & { jwt?: string; token?: string }) => {
    const { jwt, token, ...resto } = init
    const r = await gh(`${API}${caminho}`, {
      ...resto,
      headers: {
        ...HEADERS_API,
        ...(jwt ? { authorization: `Bearer ${jwt}` } : token ? { authorization: `Bearer ${token}` } : {}),
        ...(resto.headers as Record<string, string> | undefined),
      },
      signal: AbortSignal.timeout(15_000),
    }).catch(() => null)
    if (!r) throw new Erro(502, 'Não consegui falar com o GitHub agora. Tente de novo em instantes.')
    return r
  }

  /** Token de instalação (cerca de 1 h), gerado sob demanda e guardado só em memória. */
  const tokenDeInstalacao = async (ws: Id): Promise<string> => {
    const em = tokens.get(ws)
    if (em && em.ate - Date.now() > 5 * 60_000) return em.token
    const cred = await credenciais(ws)
    const inst = await instalacao(ws)
    if (!cred || !inst) throw new Erro(409, 'O GitHub ainda não está conectado a este workspace.')
    const r = await pedeGithub(`/app/installations/${inst.id}/access_tokens`, {
      method: 'POST',
      jwt: jwtDoApp(cred.appId, cred.pem),
    })
    if (!r.ok) {
      erros.set(ws, 'O GitHub recusou emitir o token. Confira se o app ainda está instalado.')
      throw new Erro(502, 'O GitHub recusou emitir o token de instalação.')
    }
    const j = (await r.json()) as { token?: string; expires_at?: string }
    if (!j.token) throw new Erro(502, 'O GitHub respondeu sem token.')
    erros.delete(ws)
    tokens.set(ws, {
      token: j.token,
      ate: j.expires_at ? Date.parse(j.expires_at) : Date.now() + 55 * 60_000,
    })
    rastro(ws, 'github.token_emitido', 'Emitiu um token de instalação do GitHub', null, {
      instalacaoId: inst.id,
    })
    return j.token
  }

  const estadoDe = async (ws: Id): Promise<EstadoGithubApp> => {
    const cred = await credenciais(ws)
    const inst = await instalacao(ws)
    const publicoOk = urlPublicaValida(publico)
    const erroAtual = erros.get(ws) ?? null
    return {
      estado: erroAtual ? 'erro' : inst ? 'instalado' : cred ? 'criado' : 'nao_criado',
      podeConectar: publicoOk,
      motivo: publicoOk
        ? null
        : 'O GitHub precisa chamar este servidor: defina PUBLIC_URL com um endereço https público.',
      app: cred ? { id: cred.appId, slug: cred.slug } : null,
      instalacao: inst,
      erro: erroAtual,
    }
  }

  const volta = (ws: Id, ok: boolean, texto: string) =>
    `${base}/w/${ws}/configuracoes?github=${ok ? 'ok' : 'erro'}&mensagem=${encodeURIComponent(texto)}`

  w.get('/github-app', async (c) => c.json(await estadoDe(c.get('workspace').id)))

  /** Monta o manifest. A tela manda um formulário com ele para o endereço devolvido. */
  w.post('/github-app/manifest', async (c) => {
    exigeDono(c)
    exigeUrlPublica()
    const ws = c.get('workspace')
    if (await credenciais(ws.id)) throw new Erro(409, 'O app já foi criado. Desconecte antes de criar outro.')
    const corpo = (await c.req.json().catch(() => ({}))) as { organizacao?: string }
    const org = corpo.organizacao?.trim()
    if (org && !/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(org))
      throw new Erro(400, 'O nome da organização não parece certo.')
    const quem = c.get('pessoa').id
    const state = pendentes.guarda({ pessoaId: quem, workspaceId: ws.id, tipo: 'manifest' })
    const manifest = {
      name: `broto-${aleatorio(4)
        .toLowerCase()
        .replace(/[^a-z0-9]/g, 'x')}`.slice(0, 34),
      url: base,
      redirect_url: `${base}/api/w/${ws.id}/github-app/callback`,
      setup_url: `${base}/api/w/${ws.id}/github-app/instalada`,
      hook_attributes: { url: `${base}/api/github-app/${ws.id}/webhook`, active: true },
      public: false,
      default_permissions: PERMISSOES_GITHUB,
      default_events: ['installation'],
    }
    rastro(ws.id, 'github.manifest_criado', 'Começou a conectar o GitHub (manifest montado)', quem)
    return c.json({
      acao: org
        ? `https://github.com/organizations/${org}/settings/apps/new?state=${state}`
        : `https://github.com/settings/apps/new?state=${state}`,
      manifest,
    })
  })

  /** O GitHub volta aqui com o código do manifest: troca pelas credenciais e guarda no cofre. */
  w.get('/github-app/callback', async (c) => {
    exigeDono(c)
    const ws = c.get('workspace')
    const quem = c.get('pessoa').id
    const code = c.req.query('code') ?? ''
    const p = pendentes.pega(c.req.query('state') ?? '')
    if (!p || p.tipo !== 'manifest' || p.pessoaId !== quem || p.workspaceId !== ws.id || !code) {
      rastro(ws.id, 'github.state_recusado', 'Recusou um retorno do GitHub com state inválido', quem, {
        etapa: 'callback',
      })
      return c.redirect(volta(ws.id, false, 'Esse retorno do GitHub não vale mais. Comece de novo.'), 302)
    }
    const r = await pedeGithub(`/app-manifests/${encodeURIComponent(code)}/conversions`, { method: 'POST' })
    if (!r.ok) {
      rastro(ws.id, 'github.app_falhou', 'O GitHub recusou o código do manifest', quem, { status: r.status })
      return c.redirect(volta(ws.id, false, 'O GitHub recusou o código. Comece de novo.'), 302)
    }
    const j = (await r.json()) as {
      id?: number
      slug?: string
      client_id?: string
      client_secret?: string
      pem?: string
      webhook_secret?: string
    }
    if (!j.id || !j.slug || !j.pem)
      return c.redirect(volta(ws.id, false, 'O GitHub respondeu incompleto.'), 302)
    const cred: Credenciais = {
      appId: j.id,
      slug: j.slug,
      clientId: j.client_id ?? '',
      clientSecret: j.client_secret ?? '',
      pem: j.pem,
      webhookSecret: j.webhook_secret ?? '',
    }
    db.guardaSegredo(ws.id, SEGREDO_GITHUB_APP, await cifra.cifra(JSON.stringify(cred)))
    erros.delete(ws.id)
    rastro(ws.id, 'github.app_criado', `Criou o app ${cred.slug} no GitHub`, quem, {
      appId: cred.appId,
      slug: cred.slug,
    })
    return c.redirect(volta(ws.id, true, 'App criado. Falta instalar nos repositórios.'), 302)
  })

  /** Endereço de instalação do app na conta ou org da pessoa. */
  w.post('/github-app/instalar', async (c) => {
    exigeDono(c)
    exigeUrlPublica()
    const ws = c.get('workspace')
    const cred = await credenciais(ws.id)
    if (!cred) throw new Erro(409, 'Crie o app antes de instalar.')
    const state = pendentes.guarda({ pessoaId: c.get('pessoa').id, workspaceId: ws.id, tipo: 'instalar' })
    return c.json({ acao: `https://github.com/apps/${cred.slug}/installations/new?state=${state}` })
  })

  /** Depois de instalar, o GitHub volta aqui: confere que a instalação é deste app e guarda. */
  w.get('/github-app/instalada', async (c) => {
    exigeDono(c)
    const ws = c.get('workspace')
    const quem = c.get('pessoa').id
    const p = pendentes.pega(c.req.query('state') ?? '')
    const id = Number(c.req.query('installation_id'))
    if (
      !p ||
      p.tipo !== 'instalar' ||
      p.pessoaId !== quem ||
      p.workspaceId !== ws.id ||
      !Number.isInteger(id) ||
      id <= 0
    ) {
      rastro(ws.id, 'github.state_recusado', 'Recusou um retorno do GitHub com state inválido', quem, {
        etapa: 'instalacao',
      })
      return c.redirect(volta(ws.id, false, 'Esse retorno do GitHub não vale mais. Comece de novo.'), 302)
    }
    const cred = await credenciais(ws.id)
    if (!cred) return c.redirect(volta(ws.id, false, 'Crie o app antes de instalar.'), 302)
    // só vale se o GitHub confirmar que a instalação é deste app
    const r = await pedeGithub(`/app/installations/${id}`, { jwt: jwtDoApp(cred.appId, cred.pem) })
    if (!r.ok) return c.redirect(volta(ws.id, false, 'O GitHub não confirmou a instalação.'), 302)
    const j = (await r.json()) as { app_id?: number; account?: { login?: string } }
    if (j.app_id !== cred.appId) {
      rastro(ws.id, 'github.state_recusado', 'Recusou uma instalação que não é do app', quem, {
        etapa: 'instalacao',
      })
      return c.redirect(volta(ws.id, false, 'Essa instalação não é do app do servidor.'), 302)
    }
    const conta = j.account?.login ?? ''
    db.guardaSegredo(ws.id, SEGREDO_GITHUB_INSTALACAO, await cifra.cifra(JSON.stringify({ id, conta })))
    tokens.delete(ws.id)
    erros.delete(ws.id)
    rastro(ws.id, 'github.instalado', `Instalou o app em ${conta || 'uma conta'}`, quem, {
      instalacaoId: id,
      conta,
    })
    return c.redirect(volta(ws.id, true, 'GitHub conectado.'), 302)
  })

  /** Confere a conexão: emite o token e lista os repositórios. O token não sai do servidor. */
  w.post('/github-app/testar', async (c) => {
    exigeDono(c)
    const ws = c.get('workspace')
    const token = await tokenDeInstalacao(ws.id)
    const r = await pedeGithub('/installation/repositories?per_page=100', { token })
    if (!r.ok) throw new Erro(502, 'O GitHub não listou os repositórios.')
    const j = (await r.json()) as { repositories?: { full_name: string }[] }
    return c.json({ repositorios: (j.repositories ?? []).map((x) => x.full_name) })
  })

  /** Desconecta: pede ao GitHub a remoção da instalação e apaga as credenciais do cofre. */
  w.delete('/github-app', async (c) => {
    exigeDono(c)
    const ws = c.get('workspace')
    const cred = await credenciais(ws.id)
    const inst = await instalacao(ws.id)
    if (cred && inst)
      await pedeGithub(`/app/installations/${inst.id}`, {
        method: 'DELETE',
        jwt: jwtDoApp(cred.appId, cred.pem),
      }).catch(() => null)
    db.apagaSegredo(ws.id, SEGREDO_GITHUB_APP)
    db.apagaSegredo(ws.id, SEGREDO_GITHUB_INSTALACAO)
    tokens.delete(ws.id)
    erros.delete(ws.id)
    rastro(ws.id, 'github.desconectado', 'Desconectou o GitHub e apagou as credenciais', c.get('pessoa').id)
    return c.json({ ok: true })
  })

  /** Entrega do GitHub: só vale com assinatura HMAC certa; sem ela, 401 e rastro. */
  app.post('/api/github-app/:ws/webhook', async (c) => {
    const ws = c.req.param('ws')
    const ip = o.ipDe?.(c) ?? 'local'
    const espera = limiteWebhook.espera(ip)
    if (espera) return recusaComEspera(c, espera)
    const recusa = (status: 401 | 413, erro: string) => {
      limiteWebhook.falhou(ip)
      const agora = Date.now()
      if (db.workspace(ws) && agora - (recusaEm.get(ws) ?? 0) > 60_000) {
        recusaEm.set(ws, agora)
        if (recusaEm.size > 5000) recusaEm.delete(recusaEm.keys().next().value as Id)
        rastro(ws, 'github.webhook_recusado', 'Recusou uma entrega do GitHub sem assinatura válida', null)
      }
      return c.json({ erro }, status)
    }
    const declarado = Number(c.req.header('content-length') ?? 0)
    if (declarado > TETO_WEBHOOK) return recusa(413, 'Corpo grande demais.')
    const bruto = await c.req.text()
    if (Buffer.byteLength(bruto) > TETO_WEBHOOK) return recusa(413, 'Corpo grande demais.')
    const cred = await credenciais(ws)
    if (
      !cred?.webhookSecret ||
      !assinaturaValida(cred.webhookSecret, bruto, c.req.header('x-hub-signature-256'))
    )
      return recusa(401, 'Assinatura inválida.')
    // repetição: uma entrega assinada reenviada não vale de novo
    const entrega = c.req.header('x-github-delivery')
    const agora = Date.now()
    for (const [k, t] of entregas) if (agora - t > 600_000) entregas.delete(k)
    if (entrega) {
      const chave = `${ws}:${entrega}`
      if (entregas.has(chave)) return c.json({ erro: 'Entrega repetida.' }, 409)
      entregas.set(chave, agora)
      if (entregas.size > 5000) entregas.delete(entregas.keys().next().value as string)
    }
    if (c.req.header('x-github-event') === 'installation') {
      let j: { action?: string; installation?: { id?: number; account?: { login?: string } } } = {}
      try {
        j = JSON.parse(bruto)
      } catch {}
      if (j.action === 'deleted') {
        const atual = await instalacao(ws)
        if (atual && j.installation?.id === atual.id) {
          db.apagaSegredo(ws, SEGREDO_GITHUB_INSTALACAO)
          tokens.delete(ws)
          rastro(ws, 'github.instalacao_removida', 'O app foi desinstalado no GitHub', null, {
            instalacaoId: j.installation?.id,
          })
        }
      }
    }
    return c.json({ ok: true })
  })

  return { token: tokenDeInstalacao, estado: estadoDe }
}

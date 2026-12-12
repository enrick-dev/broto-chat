/**
 * SCIM 2.0 (RFC 7643/7644): o provedor de identidade da empresa (Okta, Entra, Google, JumpCloud)
 * cria pessoas, desativa quem saiu e mantém os grupos, sem ninguém mexer no broto. Um workspace,
 * um token (só o hash fica guardado). Pessoas são Users; setores são Groups.
 *
 * Desativar (active=false) ou apagar tira a pessoa do time na hora; o histórico, as conversas e
 * os agentes que ela cuidava ficam. Dono não sai por SCIM: a posse passa na tela.
 */
import { timingSafeEqual } from 'node:crypto'
import type { Banco } from '@broto/db'
import { type Aviso, descreveErro, type Id, type MembroEquipe, type Pessoa, type Setor } from '@broto/tipos'
import type { Context, Env, Hono } from 'hono'
import { hashSenha } from './auth'
import { aleatorio } from './sso'

const USER = 'urn:ietf:params:scim:schemas:core:2.0:User'
const GROUP = 'urn:ietf:params:scim:schemas:core:2.0:Group'
const LISTA = 'urn:ietf:params:scim:api:messages:2.0:ListResponse'
const ERRO = 'urn:ietf:params:scim:api:messages:2.0:Error'
const PATCH = 'urn:ietf:params:scim:api:messages:2.0:PatchOp'

export const hashTokenScim = (t: string) => new Bun.CryptoHasher('sha256').update(t).digest('hex')
export const novoTokenScim = () => `scim_${aleatorio(32)}`

type Json = Record<string, unknown>

class ErroScim extends Error {
  constructor(
    readonly status: number,
    mensagem: string,
    readonly tipo?: string,
  ) {
    super(mensagem)
  }
}

const iguais = (a: string, b: string) => {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

/** Lê `atributo eq "valor"`, o único filtro que os provedores mandam na prática. */
function filtroEq(f: string | undefined) {
  if (!f) return null
  const m = f.match(/^\s*([\w.]+)\s+eq\s+"((?:[^"\\]|\\.)*)"\s*$/i)
  if (!m) throw new ErroScim(400, 'Só filtros "atributo eq valor" são aceitos.', 'invalidFilter')
  return { atributo: (m[1] ?? '').toLowerCase(), valor: (m[2] ?? '').replace(/\\"/g, '"') }
}

export function rotasScim<E extends Env>(d: {
  app: Hono<E>
  db: Banco
  avisa: (ws: Id, a: Aviso) => void
  publico: string
}) {
  const { app, db, avisa } = d

  const base = (ws: Id) => `${d.publico}/scim/v2/${ws}`

  const usuario = (ws: Id, p: Pessoa, m: MembroEquipe | null): Json => {
    const [dado, ...resto] = p.nome.split(' ')
    return {
      schemas: [USER],
      id: p.id,
      userName: p.email,
      name: { formatted: p.nome, givenName: dado ?? '', familyName: resto.join(' ') },
      displayName: p.nome,
      emails: [{ value: p.email, primary: true, type: 'work' }],
      active: Boolean(m),
      groups: (m?.setores ?? []).map((id) => ({ value: id, $ref: `${base(ws)}/Groups/${id}` })),
      meta: {
        resourceType: 'User',
        created: new Date(p.criadoEm).toISOString(),
        location: `${base(ws)}/Users/${p.id}`,
      },
    }
  }

  const grupo = (ws: Id, s: Setor): Json => ({
    schemas: [GROUP],
    id: s.id,
    displayName: s.nome,
    members: db
      .membros(ws)
      .filter((m) => m.setores.includes(s.id))
      .map((m) => ({ value: m.id, display: m.email })),
    meta: { resourceType: 'Group', location: `${base(ws)}/Groups/${s.id}` },
  })

  const lista = (c: Context<E>, itens: Json[]) => {
    const inicio = Math.max(1, Number(c.req.query('startIndex') ?? 1) || 1)
    const quantos = Math.min(200, Math.max(0, Number(c.req.query('count') ?? 100) || 100))
    return {
      schemas: [LISTA],
      totalResults: itens.length,
      startIndex: inicio,
      itemsPerPage: Math.min(quantos, Math.max(0, itens.length - inicio + 1)),
      Resources: itens.slice(inicio - 1, inicio - 1 + quantos),
    }
  }

  /** Quem fala é o provedor do workspace: confere o token e devolve o workspace. */
  const autentica = (c: Context<E>) => {
    const wsId = c.req.param('ws') ?? ''
    const ws = db.workspace(wsId)
    const guardado = ws ? db.tokenScim(ws.id) : null
    const veio = (c.req.header('authorization') ?? '').replace(/^Bearer\s+/i, '')
    if (!ws || !guardado || !ws.ajustes.sso.scim || !veio || !iguais(hashTokenScim(veio), guardado.hash))
      throw new ErroScim(401, 'Token SCIM inválido.')
    db.usouTokenScim(ws.id)
    return ws
  }

  const registra = (ws: Id, tipo: string, resumo: string, dados: Json) =>
    db.registra({
      workspaceId: ws,
      tipo,
      atorTipo: 'sistema',
      atorId: null,
      resumo: `SCIM: ${resumo}`,
      dados,
    })

  /** Tira do time (desativar ou apagar). Dono fica: a posse passa na tela. */
  const desativa = (ws: Id, p: Pessoa) => {
    const m = db.membro(ws, p.id)
    if (!m) return
    if (m.cargo === 'dono')
      throw new ErroScim(409, 'Dono não é desativado por SCIM: passe a posse no broto antes.')
    db.removeMembro(ws, p.id)
    registra(ws, 'pessoa.saiu', `${p.nome} desativado pelo provedor`, { pessoaId: p.id })
    avisa(ws, { tipo: 'membros' })
  }

  const ativa = (ws: Id, p: Pessoa) => {
    if (db.membro(ws, p.id)) return
    const w = db.workspace(ws)
    db.adicionaMembro(ws, p.id, w?.ajustes.sso.cargoPadrao ?? 'membro')
    registra(ws, 'pessoa.entrou', `${p.nome} entrou pelo provedor`, { pessoaId: p.id })
    avisa(ws, { tipo: 'membros' })
  }

  const emailDe = (b: Json) => {
    const emails = Array.isArray(b.emails) ? (b.emails as Json[]) : []
    const principal = emails.find((e) => e.primary) ?? emails[0]
    const e = String((principal?.value as string) ?? b.userName ?? '')
      .trim()
      .toLowerCase()
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e))
      throw new ErroScim(400, 'userName ou emails precisa ser um e-mail.', 'invalidValue')
    return e
  }
  const nomeDe = (b: Json, email: string) => {
    const n = (b.name ?? {}) as Json
    return String(
      b.displayName ||
        n.formatted ||
        [n.givenName, n.familyName].filter(Boolean).join(' ') ||
        email.split('@')[0] ||
        email,
    )
      .trim()
      .slice(0, 120)
  }

  const pessoaDoWs = (ws: Id, id: string) => {
    const p = db.pessoa(id)
    // a pessoa existe, mas este workspace só conhece quem é ou já foi membro dele
    if (!p || !(db.membro(ws, p.id) || db.eventos(ws, 1, { dado: ['pessoaId', p.id] }).length))
      throw new ErroScim(404, 'Usuário não encontrado.')
    return p
  }

  const responde = (fn: (c: Context<E>) => Promise<Response> | Response) => async (c: Context<E>) => {
    try {
      return await fn(c)
    } catch (e) {
      const x = e instanceof ErroScim ? e : new ErroScim(500, 'Erro interno.')
      if (!(e instanceof ErroScim)) console.error('[scim]', descreveErro(e))
      return c.json(
        {
          schemas: [ERRO],
          status: String(x.status),
          detail: x.message,
          ...(x.tipo ? { scimType: x.tipo } : {}),
        },
        x.status as 400,
        { 'content-type': 'application/scim+json' },
      )
    }
  }
  const scim = (c: Context<E>, corpo: unknown, status = 200) =>
    c.json(corpo as Json, status as 200, { 'content-type': 'application/scim+json' })
  const corpoDe = async (c: Context<E>) => {
    try {
      return (await c.req.json()) as Json
    } catch {
      throw new ErroScim(400, 'Corpo inválido.', 'invalidSyntax')
    }
  }

  const r = '/scim/v2/:ws'

  app.get(
    `${r}/ServiceProviderConfig`,
    responde((c) => {
      autentica(c)
      return scim(c, {
        schemas: ['urn:ietf:params:scim:schemas:core:2.0:ServiceProviderConfig'],
        patch: { supported: true },
        bulk: { supported: false, maxOperations: 0, maxPayloadSize: 0 },
        filter: { supported: true, maxResults: 200 },
        changePassword: { supported: false },
        sort: { supported: false },
        etag: { supported: false },
        authenticationSchemes: [
          { type: 'oauthbearertoken', name: 'Bearer', description: 'Token do workspace' },
        ],
      })
    }),
  )

  app.get(
    `${r}/Users`,
    responde((c) => {
      const ws = autentica(c)
      const f = filtroEq(c.req.query('filter'))
      let pessoas = db.membros(ws.id).flatMap((m) => {
        const p = db.pessoa(m.id)
        return p ? [{ p, m }] : []
      })
      if (f) {
        if (f.atributo === 'username' || f.atributo === 'emails.value' || f.atributo === 'emails') {
          // quem saiu também aparece na busca por e-mail, para o provedor reativar em vez de duplicar
          const p = db.pessoaPorEmail(f.valor.toLowerCase())
          pessoas = p ? [{ p: db.pessoa(p.id) as Pessoa, m: db.membro(ws.id, p.id) as MembroEquipe }] : []
          if (p && !pessoas[0]?.m && !db.eventos(ws.id, 1, { dado: ['pessoaId', p.id] }).length) pessoas = []
        } else if (f.atributo === 'id') pessoas = pessoas.filter((x) => x.p.id === f.valor)
        else throw new ErroScim(400, `Filtro por ${f.atributo} não é aceito.`, 'invalidFilter')
      }
      return scim(
        c,
        lista(
          c,
          pessoas.map(({ p, m }) => usuario(ws.id, p, m)),
        ),
      )
    }),
  )

  app.get(
    `${r}/Users/:id`,
    responde((c) => {
      const ws = autentica(c)
      const p = pessoaDoWs(ws.id, c.req.param('id') ?? '')
      return scim(c, usuario(ws.id, p, db.membro(ws.id, p.id)))
    }),
  )

  app.post(
    `${r}/Users`,
    responde(async (c) => {
      const ws = autentica(c)
      const b = await corpoDe(c)
      const email = emailDe(b)
      const existente = db.pessoaPorEmail(email)
      if (existente && db.membro(ws.id, existente.id))
        throw new ErroScim(409, 'Essa pessoa já está no time.', 'uniqueness')
      // quem vem do provedor não tem senha que funcione aqui: entra pelo SSO
      const p = existente
        ? (db.pessoa(existente.id) as Pessoa)
        : db.criaPessoa(email, nomeDe(b, email), await hashSenha(aleatorio(32)))
      // conta criada por este provedor: o SSO dele entra nela sem a pessoa ligar (#688)
      if (!existente) db.ligaSso(ws.id, p.id, { origem: '', sujeito: '', dona: true })
      if (b.active !== false) ativa(ws.id, p)
      return scim(c, usuario(ws.id, p, db.membro(ws.id, p.id)), 201)
    }),
  )

  app.put(
    `${r}/Users/:id`,
    responde(async (c) => {
      const ws = autentica(c)
      const p = pessoaDoWs(ws.id, c.req.param('id') ?? '')
      const b = await corpoDe(c)
      if (b.active === false) desativa(ws.id, p)
      else ativa(ws.id, p)
      return scim(c, usuario(ws.id, p, db.membro(ws.id, p.id)))
    }),
  )

  app.patch(
    `${r}/Users/:id`,
    responde(async (c) => {
      const ws = autentica(c)
      const p = pessoaDoWs(ws.id, c.req.param('id') ?? '')
      const b = await corpoDe(c)
      if (!(b.schemas as string[] | undefined)?.includes(PATCH))
        throw new ErroScim(400, 'Esperava um PatchOp.', 'invalidSyntax')
      for (const op of (b.Operations ?? []) as Json[]) {
        const tipo = String(op.op ?? '').toLowerCase()
        if (tipo !== 'replace' && tipo !== 'add') continue
        const caminho = String(op.path ?? '').toLowerCase()
        // Entra manda {path:"active", value:"False"}; Okta manda {value:{active:false}}
        const valor = caminho === 'active' ? op.value : (op.value as Json | undefined)?.active
        if (valor === undefined) continue
        const ligado = valor === true || String(valor).toLowerCase() === 'true'
        if (ligado) ativa(ws.id, p)
        else desativa(ws.id, p)
      }
      return scim(c, usuario(ws.id, p, db.membro(ws.id, p.id)))
    }),
  )

  app.delete(
    `${r}/Users/:id`,
    responde((c) => {
      const ws = autentica(c)
      const p = pessoaDoWs(ws.id, c.req.param('id') ?? '')
      desativa(ws.id, p)
      return c.body(null, 204)
    }),
  )

  // ---- grupos = setores

  const mudaMembros = (ws: Id, setorId: Id, ids: Id[], entra: boolean) => {
    for (const id of ids) {
      const m = db.membro(ws, id)
      if (!m) continue
      const setores = entra ? [...new Set([...m.setores, setorId])] : m.setores.filter((x) => x !== setorId)
      db.mudaVisaoDoMembro(ws, id, { setores })
    }
    avisa(ws, { tipo: 'membros' })
  }
  const idsDe = (v: unknown) =>
    Array.isArray(v) ? (v as Json[]).map((x) => String(x.value ?? '')).filter(Boolean) : []

  const setorDoWs = (ws: Id, id: string) => {
    const s = db.setores(ws).find((x) => x.id === id)
    if (!s) throw new ErroScim(404, 'Grupo não encontrado.')
    return s
  }

  app.get(
    `${r}/Groups`,
    responde((c) => {
      const ws = autentica(c)
      const f = filtroEq(c.req.query('filter'))
      let setores = db.setores(ws.id)
      if (f?.atributo === 'displayname') setores = setores.filter((s) => s.nome === f.valor)
      else if (f?.atributo === 'id') setores = setores.filter((s) => s.id === f.valor)
      else if (f) throw new ErroScim(400, `Filtro por ${f.atributo} não é aceito.`, 'invalidFilter')
      return scim(
        c,
        lista(
          c,
          setores.map((s) => grupo(ws.id, s)),
        ),
      )
    }),
  )

  app.get(
    `${r}/Groups/:id`,
    responde((c) => {
      const ws = autentica(c)
      return scim(c, grupo(ws.id, setorDoWs(ws.id, c.req.param('id') ?? '')))
    }),
  )

  app.post(
    `${r}/Groups`,
    responde(async (c) => {
      const ws = autentica(c)
      const b = await corpoDe(c)
      const nome = String(b.displayName ?? '')
        .trim()
        .slice(0, 80)
      if (!nome) throw new ErroScim(400, 'displayName é obrigatório.', 'invalidValue')
      const s = db.setores(ws.id).find((x) => x.nome === nome) ?? db.criaSetor(ws.id, { nome, cor: 'bleu' })
      mudaMembros(ws.id, s.id, idsDe(b.members), true)
      registra(ws.id, 'setor.criado', `grupo ${nome}`, { setorId: s.id })
      return scim(c, grupo(ws.id, s), 201)
    }),
  )

  app.patch(
    `${r}/Groups/:id`,
    responde(async (c) => {
      const ws = autentica(c)
      const s = setorDoWs(ws.id, c.req.param('id') ?? '')
      const b = await corpoDe(c)
      for (const op of (b.Operations ?? []) as Json[]) {
        const tipo = String(op.op ?? '').toLowerCase()
        const caminho = String(op.path ?? '')
        // remove com filtro no caminho: members[value eq "id"]
        const alvo = caminho.match(/^members\[value eq "([^"]+)"\]$/i)?.[1]
        if (tipo === 'add' && /^members$/i.test(caminho)) mudaMembros(ws.id, s.id, idsDe(op.value), true)
        else if (tipo === 'remove' && alvo) mudaMembros(ws.id, s.id, [alvo], false)
        else if (tipo === 'remove' && /^members$/i.test(caminho))
          mudaMembros(ws.id, s.id, idsDe(op.value), false)
        else if (tipo === 'replace' && /^members$/i.test(caminho)) {
          const atuais = db
            .membros(ws.id)
            .filter((m) => m.setores.includes(s.id))
            .map((m) => m.id)
          mudaMembros(ws.id, s.id, atuais, false)
          mudaMembros(ws.id, s.id, idsDe(op.value), true)
        } else if (tipo === 'replace') {
          const nome = String(
            (caminho === 'displayName' ? op.value : (op.value as Json)?.displayName) ?? '',
          ).trim()
          if (nome) db.atualizaSetor(s.id, { nome: nome.slice(0, 80) })
        }
      }
      return scim(c, grupo(ws.id, setorDoWs(ws.id, s.id)))
    }),
  )

  app.delete(
    `${r}/Groups/:id`,
    responde((c) => {
      const ws = autentica(c)
      const s = setorDoWs(ws.id, c.req.param('id') ?? '')
      // o setor fica (agentes e regras moram nele); só deixa de ter as pessoas do provedor
      const atuais = db
        .membros(ws.id)
        .filter((m) => m.setores.includes(s.id))
        .map((m) => m.id)
      mudaMembros(ws.id, s.id, atuais, false)
      registra(
        ws.id,
        'setor.desligado',
        `grupo ${s.nome} apagado no provedor; o setor ficou sem as pessoas`,
        {
          setorId: s.id,
        },
      )
      return c.body(null, 204)
    }),
  )
}

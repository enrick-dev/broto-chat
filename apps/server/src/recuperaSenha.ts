import { createHash, randomBytes } from 'node:crypto'
import type { Banco } from '@broto/db'
import type { Id } from '@broto/tipos'
import type { Context, Env, Hono } from 'hono'
import { z } from 'zod'
import { hashSenha } from './auth'
import type { Enviador } from './email'
import { Limitador, recusaComEspera } from './limite'

/** Quanto vale um link de nova senha. */
export const VALIDADE_LINK_SENHA_MS = 30 * 60_000

const hash = (token: string) => createHash('sha256').update(token).digest('hex')

/**
 * Os links de "esqueci a senha" que estão valendo (#710). Só o hash do token fica guardado, na
 * memória do processo: um link por pessoa (o novo apaga o anterior), vence em 30 min e vale uma
 * vez. Reiniciar o servidor apaga todos, e a pessoa pede outro.
 */
export class PedidosDeSenha {
  private porHash = new Map<string, { pessoaId: Id; ate: number }>()
  private hashDe = new Map<Id, string>()

  constructor(
    private validadeMs = VALIDADE_LINK_SENHA_MS,
    private agora: () => number = Date.now,
    private max = 10_000,
  ) {}

  /** Um token novo para esta pessoa; o anterior deixa de valer. */
  cria(pessoaId: Id): string {
    this.esquece(pessoaId)
    this.poda()
    const token = randomBytes(32).toString('base64url')
    const h = hash(token)
    this.porHash.set(h, { pessoaId, ate: this.agora() + this.validadeMs })
    this.hashDe.set(pessoaId, h)
    return token
  }

  /** Gasta o token: devolve de quem é, uma vez só, ou null (inválido, vencido ou já usado). */
  gasta(token: string): Id | null {
    const h = hash(token)
    const p = this.porHash.get(h)
    if (!p) return null
    this.porHash.delete(h)
    if (this.hashDe.get(p.pessoaId) === h) this.hashDe.delete(p.pessoaId)
    return p.ate > this.agora() ? p.pessoaId : null
  }

  /** Apaga o link desta pessoa (ela trocou a senha por outro caminho). */
  esquece(pessoaId: Id) {
    const h = this.hashDe.get(pessoaId)
    if (h) this.porHash.delete(h)
    this.hashDe.delete(pessoaId)
  }

  get tamanho() {
    return this.porHash.size
  }

  private poda() {
    const agora = this.agora()
    for (const [h, p] of this.porHash)
      if (p.ate <= agora) {
        this.porHash.delete(h)
        if (this.hashDe.get(p.pessoaId) === h) this.hashDe.delete(p.pessoaId)
      }
    // muitos pedidos ao mesmo tempo: os mais antigos saem primeiro
    while (this.porHash.size >= this.max) {
      const [h, p] = this.porHash.entries().next().value as [string, { pessoaId: Id }]
      this.porHash.delete(h)
      if (this.hashDe.get(p.pessoaId) === h) this.hashDe.delete(p.pessoaId)
    }
  }
}

export interface OpcoesSenha<E extends Env> {
  app: Hono<E>
  db: Banco
  enviador: Enviador | null
  publico: string
  pedidos: PedidosDeSenha
  ip: (c: Context) => string
  /** limite de pedidos de link e de tentativas de token, por janela */
  tentativas: number
  janelaMs: number
  /** registra falhas de envio, sem e-mail nem token */
  erro: (texto: string, dados: Record<string, unknown>) => void
}

/** A mesma resposta exista a conta ou não: ninguém descobre quem tem conta por aqui. */
const RESPOSTA_ESQUECI = 'Se esse e-mail tiver conta, chega um link para criar uma senha nova.'

/**
 * Esqueci a senha (#710): o caminho de volta para quem não sabe a senha, como as contas criadas
 * pelo SSO antes do #688, que ganharam uma senha aleatória e agora precisam entrar com senha para
 * ligar o SSO.
 *
 * - `POST /api/conta/esqueci { email }` manda por e-mail um link `…/redefinir-senha#t=<token>`. O
 *   token vai depois do `#`, então nunca chega a log de servidor ou proxy nem ao Referer.
 * - `POST /api/conta/redefinir { token, senha }` troca a senha uma vez e fecha as sessões de
 *   navegador. Não abre sessão: a pessoa entra pelo caminho normal, com o 2FA se tiver.
 */
export function rotasSenha<E extends Env>(o: OpcoesSenha<E>) {
  const porIp = new Limitador(o.tentativas, o.janelaMs)
  const porEmail = new Limitador(3, o.janelaMs)
  const tokenPorIp = new Limitador(o.tentativas, o.janelaMs)

  o.app.post('/api/conta/esqueci', async (c) => {
    const b = z.object({ email: z.string().trim().max(320) }).safeParse(await c.req.json().catch(() => ({})))
    if (!b.success || !b.data.email.includes('@')) return c.json({ erro: 'Digite seu e-mail.' }, 400)
    const ip = o.ip(c)
    const email = b.data.email.toLowerCase()
    const espera = Math.max(porIp.espera(ip), porEmail.espera(email))
    if (espera) return recusaComEspera(c, espera)
    // todo pedido conta: assim ninguém enche a caixa de alguém nem varre e-mails
    porIp.falhou(ip)
    porEmail.falhou(email)
    const p = o.enviador ? o.db.pessoaPorEmail(email) : null
    if (p && o.enviador) {
      const token = o.pedidos.cria(p.id)
      // sem esperar o envio: a resposta leva o mesmo tempo com ou sem conta
      o.enviador({
        para: p.email,
        assunto: 'Sua senha nova no broto.chat',
        texto: [
          `Alguém pediu uma senha nova para a conta ${p.email}.`,
          '',
          'Crie a senha por este link. Ele vale por 30 minutos e uma vez só:',
          `${o.publico}/redefinir-senha#t=${token}`,
          '',
          'Não foi você? Ignore este e-mail. Sua senha continua a mesma.',
        ].join('\n'),
      }).catch((e) => o.erro('esqueci a senha', { erro: (e as Error).message }))
    }
    return c.json({ ok: true, texto: RESPOSTA_ESQUECI, email: Boolean(o.enviador) }, 202)
  })

  o.app.post('/api/conta/redefinir', async (c) => {
    const b = z
      .object({
        token: z.string().min(1).max(200),
        senha: z.string().min(8, 'a senha precisa de pelo menos 8 caracteres').max(200),
      })
      .safeParse(await c.req.json().catch(() => ({})))
    if (!b.success) return c.json({ erro: b.error.issues[0]?.message ?? 'Pedido inválido.' }, 400)
    const ip = o.ip(c)
    const espera = tokenPorIp.espera(ip)
    if (espera) return recusaComEspera(c, espera)
    const pessoaId = o.pedidos.gasta(b.data.token)
    if (!pessoaId || !o.db.pessoa(pessoaId)) {
      tokenPorIp.falhou(ip)
      return c.json({ erro: 'Esse link venceu ou já foi usado. Peça outro.' }, 400)
    }
    o.db.atualizaPessoa(pessoaId, { senhaHash: await hashSenha(b.data.senha) })
    // quem estava dentro com a senha antiga sai de todos os navegadores
    o.db.fechaOutrasSessoes(pessoaId, null)
    return c.json({ ok: true })
  })
}

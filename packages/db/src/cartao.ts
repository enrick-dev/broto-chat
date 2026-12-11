/**
 * Publicar um cartão na Conversa (ADR 0032): valida, grava o cartão com id do servidor, cria a
 * mensagem e deixa o rastro. Cartão inválido vira mensagem de texto com aviso curto, sem conteúdo
 * no rastro. A origem vem de quem chama (o motor), nunca do modelo.
 */
import { type CartaoGravado, type Id, type Mensagem, type OrigemDeCartao, validaCartao } from '@broto/tipos'
import type { Banco } from './index'

export const AVISO_CARTAO_RECUSADO = 'Não consegui montar o cartão. Segue só em texto.'

export function publicaCartao(
  db: Banco,
  d: {
    workspaceId: Id
    conversaId: Id
    threadId?: Id | null
    agenteId: Id
    /** a pessoa dona da conversa, quem pode agir no cartão */
    pessoaId: Id
    bruto: unknown
    origem: OrigemDeCartao
    texto?: string
  },
): { ok: true; cartao: CartaoGravado; mensagem: Mensagem } | { ok: false; mensagem: Mensagem } {
  const v = validaCartao(d.bruto, d.origem)
  if (!v.ok) {
    db.registra({
      workspaceId: d.workspaceId,
      tipo: 'cartao.recusado',
      atorTipo: 'agente',
      atorId: d.agenteId,
      resumo: `Cartão recusado: ${v.motivo}`,
      dados: { conversaId: d.conversaId },
    })
    const mensagem = db.criaMensagem({
      conversaId: d.conversaId,
      threadId: d.threadId ?? null,
      autorTipo: 'agente',
      autorId: d.agenteId,
      texto: [d.texto, AVISO_CARTAO_RECUSADO].filter(Boolean).join('\n'),
    })
    return { ok: false, mensagem }
  }
  const cartao = db.criaCartao({
    workspaceId: d.workspaceId,
    conversaId: d.conversaId,
    pessoaId: d.pessoaId,
    cartao: v.cartao,
  })
  const mensagem = db.criaMensagem({
    conversaId: d.conversaId,
    threadId: d.threadId ?? null,
    autorTipo: 'agente',
    autorId: d.agenteId,
    texto: d.texto ?? v.cartao.titulo,
    partes: [{ tipo: 'cartao', cartaoId: cartao.id, cartao: v.cartao }],
  })
  db.ligaCartaoMensagem(cartao.id, mensagem.id)
  db.registra({
    workspaceId: d.workspaceId,
    tipo: 'cartao.criado',
    atorTipo: 'agente',
    atorId: d.agenteId,
    resumo: `Mostrou um cartão (${v.cartao.tipo})`,
    dados: { cartaoId: cartao.id, conversaId: d.conversaId },
  })
  return { ok: true, cartao: { ...cartao, mensagemId: mensagem.id }, mensagem }
}

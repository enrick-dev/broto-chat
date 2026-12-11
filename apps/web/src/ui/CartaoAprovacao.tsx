import type { Aprovacao } from '@broto/tipos'
import { useEffect, useRef } from 'react'
import { useEstado } from '../store'
import { horaMensagem } from './base'
import { Icone } from './Icone'

/** Pedidos que o usuário viu pendentes nesta sessão: ao decidir, o foco vai para o cartão. */
const vistosPendentes = new Set<string>()
export const lembraPendente = (id: string) => vistosPendentes.add(id)

/** Título do que foi decidido. Pedido do cofre mostra só o nome, nunca o valor. */
function tituloDe(ap: Aprovacao) {
  return ap.ferramenta === 'cofre_pedir' ? `Guardar no cofre: ${String(ap.argumentos.nome ?? '')}` : ap.titulo
}

/** O pedido já decidido, no fio da Conversa: selo, o que era e quem decidiu quando. */
export function CartaoAprovacao({ ap }: { ap: Aprovacao }) {
  const painel = useEstado((e) => e.painel)
  return (
    <VistaAprovacao
      ap={ap}
      agente={painel?.agentes.find((a) => a.id === ap.agenteId)?.nome}
      quem={painel?.membros.find((m) => m.id === ap.decididaPor)?.nome}
    />
  )
}

export function VistaAprovacao({
  ap,
  agente,
  quem: nomeQuem,
}: {
  ap: Aprovacao
  agente?: string | undefined
  quem?: string | undefined
}) {
  const titulo = useRef<HTMLElement>(null)
  useEffect(() => {
    if (vistosPendentes.delete(ap.id)) titulo.current?.focus()
  }, [ap.id])
  if (ap.estado === 'pendente') return null
  const aprovada = ap.estado === 'aprovada'
  const quem = ap.decididaPor ? (nomeQuem ?? 'alguém') : null
  const quando = ap.decididaEm ? horaMensagem(ap.decididaEm) : ''
  const rastro = `${aprovada ? 'Aprovado' : 'Recusado'} ${quem ? `por ${quem}` : 'pela regra do agente'}${quando ? `, ${quando}` : ''}`
  const idTitulo = `apr-t-${ap.id}`
  return (
    <section className={`cartao-aprovacao ${ap.estado}`} aria-labelledby={idTitulo}>
      <div className="cartao-aprovacao-topo">
        <span className="cartao-aprovacao-selo">
          <Icone nome={aprovada ? 'feito' : 'falhou'} tamanho={13} />
          {aprovada ? 'Aprovado' : 'Recusado'}
        </span>
        {agente && <span className="discreto pequeno">pedido de {agente}</span>}
      </div>
      <strong id={idTitulo} ref={titulo} tabIndex={-1} className="cartao-aprovacao-titulo">
        {tituloDe(ap)}
      </strong>
      <p className="cartao-aprovacao-rastro discreto pequeno" role="status">
        {rastro}
      </p>
    </section>
  )
}

import { DELEGACAO_ABERTA, type Delegacao, type EstadoDelegacao } from '@broto/tipos'
import { useEffect, useState } from 'react'
import { api } from '../api'
import { ouveAvisos, useEstado } from '../store'
import { Broto } from './Broto'
import { type Papel, quando } from './base'
import { Icone } from './Icone'

/**
 * Um pedido de um agente a outro, ao vivo: quem pediu, a quem, o estado (como no protocolo A2A)
 * e o prazo. Os cartões compartilham uma lista por workspace, atualizada pelos avisos.
 */

const cache = new Map<string, Delegacao>()
let carregado = ''
const ouvintes = new Set<() => void>()
let ouvindo = false

function liga(ws: string) {
  if (carregado !== ws) {
    carregado = ws
    cache.clear()
    api
      .delegacoes(ws)
      .then((ds) => {
        for (const d of ds) if (!cache.has(d.id)) cache.set(d.id, d)
        for (const f of ouvintes) f()
      })
      .catch(() => {})
  }
  if (ouvindo) return
  ouvindo = true
  ouveAvisos((a) => {
    if (a.tipo !== 'delegacao') return
    cache.set(a.delegacao.id, a.delegacao)
    for (const f of ouvintes) f()
  })
}

export function useDelegacao(id: string) {
  const ws = useEstado((e) => e.ws) as string
  const [, re] = useState(0)
  useEffect(() => {
    liga(ws)
    const f = () => re((n) => n + 1)
    ouvintes.add(f)
    return () => {
      ouvintes.delete(f)
    }
  }, [ws])
  return cache.get(id) ?? null
}

export const ESTADO_DELEGACAO: Record<EstadoDelegacao, { texto: string; papel: Papel }> = {
  enviada: { texto: 'enviado', papel: 'agendado' },
  trabalhando: { texto: 'trabalhando', papel: 'ao-vivo' },
  precisa_info: { texto: 'esperando um ok', papel: 'atencao' },
  concluida: { texto: 'respondeu', papel: 'pronto' },
  falhou: { texto: 'não conseguiu', papel: 'erro' },
  expirou: { texto: 'sem resposta no prazo', papel: 'erro' },
  cancelada: { texto: 'cancelado', papel: 'neutro' },
}

export function CartaoDelegacao({ delegacaoId }: { delegacaoId: string }) {
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const d = useDelegacao(delegacaoId)
  const [erro, setErro] = useState('')
  if (!d) return null
  const de = agentes.find((a) => a.id === d.deAgenteId)
  const para = agentes.find((a) => a.id === d.paraAgenteId)
  const e = ESTADO_DELEGACAO[d.estado]
  const aberta = DELEGACAO_ABERTA.includes(d.estado)
  return (
    <div className={`cartao-delegacao papel-${e.papel}`}>
      <div className="delegacao-quem">
        {de && <Broto cor={de.cor} agenteId={de.id} expressao={de.expressao} tamanho={18} />}
        <Icone nome="direita" tamanho={12} />
        {para && <Broto cor={para.cor} agenteId={para.id} expressao={para.expressao} tamanho={18} />}
      </div>
      <div className="item-textos">
        <span className="delegacao-titulo">
          {de?.nome ?? '?'} pediu a {para?.nome ?? '?'}
          <span className={`delegacao-estado papel-texto-${e.papel}`}>
            {aberta && <span className="ponto-vivo" />}
            {e.texto}
          </span>
        </span>
        <span className="delegacao-pedido">{d.pedido}</span>
        {d.erro && !aberta && <span className="delegacao-erro">{d.erro}</span>}
        {erro && <span className="delegacao-erro">{erro}</span>}
      </div>
      <span className="delegacao-lado discreto pequeno">
        {aberta ? `prazo ${quando(d.prazoEm)}` : quando(d.atualizadoEm)}
        {d.espera && aberta && <span> · {de?.nome} espera</span>}
      </span>
      {aberta && (
        <button
          type="button"
          className="botao-icone"
          aria-label="Cancelar o pedido"
          title="Cancelar o pedido"
          onClick={() => api.cancelaDelegacao(ws, d.id).catch((x) => setErro((x as Error).message))}
        >
          <Icone nome="x" tamanho={13} />
        </button>
      )}
    </div>
  )
}

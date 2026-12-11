import { DELEGACAO_ABERTA, type Delegacao } from '@broto/tipos'
import { useEffect, useMemo, useState } from 'react'
import { api } from '../../api'
import { ouveAvisos, useEstado } from '../../store'
import { Broto } from '../../ui/Broto'
import { quando, Segmentado, Vazio } from '../../ui/base'
import { CartaoDelegacao } from '../../ui/Delegacao'
import { Escolha } from '../../ui/Escolha'

/**
 * Pedidos entre agentes: quem pediu o quê a quem, em que pé está e o que não voltou. Serve para
 * ver gargalos (quem recebe pedidos demais), pedidos que vencem e cadeias longas.
 */
export function Pedidos() {
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const [lista, setLista] = useState<Delegacao[] | null>(null)
  const [filtro, setFiltro] = useState<'abertos' | 'problemas' | 'todos'>('abertos')
  const [agente, setAgente] = useState('')

  useEffect(() => {
    api
      .delegacoes(ws)
      .then(setLista)
      .catch(() => setLista([]))
    return ouveAvisos((a) => {
      if (a.tipo !== 'delegacao') return
      setLista((l) => (l ? [a.delegacao, ...l.filter((x) => x.id !== a.delegacao.id)] : l))
    })
  }, [ws])

  const contas = useMemo(() => {
    const m = new Map<string, { recebe: number; abertos: number; falhas: number; tempo: number[] }>()
    for (const d of lista ?? []) {
      const c = m.get(d.paraAgenteId) ?? { recebe: 0, abertos: 0, falhas: 0, tempo: [] }
      c.recebe++
      if (DELEGACAO_ABERTA.includes(d.estado)) c.abertos++
      if (['falhou', 'expirou'].includes(d.estado)) c.falhas++
      if (d.estado === 'concluida') c.tempo.push(d.atualizadoEm - d.criadoEm)
      m.set(d.paraAgenteId, c)
    }
    return m
  }, [lista])

  if (!painel || !lista) return <p className="discreto">Carregando…</p>
  const visiveis = lista
    .filter((d) =>
      filtro === 'abertos'
        ? DELEGACAO_ABERTA.includes(d.estado)
        : filtro === 'problemas'
          ? ['falhou', 'expirou', 'cancelada'].includes(d.estado)
          : true,
    )
    .filter((d) => !agente || d.deAgenteId === agente || d.paraAgenteId === agente)
  const abertos = lista.filter((d) => DELEGACAO_ABERTA.includes(d.estado)).length
  const problemas = lista.filter((d) => ['falhou', 'expirou'].includes(d.estado)).length
  const concluidos = lista.filter((d) => d.estado === 'concluida')
  const fechados = lista.filter((d) => !DELEGACAO_ABERTA.includes(d.estado)).length
  const taxa = fechados ? Math.round((concluidos.length / fechados) * 100) : null
  const medio = concluidos.length
    ? Math.round(concluidos.reduce((s, d) => s + (d.atualizadoEm - d.criadoEm), 0) / concluidos.length / 1000)
    : 0
  const ranking = [...contas.entries()].sort((a, b) => b[1].recebe - a[1].recebe).slice(0, 6)

  return (
    <div className="pedidos">
      <div className="pedidos-numeros">
        <div>
          <strong>{abertos}</strong>
          <span>em andamento</span>
        </div>
        <div>
          <strong>{taxa === null ? '—' : `${taxa}%`}</strong>
          <span>respondidos</span>
        </div>
        <div>
          <strong>{medio ? (medio < 60 ? `${medio} s` : `${Math.round(medio / 60)} min`) : '—'}</strong>
          <span>tempo médio de resposta</span>
        </div>
        <div className={problemas ? 'alerta' : ''}>
          <strong>{problemas}</strong>
          <span>falharam ou venceram</span>
        </div>
      </div>
      {ranking.length > 0 && (
        <div className="pedidos-ranking">
          <p className="secao-titulo">QUEM MAIS RECEBE PEDIDOS</p>
          <ul>
            {ranking.map(([id, c]) => {
              const a = painel.agentes.find((x) => x.id === id)
              if (!a) return null
              return (
                <li key={id}>
                  <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={18} />
                  <span>{a.nome}</span>
                  <span className="pedidos-barra">
                    <i style={{ width: `${(c.recebe / (ranking[0]?.[1].recebe || 1)) * 100}%` }} />
                  </span>
                  <span className="discreto pequeno">
                    {c.recebe} · {c.abertos} {c.abertos === 1 ? 'aberto' : 'abertos'}
                    {c.falhas ? ` · ${c.falhas} ${c.falhas === 1 ? 'falha' : 'falhas'}` : ''}
                  </span>
                </li>
              )
            })}
          </ul>
        </div>
      )}
      <div className="linha pedidos-filtros">
        <Segmentado
          rotulo="Quais pedidos"
          valor={filtro}
          muda={setFiltro}
          opcoes={[
            { valor: 'abertos', texto: `Em andamento (${abertos})` },
            { valor: 'problemas', texto: 'Com problema' },
            { valor: 'todos', texto: 'Todos' },
          ]}
        />
        <span className="espaco" />
        <Escolha
          rotulo="Agente"
          tamanho="p"
          valor={agente}
          muda={setAgente}
          opcoes={[
            { valor: '', rotulo: 'Todos os agentes' },
            ...painel.agentes.map((a) => ({ valor: a.id, rotulo: a.nome })),
          ]}
        />
      </div>
      {visiveis.length === 0 ? (
        <Vazio
          titulo={filtro === 'abertos' ? 'Nenhum pedido em andamento' : 'Nada por aqui'}
          texto="Quando um agente pede algo a outro, o pedido aparece aqui com o estado, o prazo e a resposta."
          estado="parado"
        />
      ) : (
        <ul className="pedidos-lista">
          {visiveis.map((d) => (
            <li key={d.id}>
              <CartaoDelegacao delegacaoId={d.id} />
              {d.estado === 'concluida' && d.resultado && (
                <details className="pedidos-resposta">
                  <summary>Resposta · {quando(d.atualizadoEm)}</summary>
                  <p>{d.resultado.slice(0, 1200)}</p>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

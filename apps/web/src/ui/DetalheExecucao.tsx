import type { Delegacao, Efeito, EventoEntrada, Execucao } from '@broto/tipos'
import { useEffect, useState } from 'react'
import { api } from '../api'
import { useEstado } from '../store'
import { Etiqueta, hora, quando } from './base'
import { Icone } from './Icone'
import { Modal } from './Modal'

export interface DetalheDaExecucao {
  execucao: Execucao
  eventos: EventoEntrada[]
  efeitos: Efeito[]
  delegacoes: Delegacao[]
  origem: Delegacao | null
}

const ORIGEM: Record<EventoEntrada['tipo'], string> = {
  mensagem: 'Mensagem',
  webhook: 'Webhook',
  rotina: 'Rotina agendada',
  tarefa: 'Tarefa',
  continuar: 'Continuou sozinho',
  refazer: 'Refazer',
}

const EFEITO: Record<Efeito['estado'], { texto: string; papel: 'pronto' | 'erro' | 'atencao' }> = {
  feito: { texto: 'feito', papel: 'pronto' },
  falhou: { texto: 'falhou', papel: 'erro' },
  fazendo: { texto: 'incerto', papel: 'atencao' },
}

/**
 * O traço de uma execução: o que a acordou (os eventos da caixa de entrada), o que ela fez
 * (passos), o que mudou fora dela (efeitos das ferramentas que escrevem), a quem pediu ajuda e
 * quanto custou. É onde se entende "por que o agente fez isso".
 */
export function DetalheExecucao({ id, fecha }: { id: string; fecha: () => void }) {
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes ?? [])
  const [d, setD] = useState<DetalheDaExecucao | null>(null)
  const [erro, setErro] = useState('')
  useEffect(() => {
    api
      .detalheExecucao(ws, id)
      .then(setD)
      .catch((x) => setErro((x as Error).message))
  }, [ws, id])
  const nome = (agenteId: string) => agentes.find((a) => a.id === agenteId)?.nome ?? 'outro agente'
  const e = d?.execucao
  return (
    <Modal
      titulo={e?.titulo || 'Execução'}
      texto={e ? `${quando(e.criadoEm)} · ${e.estado}` : ''}
      fecha={fecha}
      largura="medio"
    >
      {erro && <p className="erro-texto">{erro}</p>}
      {!d || !e ? (
        !erro && <p className="discreto">Carregando…</p>
      ) : (
        <div className="traco">
          <section>
            <h3>Por que rodou</h3>
            {d.origem ? (
              <p>
                <Icone nome="bot" tamanho={14} /> {nome(d.origem.deAgenteId)} pediu: {d.origem.pedido}
              </p>
            ) : d.eventos.length ? (
              <ul className="traco-lista">
                {d.eventos.map((ev) => (
                  <li key={ev.id}>
                    <Etiqueta papel="neutro">{ORIGEM[ev.tipo]}</Etiqueta>
                    <span className="traco-texto">{ev.texto}</span>
                    <span className="discreto pequeno">{hora(ev.criadoEm)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="traco-texto">{e.pedido}</p>
            )}
            {d.eventos.length > 1 && (
              <p className="discreto pequeno">
                {d.eventos.length} eventos chegaram em sequência e viraram uma execução só.
              </p>
            )}
          </section>

          <section>
            <h3>O que fez</h3>
            {e.passos.length ? (
              <ol className="traco-lista">
                {e.passos.map((p, i) => (
                  <li key={`${p.em}-${i}`}>
                    <Icone
                      nome={p.estado === 'feito' ? 'feito' : p.estado === 'falhou' ? 'falhou' : 'relogio'}
                      tamanho={14}
                      className={p.estado === 'falhou' ? 'papel-texto-erro' : ''}
                    />
                    <span className="traco-texto">{p.texto}</span>
                    <span className="discreto pequeno">{hora(p.em)}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="discreto">Respondeu sem usar ferramentas.</p>
            )}
          </section>

          {d.efeitos.length > 0 && (
            <section>
              <h3>O que mudou fora</h3>
              <ul className="traco-lista">
                {d.efeitos.map((ef) => (
                  <li key={ef.id}>
                    <Etiqueta papel={EFEITO[ef.estado].papel}>{EFEITO[ef.estado].texto}</Etiqueta>
                    <code className="traco-ferramenta">{ef.ferramenta}</code>
                    <span className="traco-texto discreto">{ef.resultado.slice(0, 160)}</span>
                  </li>
                ))}
              </ul>
              {d.efeitos.some((ef) => ef.estado === 'fazendo') && (
                <p className="papel-texto-atencao pequeno">
                  "Incerto": a ação começou e o servidor caiu antes de confirmar. Confira antes de repetir.
                </p>
              )}
            </section>
          )}

          {d.delegacoes.length > 0 && (
            <section>
              <h3>Pediu ajuda</h3>
              <ul className="traco-lista">
                {d.delegacoes.map((x) => (
                  <li key={x.id}>
                    <Etiqueta papel="neutro">{x.estado}</Etiqueta>
                    <span className="traco-texto">
                      {nome(x.paraAgenteId)}: {x.pedido}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="traco-rodape">
            <span className="discreto pequeno">
              {(e.tokensEntrada + e.tokensSaida).toLocaleString('pt-BR')} tokens
              {e.tentativas
                ? ` · ${e.tentativas} ${e.tentativas === 1 ? 'nova tentativa' : 'novas tentativas'}`
                : ''}
            </span>
            {e.erro && <span className="erro-texto pequeno">{e.erro}</span>}
          </section>
        </div>
      )}
    </Modal>
  )
}

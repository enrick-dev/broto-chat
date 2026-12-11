import type { Agente as Ag } from '@broto/tipos'
import { useState } from 'react'
import { api, type RotinaD } from '../../api'
import { useEstado } from '../../store'
import { Botao, quando } from '../../ui/base'
import { Icone } from '../../ui/Icone'
import { NovaRotina } from '../Trabalho'

export function RotinasDoAgente({ agente, rotinas }: { agente: Ag; rotinas: RotinaD[] }) {
  const ws = useEstado((e) => e.ws) as string
  const [nova, setNova] = useState(false)
  return (
    <section className="cartao">
      <div className="cartao-topo">
        <h2>Rotinas de {agente.nome}</h2>
        <Botao pequeno icone="mais" onClick={() => setNova(true)}>
          Nova rotina
        </Botao>
      </div>
      {nova && <NovaRotina agenteId={agente.id} fecha={() => setNova(false)} />}
      {rotinas.length === 0 && !nova ? (
        <p className="discreto">Rotinas fazem {agente.nome} trabalhar sozinho, num horário.</p>
      ) : (
        <ul className="lista-execucoes">
          {rotinas.map((r) => (
            <li key={r.id}>
              <Icone nome="relogio" tamanho={16} className="papel-texto-agendado" />
              <span className="item-textos">
                <span className="item-nome">{r.nome}</span>
                <span className="item-sub">
                  {r.descricao}
                  {r.proximaEm && r.ativa ? ` · próxima ${quando(r.proximaEm)}` : ''}
                </span>
              </span>
              <Botao pequeno tipo="fantasma" icone="play" onClick={() => api.rodaRotina(ws, r.id)}>
                Rodar agora
              </Botao>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

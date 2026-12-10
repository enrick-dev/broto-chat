import type { Agente } from '@broto/tipos'
import { useMemo, useState } from 'react'
import { api } from '../api'
import { vai } from '../rota'
import { useEstado } from '../store'
import { Broto } from '../ui/Broto'
import { Botao, COR_HEX, ESTADO_INFO, Etiqueta } from '../ui/base'
import { Icone } from '../ui/Icone'
import { nomeDoModelo } from '../ui/Modelo'

const FILTROS: [string, string, (a: Agente, pendentes: Set<string>) => boolean][] = [
  ['todos', 'Todos', () => true],
  ['trabalhando', 'Trabalhando', (a) => a.estado === 'trabalhando' || a.estado === 'pensando'],
  ['esperando', 'Esperando você', (a, p) => p.has(a.id)],
  ['parados', 'Parados', (a) => a.estado === 'parado' || a.estado === 'respondeu' || a.estado === 'dormindo'],
]

/** O time inteiro em mascotes grandes, como a galeria do Gerenciador Local. */
export function Agentes({ novoAgente }: { novoAgente: () => void }) {
  const painel = useEstado((e) => e.painel)
  const execucoes = useEstado((e) => e.execucoes)
  const [filtro, setFiltro] = useState('todos')
  const pendentes = useMemo(() => new Set(painel?.aprovacoes.map((a) => a.agenteId)), [painel?.aprovacoes])
  if (!painel) return null
  const ws = painel.workspace.id
  const principal = painel.workspace.ajustes.principalId
  const regra = FILTROS.find((f) => f[0] === filtro)?.[2] ?? (() => true)
  const lista = painel.agentes.filter((a) => regra(a, pendentes))

  const conversa = async (a: Agente) => {
    const c =
      painel.conversas.find((x) => x.tipo === 'direta' && x.agenteId === a.id) ??
      (await api.conversaCom(ws, a.id))
    vai(`/w/${ws}/c/${c.id}`)
  }

  return (
    <div className="pagina">
      <header className="pagina-topo">
        <div>
          <h1>Agentes</h1>
          <p className="discreto">
            {painel.agentes.length} no time · cada um com nome, computador, memória e um jeito de trabalhar.
          </p>
        </div>
        <Botao tipo="fantasma" icone="loja" onClick={() => vai(`/w/${ws}/loja`)}>
          Agentes prontos
        </Botao>
        <Botao tipo="principal" icone="mais" onClick={novoAgente}>
          Novo agente
        </Botao>
      </header>
      <div className="filtros margem-baixo">
        {FILTROS.map(([k, t, f]) => {
          const n = painel.agentes.filter((a) => f(a, pendentes)).length
          return (
            <button
              key={k}
              type="button"
              className={`pilula ${filtro === k ? 'sel' : ''}`}
              onClick={() => setFiltro(k)}
            >
              {t} <span className="discreto">{n}</span>
            </button>
          )
        })}
      </div>
      <section className="galeria">
        {lista.map((a) => {
          const info = ESTADO_INFO[a.estado]
          const pend = pendentes.has(a.id)
          const ex = Object.values(execucoes).find((e) => e.agenteId === a.id && e.estado === 'rodando')
          const linha = pend
            ? a.atividade || 'precisa do seu ok'
            : ex?.titulo || (a.estado === 'parado' ? 'disponível' : a.atividade || info.texto)
          return (
            <article
              key={a.id}
              className="galeria-cartao"
              style={{ '--cor-agente': COR_HEX[a.cor] } as never}
            >
              <button
                type="button"
                className="galeria-palco"
                onClick={() => conversa(a)}
                aria-label={`Conversar com ${a.nome}`}
              >
                <Broto
                  cor={a.cor}
                  estado={a.estado}
                  expressao={a.expressao}
                  agenteId={a.id}
                  tamanho={128}
                  seguir
                  interativo
                />
                {principal === a.id && (
                  <span className="galeria-principal" title="Agente principal">
                    <Icone nome="estrela" tamanho={13} /> principal
                  </span>
                )}
              </button>
              <div className="galeria-textos">
                <div className="linha">
                  <strong>{a.nome}</strong>
                  <span className="espaco" />
                  {pend && (
                    <Etiqueta papel="atencao" icone="cadeado">
                      seu ok
                    </Etiqueta>
                  )}
                </div>
                <span className="discreto">{a.funcao || 'Agente'}</span>
                <span className={`galeria-agora papel-texto-${pend ? 'atencao' : info.papel}`}>{linha}</span>
                <span className="galeria-cerebro">
                  <Icone nome="ia" tamanho={12} />
                  {nomeDoModelo(a.provedor, a.modelo)}
                  {a.reserva ? (
                    <span className="discreto">
                      {' '}
                      · reserva {nomeDoModelo(a.reserva.provedor, a.reserva.modelo)}
                    </span>
                  ) : null}
                </span>
              </div>
              <div className="galeria-acoes">
                <Botao pequeno tipo="secundario" icone="conversa" onClick={() => conversa(a)}>
                  Conversar
                </Botao>
                <Botao pequeno tipo="fantasma" onClick={() => vai(`/w/${ws}/a/${a.id}`)}>
                  Perfil
                </Botao>
              </div>
            </article>
          )
        })}
        {filtro === 'todos' && (
          <button type="button" className="galeria-cartao galeria-novo" onClick={novoAgente}>
            <span className="galeria-novo-icone">
              <Icone nome="mais" tamanho={26} />
            </span>
            <strong>Novo agente</strong>
            <span className="discreto">Dê um nome e uma função. Ele já chega sugerindo como ajudar.</span>
          </button>
        )}
      </section>
    </div>
  )
}

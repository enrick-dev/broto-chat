import type { Agente } from '@broto/tipos'
import { useMemo, useState } from 'react'
import { api } from '../api'
import { vai } from '../rota'
import { useEstado } from '../store'
import { Broto } from '../ui/Broto'
import { Botao, COR_HEX, ESTADO_INFO } from '../ui/base'
import { Icone } from '../ui/Icone'
import { DicaTitulo } from '../ui/Pagina'

const FILTROS: [string, string, (a: Agente, pendentes: Set<string>) => boolean][] = [
  ['todos', 'Todos', () => true],
  ['trabalhando', 'Trabalhando', (a) => a.estado === 'trabalhando' || a.estado === 'pensando'],
  ['esperando', 'Esperando você', (a, p) => p.has(a.id)],
  ['parados', 'Parados', (a) => a.estado === 'parado' || a.estado === 'respondeu' || a.estado === 'dormindo'],
]

/** O time inteiro numa grade de Brotos: clicar abre a conversa; a engrenagem, o perfil. */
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
          <h1>
            Agentes
            <DicaTitulo texto="Cada agente tem nome, computador, memória e um jeito de trabalhar. Clique para conversar." />
          </h1>
        </div>
        <Botao tipo="principal" icone="mais" pequeno onClick={novoAgente}>
          Novo agente
        </Botao>
      </header>
      {painel.agentes.length > 4 && (
        <div className="filtros margem-baixo">
          {FILTROS.map(([k, t, f]) => {
            const n = painel.agentes.filter((a) => f(a, pendentes)).length
            if (k !== 'todos' && n === 0) return null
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
      )}
      <section className="galeria compacta">
        {lista.map((a) => {
          const info = ESTADO_INFO[a.estado]
          const pend = pendentes.has(a.id)
          const ex = Object.values(execucoes).find((e) => e.agenteId === a.id && e.estado === 'rodando')
          const linha = a.pausado
            ? 'pausado'
            : pend
              ? a.atividade || 'precisa do seu ok'
              : ex?.titulo || (a.estado === 'parado' ? '' : a.atividade || info.texto)
          return (
            <article
              key={a.id}
              className={`galeria-cartao ${a.pausado ? 'pausado' : ''}`}
              style={{ '--cor-agente': COR_HEX[a.cor] } as never}
            >
              <button
                type="button"
                className="galeria-abre"
                onClick={() => conversa(a)}
                aria-label={`Conversar com ${a.nome}`}
              >
                <span className="galeria-broto">
                  <Broto
                    cor={a.cor}
                    estado={a.pausado ? 'dormindo' : a.estado}
                    expressao={a.expressao}
                    agenteId={a.id}
                    tamanho={72}
                    seguir
                    interativo
                  />
                  {pend && (
                    <span className="selo-atencao">
                      <Icone nome="cadeado" tamanho={10} />
                    </span>
                  )}
                </span>
                <strong className="galeria-nome">
                  {a.nome}
                  {principal === a.id && (
                    <span className="estrela-principal" title="Agente principal">
                      <Icone nome="estrela" tamanho={11} />
                    </span>
                  )}
                </strong>
                <span className="discreto galeria-funcao">{a.funcao || 'Agente'}</span>
                {linha && (
                  <span
                    className={`galeria-agora papel-texto-${a.pausado ? 'neutro' : pend ? 'atencao' : info.papel}`}
                  >
                    {linha}
                  </span>
                )}
              </button>
              <button
                type="button"
                className="galeria-perfil"
                aria-label={`Perfil de ${a.nome}`}
                title="Perfil"
                onClick={() => vai(`/w/${ws}/a/${a.id}`)}
              >
                <Icone nome="ajustes" tamanho={15} />
              </button>
            </article>
          )
        })}
        {filtro === 'todos' && (
          <button type="button" className="galeria-cartao galeria-novo" onClick={novoAgente}>
            <span className="galeria-novo-icone">
              <Icone nome="mais" tamanho={22} />
            </span>
            <strong>Novo agente</strong>
          </button>
        )}
      </section>
    </div>
  )
}

import { type Acesso, type Agente as Ag, acessoEfetivo } from '@broto/tipos'
import { useState } from 'react'
import { vai } from '../../rota'
import { useEstado } from '../../store'
import { Botao, Segmentado } from '../../ui/base'
import { Icone } from '../../ui/Icone'
import { IconeApp } from '../Apps'
import { AutonomiaAgente } from './AutonomiaAgente'
import { Salvar, useSalva } from './comum'

export function AcessoAba({ agente }: { agente: Ag }) {
  const grupos = useEstado((e) => e.painel?.grupos)
  const principalId = useEstado((e) => e.painel?.workspace.ajustes.principalId ?? null)
  const conexoes = useEstado((e) => e.painel?.conexoes) ?? []
  const { salva, estado } = useSalva(agente)
  return (
    <div className="perfil-grade">
      <section className="cartao coluna-larga">
        <div className="cartao-topo">
          <h2>Ferramentas</h2>
          <Salvar {...estado} />
        </div>
        <ul className="lista-acessos">
          {grupos?.map((g) => (
            <li key={g.id}>
              <span className="item-textos">
                <span className="item-nome">{g.nome}</span>
                <span className="item-sub">{g.descricao}</span>
                {g.id === 'comandos' &&
                  agente.acessos.comandos === 'escrever' &&
                  !agente.sempreAprovado.includes('rodar_comando') && (
                    <span className="papel-texto-risco item-sub">
                      <Icone nome="cadeado" tamanho={12} className="inline" /> Cada comando pede aprovação
                    </span>
                  )}
              </span>
              <Segmentado<Acesso>
                rotulo={`Acesso a ${g.nome}`}
                valor={acessoEfetivo(agente, g.id, principalId)}
                opcoes={[
                  { valor: 'nenhum', texto: 'Sem acesso' },
                  { valor: 'ler', texto: 'Ler' },
                  { valor: 'escrever', texto: 'Ler e escrever' },
                ]}
                muda={(v) => salva({ acessos: { ...agente.acessos, [g.id]: v } })}
              />
            </li>
          ))}
        </ul>
        <div className="cartao-topo">
          <h2>Apps</h2>
          <button
            type="button"
            className="link-botao pequeno"
            onClick={() => vai(`/w/${agente.workspaceId}/ajustes/apps`)}
          >
            Conectar app
          </button>
        </div>
        {conexoes.length === 0 ? (
          <p className="discreto">
            Nenhum app conectado ainda. Conecte GitHub, Slack, Notion e outros em Configurações › Apps.
          </p>
        ) : (
          <ul className="lista-acessos">
            {conexoes.map((c) => (
              <li key={c.id}>
                <IconeApp app={c.app} nome={c.nome} tamanho={30} />
                <span className="item-textos">
                  <span className="item-nome">{c.nome}</span>
                  <span className="item-sub">
                    {c.ferramentas.filter((f) => f.soLeitura).length} de leitura ·{' '}
                    {c.ferramentas.filter((f) => !f.soLeitura).length} que mudam algo (pedem ok)
                    {c.estado !== 'ligada'
                      ? ` · ${c.estado === 'desligada' ? 'desligado' : 'precisa de atenção'}`
                      : ''}
                  </span>
                </span>
                <Segmentado<Acesso>
                  rotulo={`Acesso ao ${c.nome}`}
                  valor={agente.acessos[`app:${c.id}`] ?? 'nenhum'}
                  opcoes={[
                    { valor: 'nenhum', texto: 'Sem acesso' },
                    { valor: 'ler', texto: 'Ler' },
                    { valor: 'escrever', texto: 'Ler e mudar' },
                  ]}
                  muda={(v) => salva({ acessos: { ...agente.acessos, [`app:${c.id}`]: v } })}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
      <AutonomiaAgente agente={agente} />
      <div className="coluna">
        <SitesLiberados agente={agente} />
        <section className="cartao">
          <h2>Aprovado sempre</h2>
          {agente.sempreAprovado.length === 0 ? (
            <p className="discreto">Nada. Use “Aprovar sempre” num cartão de aprovação.</p>
          ) : (
            <ul className="lista-simples">
              {agente.sempreAprovado.map((f) => (
                <li key={f}>
                  <Icone nome="ok" tamanho={15} className="papel-texto-pronto" />
                  <code>{f}</code>
                  <span className="espaco" />
                  <button
                    type="button"
                    className="botao-icone"
                    aria-label={`Voltar a pedir aprovação para ${f}`}
                    onClick={() => salva({ sempreAprovado: agente.sempreAprovado.filter((x) => x !== f) })}
                  >
                    <Icone nome="x" tamanho={15} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}

/** Os sites que o navegador e a internet do agente podem abrir; vazio = qualquer um. */
function SitesLiberados({ agente }: { agente: Ag }) {
  const { salva, estado } = useSalva(agente)
  const [novo, setNovo] = useState('')
  const sites = agente.sitesLiberados
  const adiciona = () => {
    const d = novo
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/.*$/, '')
    if (!d) return
    salva({ sitesLiberados: [...new Set([...(sites ?? []), d])] })
    setNovo('')
  }
  return (
    <section className="cartao">
      <div className="cartao-topo">
        <h2>Sites</h2>
        <Salvar {...estado} />
      </div>
      <Segmentado
        rotulo="Que sites pode abrir"
        valor={sites === null ? 'todos' : 'lista'}
        opcoes={[
          { valor: 'todos', texto: 'Qualquer site' },
          { valor: 'lista', texto: 'Só estes' },
        ]}
        muda={(v) => salva({ sitesLiberados: v === 'todos' ? null : (sites ?? []) })}
      />
      {sites !== null && (
        <>
          <ul className="lista-simples">
            {sites.map((d) => (
              <li key={d}>
                <Icone nome="globo" tamanho={15} />
                <span className="item-nome">{d}</span>
                <span className="espaco" />
                <button
                  type="button"
                  className="botao-icone"
                  aria-label={`Tirar ${d}`}
                  onClick={() => salva({ sitesLiberados: sites.filter((x) => x !== d) })}
                >
                  <Icone nome="x" tamanho={15} />
                </button>
              </li>
            ))}
            {sites.length === 0 && <li className="discreto">Nenhum: o agente não abre site nenhum.</li>}
          </ul>
          <form
            className="linha"
            onSubmit={(e) => {
              e.preventDefault()
              adiciona()
            }}
          >
            <input
              value={novo}
              onChange={(e) => setNovo(e.target.value)}
              placeholder="github.com"
              aria-label="Domínio para liberar"
            />
            <Botao pequeno type="submit" disabled={!novo.trim()}>
              Liberar
            </Botao>
          </form>
          <p className="discreto pequeno">Vale para subdomínios (api.github.com entra com github.com).</p>
        </>
      )}
    </section>
  )
}

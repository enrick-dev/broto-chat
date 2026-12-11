import { CATEGORIAS, MODOS, modoEfetivo, nomeModo, type PoliticaWorkspace, PRESETS } from '@broto/tipos'
import { useState } from 'react'
import { api } from '../api'
import { vai } from '../rota'
import { recarrega, useEstado } from '../store'
import { camadasDoAgente, decideCategoria, Efeito, EscolheModo, Regras, Temporario } from '../ui/Autonomia'
import { Broto } from '../ui/Broto'
import { Escolha } from '../ui/Escolha'
import { Linha } from './Conta'

/**
 * Autonomia do workspace: o ponto de partida, o modo, as regras que valem para todos, o teto que
 * setores e agentes respeitam e a visão de como fica cada agente.
 */
export function AutonomiaSecao() {
  const painel = useEstado((e) => e.painel)
  const [erro, setErro] = useState('')
  const [filtro, setFiltro] = useState('')
  if (!painel) return null
  const ws = painel.workspace
  const pol = ws.ajustes.autonomia
  const pode = painel.permissoes.includes('workspace.ajustes')
  const salva = async (p: Partial<PoliticaWorkspace>) => {
    setErro('')
    try {
      await api.ajusta(ws.id, { ajustes: { autonomia: { ...pol, ...p } } })
      await recarrega()
    } catch (x) {
      setErro((x as Error).message)
    }
  }
  const atual = PRESETS.find(
    (p) =>
      p.politica.modo === pol.modo &&
      JSON.stringify([...p.politica.regras].sort((a, b) => a.alvo.localeCompare(b.alvo))) ===
        JSON.stringify([...pol.regras].sort((a, b) => a.alvo.localeCompare(b.alvo))),
  )
  const agentes = painel.agentes
    .filter((a) => !a.arquivado)
    .filter((a) => !filtro || a.setorId === filtro || (filtro === 'sem' && !a.setorId))

  return (
    <>
      {!pode && (
        <p className="discreto">Só quem cuida dos ajustes do workspace muda isto. Você pode ver como está.</p>
      )}
      {erro && (
        <p className="erro-texto" role="alert">
          {erro}
        </p>
      )}
      <section className="grupo-ajustes">
        <h3>Ponto de partida</h3>
        <div className="presets">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`preset ${atual?.id === p.id ? 'sel' : ''}`}
              disabled={!pode}
              onClick={() => salva({ ...p.politica })}
            >
              <span className="preset-nome">{p.nome}</span>
              <span className="preset-desc">{p.descricao}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="grupo-ajustes">
        <h3>Modo do workspace</h3>
        <p className="discreto pequeno">
          A linha de base de todos os agentes. Cada setor e cada agente pode ter o seu, até o teto abaixo.
        </p>
        <EscolheModo valor={pol.modo} desativado={!pode} muda={(m) => m && salva({ modo: m })} />
        <Temporario politica={pol} desativado={!pode} muda={(p) => salva({ temporario: p.temporario })} />
      </section>

      <section className="grupo-ajustes">
        <h3>Regras para todo o workspace</h3>
        <p className="discreto pequeno">
          Valem em qualquer modo. “Pede ok” e “Nunca” daqui nenhum setor ou agente desfaz; “Sozinho” pode ser
          apertado por eles.
        </p>
        <Regras politica={pol} desativado={!pode} muda={(p) => salva({ regras: p.regras })} />
      </section>

      <section className="grupo-ajustes">
        <h3>Governança</h3>
        <div className="lista-ajustes">
          <Linha
            titulo="Teto de autonomia"
            texto="O mais livre que um setor ou agente pode ficar. Quem pedir mais fica no teto."
          >
            <Escolha
              rotulo="Teto de autonomia"
              desativado={!pode}
              valor={pol.teto}
              opcoes={MODOS.map((m) => ({ valor: m.id, rotulo: m.nome, sub: m.curto }))}
              muda={(v) => salva({ teto: v })}
            />
          </Linha>
          <Linha
            titulo="Verificador do modo automático"
            texto="Confere cada ação antes de rodar. Ele vê o pedido e a ação, nunca o que uma página ou e-mail disse."
          >
            <Escolha
              rotulo="Verificador do modo automático"
              desativado={!pode}
              valor={pol.verificador ?? 'regras'}
              opcoes={[
                { valor: 'regras', rotulo: 'Regras fixas', sub: 'grátis, igual em todo provedor' },
                {
                  valor: 'modelo',
                  rotulo: 'Regras e o modelo do agente',
                  sub: 'pega mais casos, custa uma chamada',
                },
              ]}
              muda={(v) => salva({ verificador: v })}
            />
          </Linha>
          <Linha
            titulo="Pedido de ok sem resposta"
            texto="Depois desse tempo, vira recusa e o agente segue sem a ação, avisando o que faltou."
          >
            <Escolha
              rotulo="Validade do pedido de ok"
              desativado={!pode}
              valor={pol.expiraEm === null ? 'nunca' : String(pol.expiraEm)}
              opcoes={[
                { valor: 'nunca', rotulo: 'Espera sempre' },
                { valor: '30', rotulo: '30 minutos' },
                { valor: '120', rotulo: '2 horas' },
                { valor: '1440', rotulo: '1 dia' },
                { valor: '4320', rotulo: '3 dias' },
              ]}
              muda={(v) => salva({ expiraEm: v === 'nunca' ? null : Number(v) })}
            />
          </Linha>
        </div>
      </section>

      <section className="grupo-ajustes">
        <div className="linha">
          <h3>Como fica cada agente</h3>
          <span className="espaco" />
          <Escolha
            rotulo="Filtrar por setor"
            tamanho="p"
            valor={filtro}
            opcoes={[
              { valor: '', rotulo: 'Todos os setores' },
              ...painel.setores.map((s) => ({ valor: s.id, rotulo: s.nome })),
              { valor: 'sem', rotulo: 'Sem setor' },
            ]}
            muda={setFiltro}
          />
        </div>
        <table className="tabela-autonomia">
          <thead>
            <tr>
              <th>Agente</th>
              <th>Modo</th>
              <th>Vem de</th>
              {CATEGORIAS.filter((c) => c.sensivel).map((c) => (
                <th key={c.id}>{c.nome}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {agentes.map((a) => {
              const cam = camadasDoAgente(a, ws, painel.setores)
              const m = modoEfetivo(cam)
              return (
                <tr key={a.id}>
                  <td>
                    <button
                      type="button"
                      className="link-agente"
                      onClick={() => vai(`/w/${ws.id}/a/${a.id}/acesso`)}
                    >
                      <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={20} />
                      {a.nome}
                    </button>
                  </td>
                  <td>
                    {nomeModo(m.modo)}
                    {m.limitado && <span className="discreto pequeno"> (teto)</span>}
                  </td>
                  <td className="discreto">
                    {m.origem === 'agente'
                      ? 'próprio'
                      : m.origem === 'setor'
                        ? painel.setores.find((s) => s.id === a.setorId)?.nome
                        : 'workspace'}
                  </td>
                  {CATEGORIAS.filter((c) => c.sensivel).map((c) => {
                    const v = decideCategoria(c.id, cam)
                    return (
                      <td key={c.id} title={v.motivo}>
                        <span className={`ponto-dec ef-${v.decisao}`}>
                          {v.decisao === 'permitir'
                            ? 'sozinho'
                            : v.decisao === 'perguntar'
                              ? 'pede ok'
                              : 'nunca'}
                        </span>
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
        {agentes.length === 0 && <p className="discreto">Nenhum agente aqui.</p>}
      </section>

      <section className="grupo-ajustes">
        <h3>Efeito no workspace</h3>
        <p className="discreto pequeno">Um agente sem setor e sem regras próprias, hoje:</p>
        <Efeito
          camadas={{
            workspace: pol,
            setor: null,
            agente: {
              nome: 'um agente',
              politica: { modo: null, regras: [], temporario: null },
              sempreAprovado: [],
            },
          }}
        />
      </section>
    </>
  )
}

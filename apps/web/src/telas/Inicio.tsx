import { useEffect, useState } from 'react'
import { api, type Inicio as DadosInicio } from '../api'
import { vai } from '../rota'
import { ouveAvisos, useEstado } from '../store'
import { Broto } from '../ui/Broto'
import { Botao, duracao, ESTADO_INFO, Etiqueta, hora, quando, Vazio } from '../ui/base'
import { Icone } from '../ui/Icone'
import { CartaoAprovacao } from '../ui/pecas'
import { pedeVoce } from './Caixa'

/** A hora que a rotina mostra hoje: a da última vez, se já rodou hoje, senão a da próxima. */
const momentoRotina = (r: { ultimaEm: number | null; proximaEm: number | null }) => {
  const hoje = new Date().setHours(0, 0, 0, 0)
  return (r.ultimaEm && r.ultimaEm >= hoje ? r.ultimaEm : r.proximaEm) ?? Number.MAX_SAFE_INTEGER
}

export function Inicio({ novoAgente }: { novoAgente: () => void }) {
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const conta = useEstado((e) => e.conta)
  const execucoes = useEstado((e) => e.execucoes)
  const caixa = useEstado((e) => e.caixa)
  const [dados, setDados] = useState<DadosInicio | null>(null)
  const [pedido, setPedido] = useState('')
  const [para, setPara] = useState<string | null>(null)

  useEffect(() => {
    const carrega = () =>
      api
        .inicio(ws)
        .then(setDados)
        .catch(() => {})
    carrega()
    let espera: ReturnType<typeof setTimeout> | null = null
    const para = ouveAvisos((a) => {
      if (a.tipo === 'execucao' || a.tipo === 'rotina') {
        if (espera) clearTimeout(espera)
        espera = setTimeout(carrega, 400)
      }
    })
    return () => {
      para()
      if (espera) clearTimeout(espera)
    }
  }, [ws])

  if (!painel) return null
  const agentes = painel.agentes
  const principal = agentes.find((a) => a.id === painel.workspace.ajustes.principalId)
  const alvo = agentes.find((a) => a.id === para) ?? principal ?? agentes[0]
  const atalhos = painel.habilidades.filter((x) => !x.agenteId).slice(0, 3)
  // quem espera você aparece em "Precisa de você"; aqui só quem está de fato trabalhando
  const ativas = Object.values(execucoes).filter((e) => e.estado !== 'esperando')
  const nPede = pedeVoce(caixa, painel.aprovacoes.length)
  const primeiro = conta?.pessoa?.nome.split(' ')[0]
  const h = new Date().getHours()
  const saudacao = h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'

  const pede = async (texto = pedido) => {
    if (!texto.trim() || !alvo) return
    const c = painel.conversas.find((x) => x.agenteId === alvo.id) ?? (await api.conversaCom(ws, alvo.id))
    await api.envia(ws, c.id, texto.trim())
    setPedido('')
    vai(`/w/${ws}/c/${c.id}`)
  }

  return (
    <div className="pagina inicio">
      <header className="pagina-topo">
        <div>
          <h1>
            {saudacao}, {primeiro}
          </h1>
          <p className="discreto">
            {nPede > 0 && (
              <>
                <button type="button" className="link-atencao" onClick={() => vai(`/w/${ws}/caixa`)}>
                  {nPede} {nPede === 1 ? 'coisa esperando' : 'coisas esperando'} você
                </button>
                {' · '}
              </>
            )}
            {ativas.filter((e) => e.estado === 'rodando').length} trabalhando agora · {agentes.length} agentes
          </p>
        </div>
        <Botao icone="mais" pequeno onClick={novoAgente}>
          Novo agente
        </Botao>
      </header>

      {alvo && (
        <form
          className="pedido"
          onSubmit={(e) => {
            e.preventDefault()
            pede()
          }}
        >
          <label className="pedido-agente">
            <Broto cor={alvo.cor} estado={alvo.estado} expressao={alvo.expressao} tamanho={22} />
            {alvo.id === principal?.id && (
              <span className="estrela-principal" title="Agente principal">
                <Icone nome="estrela" tamanho={11} />
              </span>
            )}
            <select value={alvo.id} onChange={(e) => setPara(e.target.value)} aria-label="Para qual agente">
              {agentes.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nome}
                </option>
              ))}
            </select>
          </label>
          <input
            value={pedido}
            onChange={(e) => setPedido(e.target.value)}
            placeholder={`Peça algo para ${alvo.nome}`}
            aria-label="Pedido"
          />
          <button type="submit" className="enviar" aria-label="Enviar" disabled={!pedido.trim()}>
            <Icone nome="enviar" tamanho={17} />
          </button>
        </form>
      )}
      {alvo && (
        <div className="filtros pedido-atalhos">
          {principal && alvo.id === principal.id && !atalhos.some((x) => x.nome === 'o-que-ha-de-novo') && (
            <button type="button" className="pilula" onClick={() => pede('O que há de novo?')}>
              <Icone nome="estrela" tamanho={12} /> O que há de novo?
            </button>
          )}
          {atalhos.map((x) => (
            <button
              key={x.id}
              type="button"
              className="pilula"
              onClick={() => pede(`/${x.nome}`)}
              title={x.descricao}
            >
              <Icone nome="raio" tamanho={12} /> {x.titulo}
            </button>
          ))}
        </div>
      )}

      <section className="time-faixa" aria-label="Seu time">
        {agentes.map((a) => {
          const pend = painel.aprovacoes.some((x) => x.agenteId === a.id)
          return (
            <button
              key={a.id}
              type="button"
              className="time-membro"
              onClick={async () => {
                const c =
                  painel.conversas.find((x) => x.agenteId === a.id) ?? (await api.conversaCom(ws, a.id))
                vai(`/w/${ws}/c/${c.id}`)
              }}
              title={`${a.nome} · ${ESTADO_INFO[a.estado].texto}`}
            >
              <span className="time-broto">
                <Broto
                  cor={a.cor}
                  estado={a.estado}
                  expressao={a.expressao}
                  agenteId={a.id}
                  tamanho={70}
                  interativo
                />
                {pend && <span className="time-alerta" />}
              </span>
              <span className="time-nome">{a.nome}</span>
              <span className={`time-estado papel-texto-${pend ? 'atencao' : ESTADO_INFO[a.estado].papel}`}>
                {pend ? 'seu ok' : ESTADO_INFO[a.estado].texto}
              </span>
            </button>
          )
        })}
        <button type="button" className="time-membro time-novo" onClick={novoAgente}>
          <span className="time-broto">
            <Icone nome="mais" tamanho={22} />
          </span>
          <span className="time-nome">Novo</span>
        </button>
      </section>

      <div className="inicio-grade">
        <div className="coluna">
          <section className="cartao">
            <h2>Precisa de você</h2>
            {painel.aprovacoes.length === 0 ? (
              <p className="discreto">Nada esperando. Quando um agente precisar do seu ok, aparece aqui.</p>
            ) : (
              <div className="pilha">
                {painel.aprovacoes.map((a) => (
                  <CartaoAprovacao
                    key={a.id}
                    aprovacao={a}
                    abrir={a.conversaId ? () => vai(`/w/${ws}/c/${a.conversaId}`) : undefined}
                  />
                ))}
              </div>
            )}
          </section>
          <section className="cartao">
            <div className="cartao-topo">
              <h2>Entregas recentes</h2>
              <button type="button" className="link-botao pequeno" onClick={() => vai(`/w/${ws}/biblioteca`)}>
                Ver todas
              </button>
            </div>
            {!dados?.entregas.length ? (
              <p className="discreto">
                O que os agentes produzirem (documentos, relatórios, planilhas) aparece aqui.
              </p>
            ) : (
              <ul className="lista-entregas">
                {dados.entregas.map((e) => {
                  const a = agentes.find((x) => x.id === e.agenteId)
                  return (
                    <li key={e.id}>
                      <span className="entrega-icone">
                        <Icone nome="arquivo" tamanho={18} />
                      </span>
                      <span className="item-textos">
                        <span className="item-nome">{e.titulo}</span>
                        <span className="item-sub">
                          {a?.nome} · {quando(e.criadoEm)} · {e.formato.toUpperCase()}
                        </span>
                      </span>
                      <a
                        className="botao botao-secundario botao-p"
                        href={api.urlEntrega(ws, e.id)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Abrir
                      </a>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </div>
        <div className="coluna">
          <section className="cartao">
            <div className="cartao-topo">
              <h2>Trabalhando agora</h2>
              <button type="button" className="link-botao pequeno" onClick={() => vai(`/w/${ws}/trabalho`)}>
                Ver tudo
              </button>
            </div>
            {ativas.length === 0 ? (
              <p className="discreto">Ninguém trabalhando. Peça algo acima ou crie uma tarefa.</p>
            ) : (
              <ul className="lista-ativas">
                {ativas.map((e) => {
                  const a = agentes.find((x) => x.id === e.agenteId)
                  if (!a) return null
                  const feitos = e.passos.filter((p) => p.estado === 'feito').length
                  return (
                    <li key={e.id}>
                      <div className="linha">
                        <Broto cor={a.cor} estado={a.estado} expressao={a.expressao} tamanho={30} />
                        <span className="item-textos">
                          <span className="item-nome">
                            {a.nome} · {e.titulo}
                          </span>
                          <span
                            className={`item-sub papel-texto-${e.estado === 'esperando' ? 'atencao' : 'ao-vivo'}`}
                          >
                            {e.estado === 'esperando'
                              ? 'esperando você'
                              : e.estado === 'na_fila'
                                ? 'na fila'
                                : ESTADO_INFO[a.estado].texto}{' '}
                            há {duracao(e.criadoEm)}
                            {e.passos.length ? ` · ${feitos} de ${e.passos.length} passos` : ''}
                          </span>
                        </span>
                        {e.estado !== 'esperando' && (
                          <Botao tipo="fantasma" pequeno icone="parar" onClick={() => api.para(ws, e.id)}>
                            Parar
                          </Botao>
                        )}
                      </div>
                      {e.passos.length > 0 && (
                        <div className="progresso" aria-hidden="true">
                          <div style={{ width: `${Math.round((feitos / e.passos.length) * 100)}%` }} />
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
          <section className="cartao">
            <div className="cartao-topo">
              <h2>Rotinas de hoje</h2>
              <button
                type="button"
                className="link-botao pequeno"
                onClick={() => vai(`/w/${ws}/trabalho/rotinas`)}
              >
                Ver todas
              </button>
            </div>
            {!dados?.rotinas.length ? (
              <p className="discreto">
                Nenhuma rotina para hoje. Rotinas fazem um agente trabalhar sozinho num horário.
              </p>
            ) : (
              <ul className="lista-rotinas">
                {[...dados.rotinas]
                  .sort((x, y) => momentoRotina(x) - momentoRotina(y))
                  .map((r) => {
                    const a = agentes.find((x) => x.id === r.agenteId)
                    const feita = r.ultimaEm && r.ultimaEm >= new Date().setHours(0, 0, 0, 0)
                    return (
                      <li key={r.id}>
                        <span className={`hora ${feita ? 'papel-texto-pronto' : 'papel-texto-agendado'}`}>
                          {hora((feita ? r.ultimaEm : r.proximaEm) ?? Date.now())}
                        </span>
                        {a && <Broto cor={a.cor} estado={a.estado} expressao={a.expressao} tamanho={22} />}
                        <span className="item-nome">{r.nome}</span>
                        <span className="espaco" />
                        {feita ? (
                          r.ultimoEstado === 'falhou' ? (
                            <Etiqueta papel="erro">falhou</Etiqueta>
                          ) : (
                            <Etiqueta papel="pronto" icone="ok">
                              feito
                            </Etiqueta>
                          )
                        ) : (
                          <Etiqueta papel="agendado" icone="relogio">
                            agendado
                          </Etiqueta>
                        )}
                      </li>
                    )
                  })}
              </ul>
            )}
          </section>
        </div>
      </div>
      {agentes.length === 0 && (
        <Vazio titulo="Nenhum agente ainda" texto="Crie o primeiro agente do time.">
          <Botao tipo="principal" icone="mais" onClick={novoAgente}>
            Novo agente
          </Botao>
        </Vazio>
      )}
    </div>
  )
}

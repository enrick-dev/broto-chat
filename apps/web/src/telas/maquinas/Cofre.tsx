import type { Agente, Evento, ItemCofre } from '@broto/tipos'
import { type FormEvent, useEffect, useState } from 'react'
import { api } from '../../api'
import { ouveAvisos, useEstado } from '../../store'
import { Broto } from '../../ui/Broto'
import { Botao, Etiqueta, quando } from '../../ui/base'
import { DataEscolha } from '../../ui/Escolha'
import { Icone } from '../../ui/Icone'

/** Configurações › Cofre: logins e chaves que os agentes usam sem ver. */
export function CofreSecao() {
  const painel = useEstado((e) => e.painel)
  const [itens, setItens] = useState<ItemCofre[] | null>(null)
  const [tipo, setTipo] = useState<ItemCofre['tipo'] | null>(null)
  const [nome, setNome] = useState('')
  const [site, setSite] = useState('')
  const [usuario, setUsuario] = useState('')
  const [valor, setValor] = useState('')
  const [descricao, setDescricao] = useState('')
  const [quem, setQuem] = useState<string[] | null>(null)
  const [vence, setVence] = useState('')
  const [aberto, setAberto] = useState<string | null>(null)
  const [erro, setErro] = useState('')
  const ws = painel?.workspace.id ?? ''
  useEffect(() => {
    if (!ws) return
    api
      .cofre(ws)
      .then(setItens)
      .catch(() => setItens([]))
    return ouveAvisos((a) => {
      if (a.tipo !== 'cofre') return
      setItens((l) => {
        const sem = (l ?? []).filter((x) => x.id !== a.item.id)
        return a.removido ? sem : [...sem, a.item].sort((x, y) => x.nome.localeCompare(y.nome))
      })
    })
  }, [ws])
  if (!painel) return null
  const pode = painel.cargo !== 'membro'
  const limpa = () => {
    setTipo(null)
    setNome('')
    setSite('')
    setUsuario('')
    setValor('')
    setDescricao('')
    setQuem(null)
    setVence('')
  }
  const salva = async (e: FormEvent) => {
    e.preventDefault()
    if (!tipo) return
    setErro('')
    try {
      await api.criaItemCofre(ws, {
        tipo,
        nome,
        site,
        usuario,
        valor,
        descricao,
        agentes: quem,
        expiraEm: vence ? new Date(`${vence}T23:59:00`).getTime() : null,
      })
      limpa()
    } catch (x) {
      setErro((x as Error).message)
    }
  }
  const nomeAgentes = (ids: string[] | null) =>
    ids
      ? ids.map((id) => painel.agentes.find((a) => a.id === id)?.nome ?? '?').join(', ')
      : 'todos os agentes'

  return (
    <>
      <header className="ajustes-topo">
        <h2>Cofre</h2>
      </header>
      <p className="discreto pequeno margem-baixo">
        Os agentes usam sem ver: digitam a senha na tela deles ou recebem a chave no terminal.
      </p>
      <section className="grupo-ajustes">
        {itens === null ? (
          <p className="discreto">Abrindo…</p>
        ) : itens.length === 0 ? (
          <p className="discreto margem-baixo">O cofre está vazio.</p>
        ) : (
          <div className="lista-ajustes">
            {itens.map((it) => {
              const vencido = it.expiraEm !== null && it.expiraEm < Date.now()
              const vencePerto = !vencido && it.expiraEm !== null && it.expiraEm < Date.now() + 7 * 86_400_000
              return (
                <div key={it.id} className={`linha-ajuste linha-cofre ${aberto === it.id ? 'aberta' : ''}`}>
                  <button
                    type="button"
                    className="linha-cofre-abre"
                    aria-expanded={aberto === it.id}
                    onClick={() => setAberto(aberto === it.id ? null : it.id)}
                  >
                    <span className="maquina-icone">
                      <Icone nome={it.tipo === 'login' ? 'cadeado' : 'chave'} tamanho={17} />
                    </span>
                    <div className="item-textos">
                      <span className="item-nome">
                        {it.tipo === 'chave' ? <code>{it.nome}</code> : it.nome}
                      </span>
                      <span className="item-sub">
                        {it.tipo === 'login' ? `${it.usuario} · ${it.site}` : it.descricao || 'chave'} ·{' '}
                        {nomeAgentes(it.agentes)}
                        {it.usadoEm ? ` · usado ${quando(it.usadoEm)}` : ' · nunca usado'}
                      </span>
                    </div>
                    {vencido ? (
                      <Etiqueta papel="erro" icone="aviso">
                        venceu
                      </Etiqueta>
                    ) : vencePerto && it.expiraEm ? (
                      <Etiqueta papel="atencao">vence {quando(it.expiraEm)}</Etiqueta>
                    ) : (
                      <span className="valor-escondido">••••••••</span>
                    )}
                    <Icone nome={aberto === it.id ? 'cima' : 'baixo'} tamanho={14} />
                  </button>
                  {aberto === it.id && <DetalheCofre item={it} pode={pode} />}
                </div>
              )
            })}
          </div>
        )}
      </section>
      {pode && (
        <section className="grupo-ajustes">
          {tipo === null ? (
            <div className="linha">
              <Botao icone="cadeado" onClick={() => setTipo('login')}>
                Guardar um login
              </Botao>
              <Botao icone="chave" onClick={() => setTipo('chave')}>
                Guardar uma chave
              </Botao>
            </div>
          ) : (
            <form className="cartao form-cofre" onSubmit={salva}>
              <strong>{tipo === 'login' ? 'Novo login' : 'Nova chave'}</strong>
              <div className="grade-2">
                <label className="campo-painel">
                  <span>{tipo === 'login' ? 'Nome' : 'Nome da variável'}</span>
                  <input
                    value={nome}
                    onChange={(e) =>
                      setNome(
                        tipo === 'chave'
                          ? e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '_')
                          : e.target.value,
                      )
                    }
                    placeholder={tipo === 'login' ? 'GitHub da empresa' : 'GITHUB_TOKEN'}
                    required
                  />
                </label>
                {tipo === 'login' ? (
                  <label className="campo-painel">
                    <span>Site</span>
                    <input
                      value={site}
                      onChange={(e) => setSite(e.target.value)}
                      placeholder="https://github.com"
                      required
                    />
                  </label>
                ) : (
                  <label className="campo-painel">
                    <span>Para que serve</span>
                    <input
                      value={descricao}
                      onChange={(e) => setDescricao(e.target.value)}
                      placeholder="Publicar no npm"
                    />
                  </label>
                )}
                {tipo === 'login' && (
                  <label className="campo-painel">
                    <span>Usuário</span>
                    <input
                      value={usuario}
                      onChange={(e) => setUsuario(e.target.value)}
                      autoComplete="off"
                      required
                    />
                  </label>
                )}
                <label className="campo-painel">
                  <span>{tipo === 'login' ? 'Senha' : 'Valor'}</span>
                  <input
                    type="password"
                    value={valor}
                    onChange={(e) => setValor(e.target.value)}
                    autoComplete="new-password"
                    required
                  />
                </label>
              </div>
              <div className="campo-painel campo-vence">
                <span>Vence em (opcional)</span>
                <DataEscolha rotulo="Vence em" vazio="Não vence" valor={vence} muda={setVence} />
              </div>
              <div className="quem-usa">
                <span className="discreto pequeno">Quem pode usar</span>
                <button
                  type="button"
                  className={`pilula ${quem === null ? 'sel' : ''}`}
                  onClick={() => setQuem(null)}
                >
                  Todos
                </button>
                {painel.agentes.map((a: Agente) => {
                  const sel = quem?.includes(a.id) ?? false
                  return (
                    <button
                      key={a.id}
                      type="button"
                      className={`pilula ${sel ? 'sel' : ''}`}
                      onClick={() =>
                        setQuem((q) => {
                          const atual = q ?? []
                          const novo = sel ? atual.filter((x) => x !== a.id) : [...atual, a.id]
                          return novo.length ? novo : null
                        })
                      }
                    >
                      <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={16} /> {a.nome}
                    </button>
                  )
                })}
              </div>
              {erro && <p className="erro-texto">{erro}</p>}
              <div className="linha">
                <span className="espaco" />
                <Botao tipo="fantasma" onClick={limpa}>
                  Cancelar
                </Botao>
                <Botao tipo="principal" type="submit">
                  Guardar
                </Botao>
              </div>
            </form>
          )}
        </section>
      )}
    </>
  )
}

/**
 * O computador do agente no painel: qual máquina ele usa, a tela ao vivo (assistir ou assumir) e,
 * embaixo, os arquivos.
 */
/** Um item aberto: quem pode usar, trocar o valor, validade e quem usou. */
function DetalheCofre({ item: it, pode }: { item: ItemCofre; pode: boolean }) {
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const membros = useEstado((e) => e.painel?.membros) ?? []
  const [novo, setNovo] = useState('')
  const [historico, setHistorico] = useState<Evento[] | null>(null)
  const [apagar, setApagar] = useState(false)
  const [erro, setErro] = useState('')
  // biome-ignore lint/correctness/useExhaustiveDependencies: recarrega quando o item muda
  useEffect(() => {
    api
      .historicoCofre(ws, it.id)
      .then(setHistorico)
      .catch(() => setHistorico([]))
  }, [ws, it.id, it.atualizadoEm, it.usadoEm])
  const muda = async (d: Parameters<typeof api.mudaItemCofre>[2]) => {
    setErro('')
    try {
      await api.mudaItemCofre(ws, it.id, d)
    } catch (x) {
      setErro((x as Error).message)
    }
  }
  const quem = (e: Evento) =>
    e.atorTipo === 'agente'
      ? (agentes.find((a) => a.id === e.atorId)?.nome ?? 'Agente')
      : (membros.find((m) => m.id === e.atorId)?.nome ?? 'Alguém')
  const dia = (t: number | null) => {
    if (!t) return ''
    const d = new Date(t)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }
  return (
    <div className="cofre-detalhe">
      <div className="quem-usa">
        <span className="discreto pequeno">Quem pode usar</span>
        <button
          type="button"
          disabled={!pode}
          className={`pilula ${it.agentes === null ? 'sel' : ''}`}
          onClick={() => muda({ agentes: null })}
        >
          Todos
        </button>
        {agentes.map((a) => {
          const sel = it.agentes?.includes(a.id) ?? false
          return (
            <button
              key={a.id}
              type="button"
              disabled={!pode}
              className={`pilula ${sel ? 'sel' : ''}`}
              onClick={() => {
                const atual = it.agentes ?? []
                const lista = sel ? atual.filter((x) => x !== a.id) : [...atual, a.id]
                muda({ agentes: lista.length ? lista : null })
              }}
            >
              <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={16} /> {a.nome}
            </button>
          )
        })}
      </div>
      {pode && (
        <div className="linha cofre-campos">
          <form
            className="linha"
            onSubmit={async (e) => {
              e.preventDefault()
              if (!novo) return
              await muda({ valor: novo })
              setNovo('')
            }}
          >
            <input
              type="password"
              autoComplete="new-password"
              value={novo}
              onChange={(e) => setNovo(e.target.value)}
              placeholder={it.tipo === 'login' ? 'Nova senha' : 'Novo valor'}
              aria-label={`Novo valor de ${it.nome}`}
            />
            <Botao pequeno type="submit" disabled={!novo}>
              Trocar
            </Botao>
          </form>
          <span className="linha pequeno">
            Vence em
            <DataEscolha
              rotulo="Data em que vence"
              vazio="Não vence"
              tamanho="p"
              valor={dia(it.expiraEm)}
              muda={(v) => muda({ expiraEm: v ? new Date(`${v}T23:59:00`).getTime() : null })}
            />
          </span>
        </div>
      )}
      {erro && <p className="erro-texto pequeno">{erro}</p>}
      <p className="campo-rotulo">Histórico</p>
      {historico === null ? (
        <p className="discreto pequeno">Carregando…</p>
      ) : historico.length === 0 ? (
        <p className="discreto pequeno">Nada registrado ainda.</p>
      ) : (
        <ul className="historico-rotina">
          {historico.slice(0, 12).map((e) => (
            <li key={e.id}>
              <Icone nome={e.tipo === 'cofre.usado' ? 'chave' : 'historico'} tamanho={14} />
              <span className="item-textos">
                <span className="item-nome">{e.resumo}</span>
                <span className="item-sub">
                  {quem(e)} · {quando(e.criadoEm)}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {pode && (
        <div className="linha">
          <span className="espaco" />
          <Botao
            pequeno
            tipo={apagar ? 'perigo' : 'fantasma'}
            icone="lixo"
            onClick={() => {
              if (!apagar) {
                setApagar(true)
                setTimeout(() => setApagar(false), 3000)
                return
              }
              api.apagaItemCofre(ws, it.id)
            }}
          >
            {apagar ? 'Clique de novo para tirar' : 'Tirar do cofre'}
          </Botao>
        </div>
      )}
    </div>
  )
}

import type { Agente, Evento, ItemCofre, Maquina, OrdemRegistrada, RespostaSaude } from '@broto/tipos'
import { type FormEvent, useCallback, useEffect, useState } from 'react'
import { api, type Nuvens } from '../api'
import { ouveAvisos, useEstado } from '../store'
import { Broto } from '../ui/Broto'
import { Botao, Etiqueta, quando } from '../ui/base'
import { Icone } from '../ui/Icone'
import { TelaAoVivo } from '../ui/TelaAoVivo'

const TIPOS: { tipo: Maquina['tipo']; titulo: string; texto: string; icone: string; emBreve?: boolean }[] = [
  {
    tipo: 'servidor',
    titulo: 'Neste servidor',
    texto: 'Os agentes trabalham no mesmo computador ou VPS onde o broto.chat roda. Nada para instalar.',
    icone: 'computador',
  },
  {
    tipo: 'docker',
    titulo: 'Contêiner Docker',
    texto: 'Uma máquina isolada por contêiner, com tela e navegador. Precisa do Docker neste servidor.',
    icone: 'pilha',
  },
  {
    tipo: 'conectada',
    titulo: 'Conectar outra máquina',
    texto: 'Seu notebook, um servidor da empresa ou uma VPS: rode um comando lá e ela aparece aqui.',
    icone: 'tomada',
  },
  {
    tipo: 'nuvem',
    titulo: 'Na nuvem',
    texto: 'Uma VPS nova na sua conta da DigitalOcean ou da Hetzner, criada e ligada daqui.',
    icone: 'ia',
  },
]

const NOME_TIPO: Record<Maquina['tipo'], string> = {
  servidor: 'neste servidor',
  docker: 'contêiner Docker',
  conectada: 'conectada',
  nuvem: 'nuvem',
}

/** Ponto e texto do estado de uma máquina. */
export function EstadoMaquina({ m }: { m: Maquina }) {
  const papel =
    m.estado === 'ligada'
      ? 'pronto'
      : m.estado === 'erro'
        ? 'erro'
        : m.estado === 'nova'
          ? 'atencao'
          : 'neutro'
  const texto =
    m.estado === 'ligada'
      ? 'ligada'
      : m.estado === 'nova'
        ? m.tipo === 'nuvem'
          ? 'criando a VPS (uns minutos)'
          : 'esperando ligar'
        : m.estado === 'erro'
          ? (m.erro ?? 'com erro')
          : `desligada${m.ultimoSinal ? ` ${quando(m.ultimoSinal)}` : ''}`
  return (
    <span className={`estado-maquina papel-texto-${papel}`}>
      <span className="ponto-selo" /> {texto}
    </span>
  )
}

/** O comando para ligar uma máquina, com copiar. */
function Comando({ comando }: { comando: string }) {
  const [copiado, setCopiado] = useState(false)
  return (
    <div className="comando-maquina">
      <code>{comando}</code>
      <button
        type="button"
        className="botao-icone"
        aria-label="Copiar o comando"
        onClick={() =>
          navigator.clipboard?.writeText(comando).then(() => {
            setCopiado(true)
            setTimeout(() => setCopiado(false), 1400)
          })
        }
      >
        <Icone nome={copiado ? 'ok' : 'copiar'} tamanho={15} />
      </button>
    </div>
  )
}

/** Configurações › Máquinas: onde os agentes trabalham. */
export function MaquinasSecao() {
  const painel = useEstado((e) => e.painel)
  const [nova, setNova] = useState<Maquina['tipo'] | null>(null)
  const [nome, setNome] = useState('')
  const [erro, setErro] = useState('')
  const [comando, setComando] = useState<{ maquinaId: string; comando: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [aberta, setAberta] = useState<string | null>(null)
  if (!painel) return null
  const ws = painel.workspace.id
  const pode = painel.cargo !== 'membro'

  const cria = async (e: FormEvent) => {
    e.preventDefault()
    if (!nova || nova === 'nuvem') return
    setErro('')
    setOcupado(true)
    try {
      const r = await api.criaMaquina(ws, {
        nome: nome || TIPOS.find((t) => t.tipo === nova)?.titulo || 'Máquina',
        tipo: nova,
      })
      if (r.comando) setComando({ maquinaId: r.maquina.id, comando: r.comando })
      setNova(null)
      setNome('')
    } catch (x) {
      setErro((x as Error).message)
    } finally {
      setOcupado(false)
    }
  }

  return (
    <>
      <header className="ajustes-topo">
        <h2>Máquinas</h2>
      </header>
      <p className="discreto pequeno margem-baixo">
        Cada agente pode ter um computador: tela, navegador e terminal. Você assiste ao vivo e assume quando
        quiser.
      </p>

      {comando && (
        <section className="cartao aviso-comando">
          <strong>Rode isto na máquina que vai ligar</strong>
          <p className="discreto">
            Instala o que falta e liga. No Linux, <code>--tela</code> no fim instala a área de trabalho e o
            navegador, e <code>--servico</code> deixa ligada sempre. O token aparece só agora.
          </p>
          <Comando comando={comando.comando} />
          <Botao pequeno tipo="fantasma" onClick={() => setComando(null)}>
            Pronto
          </Botao>
        </section>
      )}

      <section className="grupo-ajustes">
        <h3>Do time</h3>
        {painel.maquinas.length === 0 ? (
          <p className="discreto margem-baixo">
            Nenhuma máquina ainda. Os agentes trabalham só na pasta deles, sem tela.
          </p>
        ) : (
          <div className="lista-ajustes">
            {painel.maquinas.map((m) => {
              const usam = painel.agentes.filter((a) => a.maquinaId === m.id)
              return (
                <div key={m.id} className={`linha-ajuste maquina-linha ${aberta === m.id ? 'aberta' : ''}`}>
                  <span className="maquina-icone">
                    <Icone
                      nome={
                        m.tipo === 'docker'
                          ? 'pilha'
                          : m.tipo === 'conectada'
                            ? 'tomada'
                            : m.tipo === 'nuvem'
                              ? 'ia'
                              : 'computador'
                      }
                      tamanho={18}
                    />
                  </span>
                  <div className="item-textos">
                    <span className="item-nome">
                      {m.nome} <span className="discreto pequeno">· {NOME_TIPO[m.tipo]}</span>
                    </span>
                    <span className="item-sub">
                      <EstadoMaquina m={m} />
                      {m.nuvem && (
                        <>
                          {' '}
                          · {m.nuvem.provedor === 'digitalocean' ? 'DigitalOcean' : 'Hetzner'} ·{' '}
                          {m.nuvem.regiao}
                          {m.nuvem.ip ? ` · ${m.nuvem.ip}` : ''}
                        </>
                      )}
                      {m.sistema && (
                        <>
                          {' '}
                          · {m.sistema.host} · {m.sistema.cpus} CPUs ·{' '}
                          {Math.round(m.sistema.memoriaMb / 1024)} GB
                          {m.sistema.tela ? ' · tela' : ' · sem tela'}
                          {m.sistema.navegador ? ' · navegador' : ''}
                        </>
                      )}
                    </span>
                    {usam.length > 0 && (
                      <span className="maquina-agentes">
                        {usam.map((a) => (
                          <span key={a.id} title={a.nome}>
                            <Broto cor={a.cor} estado={a.estado} expressao={a.expressao} tamanho={20} />
                          </span>
                        ))}
                      </span>
                    )}
                  </div>
                  {pode && (
                    <span className="linha">
                      {m.tipo === 'conectada' && m.estado !== 'ligada' && (
                        <Botao
                          pequeno
                          tipo="fantasma"
                          onClick={async () => {
                            const r = await api.novoTokenMaquina(ws, m.id)
                            setComando({ maquinaId: m.id, comando: r.comando })
                          }}
                        >
                          Novo comando
                        </Botao>
                      )}
                    </span>
                  )}
                  <button
                    type="button"
                    className="botao-icone"
                    aria-label={`Detalhes de ${m.nome}`}
                    aria-expanded={aberta === m.id}
                    title="Saúde, registro e ações"
                    onClick={() => setAberta(aberta === m.id ? null : m.id)}
                  >
                    <Icone nome={aberta === m.id ? 'cima' : 'baixo'} tamanho={15} />
                  </button>
                  {aberta === m.id && <DetalheMaquina maquina={m} pode={pode} />}
                </div>
              )
            })}
          </div>
        )}
      </section>

      {pode && (
        <section className="grupo-ajustes">
          <h3>Adicionar</h3>
          <div className="tipos-maquina">
            {TIPOS.map((t) => (
              <button
                key={t.tipo}
                type="button"
                className={`tipo-maquina ${nova === t.tipo ? 'sel' : ''}`}
                disabled={t.emBreve}
                onClick={() => {
                  setNova(t.tipo)
                  setNome(t.tipo === 'servidor' ? 'Este servidor' : t.tipo === 'docker' ? 'Contêiner' : '')
                }}
              >
                <span className="maquina-icone">
                  <Icone nome={t.icone} tamanho={18} />
                </span>
                <strong>
                  {t.titulo} {t.emBreve && <span className="selo-breve">em breve</span>}
                </strong>
                <span className="discreto pequeno">{t.texto}</span>
              </button>
            ))}
          </div>
          {nova && nova !== 'nuvem' && (
            <form className="linha nova-maquina" onSubmit={cria}>
              <input
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder={nova === 'conectada' ? 'Notebook do Enrick, VPS da empresa…' : 'Nome'}
                aria-label="Nome da máquina"
                maxLength={60}
              />
              <Botao tipo="principal" type="submit" disabled={ocupado}>
                {nova === 'conectada' ? 'Gerar comando' : 'Ligar'}
              </Botao>
            </form>
          )}
          {nova === 'nuvem' && <NovaNaNuvem ws={ws} pronto={() => setNova(null)} />}
          {erro && <p className="erro-texto">{erro}</p>}
        </section>
      )}
    </>
  )
}

/** Barra de uso (carga, memória, disco) com o número ao lado. */
function Medidor({ rotulo, parte, texto }: { rotulo: string; parte: number; texto: string }) {
  const p = Math.max(0, Math.min(100, parte * 100))
  return (
    <div className="medidor">
      <span className="medidor-rotulo">{rotulo}</span>
      <span className={`barra-uso ${p >= 85 ? 'quase' : ''}`} aria-hidden="true">
        <span style={{ width: `${p}%` }} />
      </span>
      <span className="discreto pequeno medidor-texto">{texto}</span>
    </div>
  )
}

const duracaoLonga = (s: number) =>
  s >= 86_400
    ? `${Math.floor(s / 86_400)} d`
    : s >= 3600
      ? `${Math.floor(s / 3600)} h`
      : `${Math.floor(s / 60)} min`

/** Uma máquina aberta: saúde agora, o que os agentes fizeram nela, reiniciar e remover. */
function DetalheMaquina({ maquina: m, pode }: { maquina: Maquina; pode: boolean }) {
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const [saude, setSaude] = useState<RespostaSaude | null>(null)
  const [registro, setRegistro] = useState<{ eventos: Evento[]; ordens: OrdemRegistrada[] } | null>(null)
  const [msg, setMsg] = useState('')
  const [remover, setRemover] = useState(false)
  const ligada = m.estado === 'ligada'
  useEffect(() => {
    let vivo = true
    const carrega = () => {
      if (ligada)
        api
          .saudeMaquina(ws, m.id)
          .then((x) => vivo && setSaude(x))
          .catch(() => {})
      api
        .registroMaquina(ws, m.id)
        .then((x) => vivo && setRegistro(x))
        .catch(() => {})
    }
    carrega()
    const t = setInterval(carrega, 5000)
    return () => {
      vivo = false
      clearInterval(t)
    }
  }, [ws, m.id, ligada])
  const nomeAgente = (id: string | null) => agentes.find((a) => a.id === id)
  return (
    <div className="maquina-detalhe">
      {ligada ? (
        saude ? (
          <div className="medidores">
            <Medidor rotulo="Processador" parte={saude.carga} texto={`${Math.round(saude.carga * 100)}%`} />
            <Medidor
              rotulo="Memória"
              parte={saude.memoriaUsadaMb / saude.memoriaMb}
              texto={`${(saude.memoriaUsadaMb / 1024).toFixed(1)} de ${(saude.memoriaMb / 1024).toFixed(0)} GB`}
            />
            {saude.disco && (
              <Medidor
                rotulo="Disco"
                parte={saude.disco.usadoGb / saude.disco.totalGb}
                texto={`${saude.disco.usadoGb.toFixed(0)} de ${saude.disco.totalGb.toFixed(0)} GB`}
              />
            )}
            <p className="discreto pequeno">
              Ligada há {duracaoLonga(saude.ligadaHa)} · {saude.telas}{' '}
              {saude.telas === 1 ? 'tela aberta' : 'telas abertas'}
            </p>
          </div>
        ) : (
          <p className="discreto pequeno">Lendo a saúde…</p>
        )
      ) : (
        <p className="discreto pequeno">Desligada: a saúde aparece quando ela ligar.</p>
      )}
      <p className="campo-rotulo">O que os agentes fizeram nela</p>
      {!registro ? (
        <p className="discreto pequeno">Carregando…</p>
      ) : registro.ordens.length === 0 ? (
        <p className="discreto pequeno">Nada desde que o servidor ligou.</p>
      ) : (
        <ul className="historico-rotina registro-maquina">
          {registro.ordens.slice(0, 25).map((o) => {
            const a = nomeAgente(o.agenteId)
            return (
              <li key={`${o.em}-${o.resumo}`}>
                {a ? (
                  <Broto cor={a.cor} expressao={a.expressao} tamanho={20} />
                ) : (
                  <Icone nome="computador" tamanho={14} />
                )}
                <span className="item-textos">
                  <span className="item-nome">{o.resumo}</span>
                  <span className={`item-sub ${o.ok ? '' : 'papel-texto-erro'}`}>
                    {a?.nome ?? 'Sistema'} · {quando(o.em)} ·{' '}
                    {o.ms < 1000 ? `${o.ms} ms` : `${(o.ms / 1000).toFixed(1)} s`}
                    {o.ok ? '' : ` · ${o.erro ?? 'falhou'}`}
                  </span>
                </span>
              </li>
            )
          })}
        </ul>
      )}
      {registro && registro.eventos.length > 0 && (
        <>
          <p className="campo-rotulo">Registro</p>
          <ul className="historico-rotina">
            {registro.eventos.slice(0, 10).map((e) => (
              <li key={e.id}>
                <Icone
                  nome={
                    e.tipo === 'maquina.desligou'
                      ? 'falhou'
                      : e.tipo === 'maquina.ligou'
                        ? 'feito'
                        : 'historico'
                  }
                  tamanho={14}
                />
                <span className="item-textos">
                  <span className="item-nome">{e.resumo}</span>
                  <span className="item-sub">{quando(e.criadoEm)}</span>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {msg && <p className="papel-texto-pronto pequeno">{msg}</p>}
      {pode && (
        <div className="linha">
          {ligada && (
            <Botao
              pequeno
              tipo="secundario"
              icone="reiniciar"
              onClick={async () => {
                setMsg('')
                await api.reiniciaMaquina(ws, m.id).catch(() => {})
                setMsg('Reiniciando: telas e navegadores fecham e a máquina volta em alguns segundos.')
              }}
            >
              Reiniciar
            </Botao>
          )}
          <span className="espaco" />
          <Botao
            pequeno
            tipo={remover ? 'perigo' : 'fantasma'}
            icone="lixo"
            onClick={() => {
              if (!remover) {
                setRemover(true)
                setTimeout(() => setRemover(false), 3000)
                return
              }
              api.apagaMaquina(ws, m.id)
            }}
          >
            {remover ? 'Clique de novo: os agentes ficam sem tela' : 'Remover'}
          </Botao>
        </div>
      )}
    </div>
  )
}

/** Criar uma VPS na conta da pessoa: provedor, região, tamanho e a chave da API (vai para o cofre). */
function NovaNaNuvem({ ws, pronto }: { ws: string; pronto: () => void }) {
  const [nuvens, setNuvens] = useState<Nuvens | null>(null)
  const [prov, setProv] = useState('')
  const [regiao, setRegiao] = useState('')
  const [tamanho, setTamanho] = useState('')
  const [nome, setNome] = useState('')
  const [chave, setChave] = useState('')
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const carrega = useCallback(
    () =>
      api
        .nuvens(ws)
        .then((n) => {
          setNuvens(n)
          setProv((p) => p || n.provedores[0]?.id || '')
        })
        .catch((e) => setErro((e as Error).message)),
    [ws],
  )
  useEffect(() => {
    carrega()
  }, [carrega])
  if (!nuvens) return erro ? <p className="erro-texto">{erro}</p> : null
  const p = nuvens.provedores.find((x) => x.id === prov)
  if (!p) return null

  const guardaChave = async () => {
    setErro('')
    setOcupado(true)
    try {
      await api.criaItemCofre(ws, {
        tipo: 'chave',
        nome: p.chave,
        valor: chave.trim(),
        site: '',
        usuario: '',
        descricao: `Chave da API da ${p.nome}, para criar máquinas`,
        agentes: [],
      })
      setChave('')
      await carrega()
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setOcupado(false)
    }
  }
  const cria = async (e: FormEvent) => {
    e.preventDefault()
    setErro('')
    setOcupado(true)
    try {
      await api.criaMaquina(ws, {
        nome: nome.trim() || `VPS na ${p.nome}`,
        tipo: 'nuvem',
        provedor: p.id,
        regiao: regiao || p.regioes[0]?.id || '',
        tamanho: tamanho || p.tamanhos[0]?.id || '',
      })
      pronto()
    } catch (x) {
      setErro((x as Error).message)
    } finally {
      setOcupado(false)
    }
  }
  return (
    <form className="cartao nova-nuvem" onSubmit={cria}>
      <div className="segmentado">
        {nuvens.provedores.map((x) => (
          <button
            key={x.id}
            type="button"
            aria-pressed={x.id === prov}
            className={x.id === prov ? 'sel' : ''}
            onClick={() => {
              setProv(x.id)
              setRegiao('')
              setTamanho('')
            }}
          >
            {x.nome}
          </button>
        ))}
      </div>
      {!nuvens.publico && (
        <p className="nova-nuvem-aviso pequeno">
          Este servidor está num endereço local. A VPS precisa chegar até ele: rode o broto.chat com
          PUBLIC_URL num endereço público (um domínio ou o IP da sua VPS).
        </p>
      )}
      {p.temChave ? (
        <p className="discreto pequeno">
          <Icone nome="cadeado" tamanho={12} /> A chave da {p.nome} está no cofre ({p.chave}).
        </p>
      ) : (
        <div className="nova-nuvem-chave">
          <label className="pequeno" htmlFor="chave-nuvem">
            Chave da API da {p.nome}. Vai para o cofre como <code>{p.chave}</code>, sem agente nenhum com
            acesso.
          </label>
          <div className="linha">
            <input
              id="chave-nuvem"
              type="password"
              autoComplete="off"
              value={chave}
              onChange={(e) => setChave(e.target.value)}
              placeholder={p.id === 'digitalocean' ? 'dop_v1_…' : 'token do projeto'}
            />
            <Botao pequeno disabled={!chave.trim() || ocupado} onClick={guardaChave} icone="cadeado">
              Guardar
            </Botao>
          </div>
        </div>
      )}
      <div className="nova-nuvem-campos">
        <input
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          placeholder={`VPS na ${p.nome}`}
          aria-label="Nome da máquina"
          maxLength={60}
        />
        <select
          value={regiao || p.regioes[0]?.id}
          onChange={(e) => setRegiao(e.target.value)}
          aria-label="Região"
        >
          {p.regioes.map((r) => (
            <option key={r.id} value={r.id}>
              {r.nome}
            </option>
          ))}
        </select>
        <select
          value={tamanho || p.tamanhos[0]?.id}
          onChange={(e) => setTamanho(e.target.value)}
          aria-label="Tamanho"
        >
          {p.tamanhos.map((t) => (
            <option key={t.id} value={t.id}>
              {t.nome}
            </option>
          ))}
        </select>
      </div>
      <div className="linha">
        <span className="discreto pequeno">
          Ubuntu com tela e navegador, cobrada pela {p.nome}. Remover a máquina aqui apaga a VPS.
        </span>
        <span className="espaco" />
        <Botao tipo="principal" type="submit" disabled={ocupado || !p.temChave || !nuvens.publico}>
          {ocupado ? 'Criando…' : 'Criar VPS'}
        </Botao>
      </div>
      {erro && <p className="erro-texto">{erro}</p>}
    </form>
  )
}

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
              <label className="campo-painel campo-vence">
                <span>Vence em (opcional)</span>
                <input type="date" value={vence} onChange={(e) => setVence(e.target.value)} />
              </label>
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
                      <Broto cor={a.cor} expressao={a.expressao} tamanho={16} /> {a.nome}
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
              <Broto cor={a.cor} expressao={a.expressao} tamanho={16} /> {a.nome}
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
          <label className="linha pequeno">
            Vence em
            <input
              type="date"
              value={dia(it.expiraEm)}
              onChange={(e) =>
                muda({ expiraEm: e.target.value ? new Date(`${e.target.value}T23:59:00`).getTime() : null })
              }
              aria-label="Data em que vence"
            />
          </label>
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

export function ComputadorDoAgente({ agente }: { agente: Agente }) {
  const painel = useEstado((e) => e.painel)
  const conta = useEstado((e) => e.conta)
  const tela = useEstado((e) => (agente.maquinaId ? e.telas[`${agente.maquinaId}:${agente.id}`] : undefined))
  const [modo, setModo] = useState<'nada' | 'assistir' | 'assumir'>('assistir')
  const [aviso, setAviso] = useState('')
  const [grande, setGrande] = useState(false)
  if (!painel) return null
  const ws = painel.workspace.id
  const m = painel.maquinas.find((x) => x.id === agente.maquinaId)
  const outraPessoa = tela?.assumidaPor && tela.assumidaPor !== conta?.pessoa?.id
  const nomeDe = (id: string) => painel.membros.find((p) => p.id === id)?.nome ?? 'Alguém'

  return (
    <div className="computador-agente">
      <label className="campo-painel">
        <span>Máquina</span>
        <select
          value={agente.maquinaId ?? ''}
          onChange={(e) => api.mudaAgente(ws, agente.id, { maquinaId: e.target.value || null })}
          disabled={painel.cargo === 'membro'}
        >
          <option value="">Nenhuma: só a pasta no servidor</option>
          {painel.maquinas.map((x) => (
            <option key={x.id} value={x.id}>
              {x.nome} ({x.estado === 'ligada' ? 'ligada' : 'desligada'})
            </option>
          ))}
        </select>
      </label>
      {painel.maquinas.length === 0 && (
        <p className="discreto pequeno">
          Nenhuma máquina no time ainda. Ligue uma em Configurações › Máquinas: neste servidor, num contêiner
          ou num computador seu.
        </p>
      )}

      {m && (
        <>
          <div className="linha computador-topo">
            <EstadoMaquina m={m} />
            <span className="espaco" />
            {tela && tela.assistindo > 0 && (
              <span className="discreto pequeno">{tela.assistindo} assistindo</span>
            )}
          </div>
          {m.estado === 'ligada' && m.sistema?.tela ? (
            <>
              {modo !== 'nada' && !(outraPessoa && modo === 'assumir') ? (
                <TelaAoVivo
                  key={modo}
                  maquinaId={m.id}
                  agenteId={agente.id}
                  assumir={modo === 'assumir'}
                  aoCair={(t) => setAviso(t)}
                />
              ) : (
                <button type="button" className="tela-parada" onClick={() => setModo('assistir')}>
                  <Icone nome="play" tamanho={18} /> Assistir a tela de {agente.nome}
                </button>
              )}
              {outraPessoa && tela?.assumidaPor && (
                <p className="papel-texto-atencao pequeno">
                  {nomeDe(tela.assumidaPor)} está usando a tela agora.
                </p>
              )}
              <div className="linha computador-acoes">
                {modo === 'assumir' ? (
                  <Botao pequeno tipo="principal" icone="desfazer" onClick={() => setModo('assistir')}>
                    Devolver para {agente.nome}
                  </Botao>
                ) : (
                  <Botao
                    pequeno
                    tipo="secundario"
                    icone="lapis"
                    disabled={Boolean(outraPessoa)}
                    onClick={() => {
                      setAviso('')
                      setModo('assumir')
                    }}
                  >
                    Assumir
                  </Botao>
                )}
                {modo !== 'nada' && (
                  <>
                    <Botao pequeno tipo="fantasma" icone="externo" onClick={() => setGrande(true)}>
                      Ampliar
                    </Botao>
                    <Botao pequeno tipo="fantasma" onClick={() => setModo('nada')}>
                      Fechar
                    </Botao>
                  </>
                )}
              </div>
              {grande && modo !== 'nada' && (
                // biome-ignore lint/a11y/noStaticElementInteractions: clicar fora fecha; Esc também
                <div
                  className="fundo-modal"
                  onMouseDown={(e) => e.target === e.currentTarget && setGrande(false)}
                >
                  <div className="tela-grande">
                    <div className="linha tela-grande-topo">
                      <Broto
                        cor={agente.cor}
                        estado={agente.estado}
                        expressao={agente.expressao}
                        tamanho={24}
                      />
                      <strong>Tela de {agente.nome}</strong>
                      <span className="discreto pequeno">
                        {modo === 'assumir' ? '· você está no controle' : '· assistindo'}
                      </span>
                      <span className="espaco" />
                      {modo === 'assumir' ? (
                        <Botao pequeno tipo="principal" icone="desfazer" onClick={() => setModo('assistir')}>
                          Devolver
                        </Botao>
                      ) : (
                        <Botao
                          pequeno
                          icone="lapis"
                          disabled={Boolean(outraPessoa)}
                          onClick={() => setModo('assumir')}
                        >
                          Assumir
                        </Botao>
                      )}
                      <button
                        type="button"
                        className="topo-botao"
                        aria-label="Fechar"
                        onClick={() => setGrande(false)}
                      >
                        <Icone nome="x" tamanho={16} />
                      </button>
                    </div>
                    <TelaAoVivo
                      key={`g${modo}`}
                      maquinaId={m.id}
                      agenteId={agente.id}
                      assumir={modo === 'assumir'}
                    />
                  </div>
                </div>
              )}
              <p className="discreto pequeno">
                {modo === 'assumir'
                  ? `Você está no controle. ${agente.nome} espera até você devolver.`
                  : 'Assistindo: o mouse e o teclado não chegam à máquina.'}
              </p>
              {aviso && <p className="erro-texto pequeno">{aviso}</p>}
            </>
          ) : m.estado === 'ligada' ? (
            <p className="discreto pequeno">
              Esta máquina não tem tela. Para os agentes usarem navegador, instale nela o Xtigervnc, o
              xdotool, o ImageMagick e o Chrome (o contêiner Docker já vem com tudo).
            </p>
          ) : (
            <p className="discreto pequeno">
              A máquina está desligada. Os comandos voltam a rodar nela quando ela ligar.
            </p>
          )}
        </>
      )}
    </div>
  )
}

/** A tela do agente em miniatura, no topo do painel: atualiza sozinha enquanto ele trabalha. */
export function MiniaturaTela({ agente, abre }: { agente: Agente; abre: () => void }) {
  const ws = useEstado((e) => e.ws) as string
  const m = useEstado((e) => e.painel?.maquinas.find((x) => x.id === agente.maquinaId))
  const [n, setN] = useState(0)
  const trabalhando =
    agente.estado === 'trabalhando' || agente.estado === 'pensando' || agente.estado === 'esperando'
  useEffect(() => {
    if (!trabalhando) return
    const t = setInterval(() => setN((x) => x + 1), 3000)
    return () => clearInterval(t)
  }, [trabalhando])
  if (!m || m.estado !== 'ligada' || !m.sistema?.tela) return null
  return (
    <button
      type="button"
      className="miniatura-tela"
      onClick={abre}
      aria-label={`Abrir a tela de ${agente.nome}`}
    >
      <img key={n} src={api.urlFotoTela(ws, m.id, agente.id)} alt="" />
      <span className="miniatura-rotulo">
        {trabalhando && <span className="ponto-vivo" />} Tela de {agente.nome}
      </span>
    </button>
  )
}

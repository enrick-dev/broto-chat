import type { Maquina } from '@broto/tipos'
import { type FormEvent, useState } from 'react'
import { api } from '../api'
import { useEstado } from '../store'
import { Broto } from '../ui/Broto'
import { Botao } from '../ui/base'
import { Icone } from '../ui/Icone'
import { Comando, EstadoMaquina, NOME_TIPO, TIPOS } from './maquinas/comum'
import { DetalheMaquina } from './maquinas/DetalheMaquina'
import { NovaNaNuvem } from './maquinas/NovaNaNuvem'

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
                            <Broto
                              cor={a.cor}
                              agenteId={a.id}
                              estado={a.estado}
                              expressao={a.expressao}
                              tamanho={20}
                            />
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

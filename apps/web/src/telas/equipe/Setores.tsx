import { type Agente, nomeModo, type PoliticaAutonomia, resumoPolitica, type Setor } from '@broto/tipos'
import { corAgente } from '@broto/tokens'
import { type DragEvent, useEffect, useState } from 'react'
import { api, type RotinaD } from '../../api'
import { vai } from '../../rota'
import { ouveAvisos, useEstado } from '../../store'
import { Efeito, EscolheModo, Regras, Temporario } from '../../ui/Autonomia'
import { avisa, avisaErro } from '../../ui/Avisos'
import { Broto } from '../../ui/Broto'
import { Botao } from '../../ui/base'
import { Escolha } from '../../ui/Escolha'
import { AvatarPessoa, MarcaSetor, opcoesAgentesMini, opcoesPessoas } from '../../ui/Gente'
import { Icone } from '../../ui/Icone'
import { Menu } from '../../ui/Menu'
import { Confirma, Modal } from '../../ui/Modal'
import { gerencio, juntaNomes, mudaEmLote } from './comum'
import { EscolheCor, NovoSetor, useCanaisDosAgentes } from './Lista'

const TIPO = 'application/x-broto-setor'

/**
 * Setores: cada área do time com quem cuida (responsável e substituto), o agente supervisor, os
 * agentes, as pessoas, os canais e as rotinas. Avisa o que falta (sem responsável, sem quem cubra).
 */
export function Setores() {
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const mapa = useCanaisDosAgentes()
  const [rotinas, setRotinas] = useState<RotinaD[]>([])
  const [novo, setNovo] = useState(false)
  useEffect(() => {
    const carrega = () =>
      api
        .rotinas(ws)
        .then(setRotinas)
        .catch(() => {})
    carrega()
    return ouveAvisos((a) => {
      if (a.tipo === 'rotina') carrega()
    })
  }, [ws])
  if (!painel) return null
  const organiza = painel.permissoes.includes('equipe.organizar')
  const sem = painel.agentes.filter((a) => !painel.setores.some((s) => s.id === a.setorId))
  return (
    <section className="setores-equipe">
      <div className="setores-barra">
        <p className="discreto">
          Cada setor tem um responsável, um substituto, seus agentes e os canais e rotinas deles.
        </p>
        <span className="espaco" />
        {organiza && (
          <Botao icone="mais" pequeno onClick={() => setNovo(true)}>
            Novo setor
          </Botao>
        )}
      </div>
      {painel.setores.length === 0 ? (
        <div className="setores-vazio">
          <span className="setores-vazio-icone">
            <Icone nome="pilha" tamanho={22} />
          </span>
          <h2>Organize o time por área</h2>
          <p className="discreto">
            {organiza
              ? 'Cada setor tem um responsável, e todo mundo vê quem cuida do quê.'
              : 'Quem organiza a equipe cria os setores, e eles aparecem aqui.'}
          </p>
          {organiza && (
            <Botao tipo="principal" icone="mais" onClick={() => setNovo(true)}>
              Criar o primeiro setor
            </Botao>
          )}
        </div>
      ) : (
        <div className="grade-setores">
          {painel.setores.map((s, i) => (
            <CartaoSetor
              key={s.id}
              setor={s}
              primeiro={i === 0}
              ultimo={i === painel.setores.length - 1}
              canais={mapa?.canais ?? []}
              rotinas={rotinas}
            />
          ))}
          <SemSetor agentes={sem} />
        </div>
      )}
      {novo && <NovoSetor fecha={() => setNovo(false)} />}
    </section>
  )
}

function useSoltaAgente(setorId: string | null) {
  const painel = useEstado((e) => e.painel)
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const [sobre, setSobre] = useState(false)
  return {
    sobre,
    props: {
      onDragOver: (e: DragEvent) => {
        if (!e.dataTransfer.types.includes(TIPO)) return
        e.preventDefault()
        setSobre(true)
      },
      onDragLeave: () => setSobre(false),
      onDrop: (e: DragEvent) => {
        setSobre(false)
        const id = e.dataTransfer.getData(TIPO)
        const a = painel?.agentes.find((x) => x.id === id)
        if (!a || !painel || a.setorId === setorId) return
        e.preventDefault()
        if (!gerencio(painel, eu, a))
          return avisa(`Só quem cuida de ${a.nome} muda o setor dele.`, { erro: true })
        const s = painel.setores.find((x) => x.id === setorId)
        mudaEmLote([a], { setorId }, (n) => (s ? `${n} foi para o setor ${s.nome}.` : `${n} saiu do setor.`))
      },
    },
  }
}

function ChipAgente({ agente: a }: { agente: Agente }) {
  const ws = useEstado((e) => e.ws) as string
  const vivo = a.estado === 'trabalhando' || a.estado === 'pensando'
  return (
    <button
      type="button"
      className={`chip-agente ${a.pausado ? 'pausado' : ''}`}
      draggable
      onDragStart={(e) => e.dataTransfer.setData(TIPO, a.id)}
      onClick={() => vai(`/w/${ws}/a/${a.id}`)}
      data-dica={`${a.nome}${a.funcao ? ` · ${a.funcao}` : ''} · arraste para outro setor`}
    >
      <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={18} />
      {a.nome}
      <span
        className={`ponto-estado ${a.pausado ? 'ponto-neutro' : vivo ? 'ponto-ao-vivo' : 'ponto-pronto'}`}
      />
    </button>
  )
}

function CartaoSetor({
  setor: s,
  primeiro,
  ultimo,
  canais,
  rotinas,
}: {
  setor: Setor
  primeiro: boolean
  ultimo: boolean
  canais: { id: string; nome: string; agentes: string[] }[]
  rotinas: RotinaD[]
}) {
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const solta = useSoltaAgente(s.id)
  const [edita, setEdita] = useState(false)
  const [apaga, setApaga] = useState(false)
  const [todasRotinas, setTodasRotinas] = useState(false)
  const [autonomia, setAutonomia] = useState(false)
  if (!painel) return null
  const organiza = painel.permissoes.includes('equipe.organizar')
  const lidera = s.responsavelId === eu || s.substitutoId === eu
  const posso = organiza || lidera
  const agentes = painel.agentes.filter((a) => a.setorId === s.id)
  const ids = new Set(agentes.map((a) => a.id))
  const pessoas = painel.membros.filter(
    (m) =>
      m.id === s.responsavelId || m.id === s.substitutoId || agentes.some((a) => a.responsavelId === m.id),
  )
  const doSetor = canais.filter((c) => c.agentes.some((id) => ids.has(id)))
  const suas = rotinas.filter((r) => ids.has(r.agenteId) && r.ativa)
  const semSupervisor = s.supervisorId
    ? agentes.filter((a) => a.id !== s.supervisorId && a.respondeA !== s.supervisorId)
    : []

  const muda = async (d: Parameters<typeof api.mudaSetor>[2], texto: string) => {
    const antes = Object.fromEntries(Object.keys(d).map((k) => [k, s[k as keyof Setor]]))
    try {
      await api.mudaSetor(ws, s.id, d)
      avisa(texto, { desfazer: () => api.mudaSetor(ws, s.id, antes).then(() => {}) })
    } catch (e) {
      avisaErro(e)
    }
  }
  const nome = (id: string) => (id === eu ? 'Você' : (painel.membros.find((m) => m.id === id)?.nome ?? '?'))

  const ordena = async (passo: number) => {
    const ids2 = painel.setores.map((x) => x.id)
    const i = ids2.indexOf(s.id)
    ids2.splice(i, 1)
    ids2.splice(i + passo, 0, s.id)
    await api.ordenaSetores(ws, ids2).catch(avisaErro)
  }

  return (
    <article
      className={`cartao-setor ${solta.sobre ? 'alvo-drop' : ''}`}
      {...solta.props}
      style={{ '--cor-setor': corAgente[s.cor] ?? corAgente.violet } as never}
    >
      <header className="cartao-setor-topo">
        <span className="setor-icone">
          <MarcaSetor setor={s} tamanho={12} />
        </span>
        <div className="cartao-setor-titulo">
          <h2>{s.nome}</h2>
          <p className="discreto pequeno">
            {pessoas.length} {pessoas.length === 1 ? 'pessoa' : 'pessoas'} · {agentes.length}{' '}
            {agentes.length === 1 ? 'agente' : 'agentes'}
          </p>
        </div>
        {posso && (
          <Menu
            rotulo={`Opções de ${s.nome}`}
            itens={[
              { rotulo: 'Editar', icone: 'lapis', faz: () => setEdita(true) },
              ...(organiza
                ? [
                    { rotulo: 'Mover para cima', icone: 'cima', desativado: primeiro, faz: () => ordena(-1) },
                    { rotulo: 'Mover para baixo', icone: 'baixo', desativado: ultimo, faz: () => ordena(1) },
                    {
                      rotulo: 'Excluir setor',
                      icone: 'lixo',
                      perigo: true,
                      separa: true,
                      faz: () => setApaga(true),
                    },
                  ]
                : []),
            ]}
          />
        )}
      </header>

      <dl className="cartao-setor-campos">
        <div>
          <dt>Responsável</dt>
          <dd>
            {posso ? (
              <Escolha
                rotulo={`Responsável por ${s.nome}`}
                tamanho="p"
                valor={s.responsavelId ?? ''}
                muda={(v) =>
                  muda(
                    { responsavelId: v || null },
                    v ? `${nome(v)} agora cuida de ${s.nome}.` : `${s.nome} ficou sem responsável.`,
                  )
                }
                opcoes={opcoesPessoas(painel.membros, eu, [{ valor: '', rotulo: 'Ninguém' }])}
              />
            ) : (
              <span>{s.responsavelId ? nome(s.responsavelId) : 'Ninguém'}</span>
            )}
          </dd>
        </div>
        <div>
          <dt>Substituto</dt>
          <dd>
            {posso ? (
              <Escolha
                rotulo={`Substituto em ${s.nome}`}
                tamanho="p"
                valor={s.substitutoId ?? ''}
                muda={(v) =>
                  muda(
                    { substitutoId: v || null },
                    v ? `${nome(v)} cobre ${s.nome} quando precisar.` : `${s.nome} ficou sem substituto.`,
                  )
                }
                opcoes={opcoesPessoas(
                  painel.membros.filter((m) => m.id !== s.responsavelId),
                  eu,
                  [{ valor: '', rotulo: 'Ninguém' }],
                )}
              />
            ) : (
              <span>{s.substitutoId ? nome(s.substitutoId) : 'Ninguém'}</span>
            )}
          </dd>
        </div>
        <div>
          <dt>
            Supervisor
            <span
              className="dica-mini"
              data-dica="Um agente do setor a quem os outros respondem. Só organiza: não dá permissão."
            >
              <Icone nome="ajuda" tamanho={12} />
            </span>
          </dt>
          <dd>
            {posso ? (
              <Escolha
                rotulo={`Supervisor de ${s.nome}`}
                tamanho="p"
                valor={s.supervisorId ?? ''}
                muda={(v) => {
                  const a = painel.agentes.find((x) => x.id === v)
                  muda(
                    { supervisorId: v || null },
                    a
                      ? `${agentes.filter((x) => x.id !== a.id).length} ${agentes.length - 1 === 1 ? 'agente' : 'agentes'} de ${s.nome} agora respondem a ${a.nome}.`
                      : `Os agentes de ${s.nome} não respondem mais a um supervisor.`,
                  )
                }}
                opcoes={opcoesAgentesMini(agentes, [{ valor: '', rotulo: 'Nenhum' }])}
              />
            ) : (
              <span>{painel.agentes.find((a) => a.id === s.supervisorId)?.nome ?? 'Nenhum'}</span>
            )}
          </dd>
        </div>
        <div className="campo-largo">
          <dt>
            Autonomia
            <span
              className="dica-mini"
              data-dica="Quanto os agentes do setor fazem sem pedir ok. Um agente com modo próprio vence o do setor."
            >
              <Icone nome="ajuda" tamanho={12} />
            </span>
          </dt>
          <dd className="linha">
            <span>{resumoPolitica(s.autonomia)}</span>
            {painel.permissoes.includes('autonomia.gerenciar') ? (
              <button type="button" className="link-botao pequeno" onClick={() => setAutonomia(true)}>
                Ajustar
              </button>
            ) : null}
          </dd>
        </div>
        <div className="campo-largo">
          <dt>Agentes</dt>
          <dd className="chips">
            {agentes.length ? (
              agentes.map((a) => <ChipAgente key={a.id} agente={a} />)
            ) : (
              <span className="discreto">Arraste agentes para cá.</span>
            )}
          </dd>
        </div>
        <div className="campo-largo">
          <dt>Pessoas</dt>
          <dd className="chips">
            {pessoas.length ? (
              pessoas.map((m) => (
                <span key={m.id} className="chip-pessoa">
                  <AvatarPessoa nome={m.nome} tamanho={16} /> {m.id === eu ? 'Você' : m.nome}
                </span>
              ))
            ) : (
              <span className="discreto">Ninguém ainda.</span>
            )}
          </dd>
        </div>
        <div className="campo-largo">
          <dt>Canais</dt>
          <dd className="chips">
            {doSetor.length ? (
              doSetor.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className="chip-canal"
                  onClick={() => vai(`/w/${ws}/c/${c.id}`)}
                >
                  # {c.nome}
                </button>
              ))
            ) : (
              <span className="discreto">Os agentes daqui não estão em canais.</span>
            )}
          </dd>
        </div>
        <div className="campo-largo">
          <dt>Rotinas</dt>
          <dd>
            {suas.length ? (
              <ul className="rotinas-setor">
                {(todasRotinas ? suas : suas.slice(0, 3)).map((r) => (
                  <li key={r.id}>
                    <Icone nome="relogio" tamanho={12} /> {r.nome}{' '}
                    <span className="discreto">· {r.descricao}</span>
                  </li>
                ))}
                {suas.length > 3 && (
                  <li>
                    <button
                      type="button"
                      className="link-botao pequeno"
                      onClick={() => setTodasRotinas((v) => !v)}
                    >
                      {todasRotinas
                        ? 'Mostrar menos'
                        : `e mais ${suas.length - 3} ${suas.length - 3 === 1 ? 'rotina' : 'rotinas'}`}
                    </button>
                  </li>
                )}
              </ul>
            ) : (
              <span className="discreto">Nenhuma rotina ativa.</span>
            )}
          </dd>
        </div>
      </dl>

      {(!s.responsavelId || !s.substitutoId || semSupervisor.length > 0) && (
        <footer className="cartao-setor-lacunas">
          {!s.responsavelId && (
            <p>
              <Icone nome="aviso" tamanho={13} /> Sem responsável. Escolha quem cuida deste setor.
            </p>
          )}
          {s.responsavelId && !s.substitutoId && (
            <p>
              <Icone nome="aviso" tamanho={13} /> Sem substituto. Se o responsável sair, ninguém cobre.
            </p>
          )}
          {semSupervisor.length > 0 && (
            <p>
              <Icone nome="aviso" tamanho={13} /> {juntaNomes(semSupervisor.map((a) => a.nome))}{' '}
              {semSupervisor.length === 1 ? 'não responde' : 'não respondem'} ao supervisor.
              {posso && (
                <button
                  type="button"
                  className="link-botao"
                  onClick={() =>
                    mudaEmLote(
                      semSupervisor,
                      { respondeA: s.supervisorId },
                      (n) =>
                        `${n} agora ${semSupervisor.length === 1 ? 'responde' : 'respondem'} ao supervisor.`,
                    )
                  }
                >
                  Aplicar
                </button>
              )}
            </p>
          )}
        </footer>
      )}
      {edita && <EditaSetor setor={s} fecha={() => setEdita(false)} />}
      {autonomia && <AutonomiaSetor setor={s} fecha={() => setAutonomia(false)} />}
      {apaga && (
        <Confirma
          titulo={`Excluir o setor ${s.nome}?`}
          texto={
            <>
              Os agentes dele ({agentes.length}) vão para <strong>Sem setor</strong>. Ninguém perde acesso a
              nada.
            </>
          }
          acao="Excluir setor"
          fecha={() => setApaga(false)}
          confirma={async () => {
            try {
              await api.apagaSetor(ws, s.id)
              avisa(`Setor ${s.nome} excluído.`)
            } catch (e) {
              avisaErro(e)
            }
          }}
        />
      )}
    </article>
  )
}

function SemSetor({ agentes }: { agentes: Agente[] }) {
  const solta = useSoltaAgente(null)
  return (
    <article className={`cartao-setor sem-setor ${solta.sobre ? 'alvo-drop' : ''}`} {...solta.props}>
      <header className="cartao-setor-topo">
        <span className="setor-icone neutro">
          <Icone nome="pessoas" tamanho={14} />
        </span>
        <div className="cartao-setor-titulo">
          <h2>Sem setor</h2>
          <p className="discreto pequeno">
            {agentes.length} {agentes.length === 1 ? 'agente' : 'agentes'}
          </p>
        </div>
      </header>
      {agentes.length ? (
        <div className="chips">
          {agentes.map((a) => (
            <ChipAgente key={a.id} agente={a} />
          ))}
        </div>
      ) : (
        <p className="discreto pequeno">Arraste um agente para um setor para colocá-lo lá.</p>
      )}
    </article>
  )
}

function EditaSetor({ setor: s, fecha }: { setor: Setor; fecha: () => void }) {
  const ws = useEstado((e) => e.ws) as string
  const [nome, setNome] = useState(s.nome)
  const [cor, setCor] = useState(s.cor)
  const [erro, setErro] = useState('')
  const salva = async () => {
    try {
      await api.mudaSetor(ws, s.id, { nome: nome.trim(), cor })
      fecha()
    } catch (e) {
      setErro((e as Error).message)
    }
  }
  return (
    <Modal
      titulo="Editar setor"
      fecha={fecha}
      rodape={
        <>
          {erro && <span className="erro-texto pequeno">{erro}</span>}
          <span className="espaco" />
          <button type="button" className="botao botao-fantasma" onClick={fecha}>
            Cancelar
          </button>
          <button type="button" className="botao botao-principal" onClick={salva} disabled={!nome.trim()}>
            Salvar
          </button>
        </>
      }
    >
      <form
        className="form-setor"
        onSubmit={(e) => {
          e.preventDefault()
          salva()
        }}
      >
        <label className="campo">
          <span className="campo-rotulo">Nome</span>
          <input value={nome} maxLength={40} onChange={(e) => setNome(e.target.value)} required />
        </label>
        <div className="campo">
          <span className="campo-rotulo">Cor</span>
          <EscolheCor cor={cor} muda={setCor} />
        </div>
      </form>
    </Modal>
  )
}

/** Autonomia do setor: o modo (ou herdar do workspace), liberar por um tempo e as regras. */
function AutonomiaSetor({ setor: s, fecha }: { setor: Setor; fecha: () => void }) {
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const [pol, setPol] = useState<PoliticaAutonomia>(s.autonomia)
  const [salvando, setSalvando] = useState(false)
  if (!painel) return null
  const wsPol = painel.workspace.ajustes.autonomia
  const n = painel.agentes.filter((a) => a.setorId === s.id).length
  const salva = async () => {
    setSalvando(true)
    try {
      await api.mudaSetor(ws, s.id, { autonomia: pol })
      avisa(`Autonomia de ${s.nome}: ${resumoPolitica(pol)}.`, {
        desfazer: () => api.mudaSetor(ws, s.id, { autonomia: s.autonomia }).then(() => {}),
      })
      fecha()
    } catch (e) {
      avisaErro(e)
    } finally {
      setSalvando(false)
    }
  }
  return (
    <Modal
      titulo={`Autonomia de ${s.nome}`}
      texto={`Vale para os ${n} ${n === 1 ? 'agente' : 'agentes'} do setor que não têm modo próprio. Teto do workspace: ${nomeModo(wsPol.teto).toLowerCase()}.`}
      largura="largo"
      fecha={fecha}
      rodape={
        <>
          <Botao tipo="fantasma" onClick={fecha}>
            Cancelar
          </Botao>
          <Botao tipo="principal" disabled={salvando} onClick={salva}>
            Salvar
          </Botao>
        </>
      }
    >
      <EscolheModo
        valor={pol.modo}
        herdado={{ modo: wsPol.modo, de: 'do workspace' }}
        teto={wsPol.teto}
        muda={(m) => setPol({ ...pol, modo: m })}
      />
      <Temporario politica={pol} teto={wsPol.teto} muda={setPol} />
      <Regras politica={pol} herdadas={wsPol.regras.map((r) => ({ ...r, de: 'Workspace' }))} muda={setPol} />
      <p className="secao-titulo">EFEITO PARA UM AGENTE DO SETOR</p>
      <Efeito
        compacto
        camadas={{
          workspace: wsPol,
          setor: { nome: s.nome, politica: pol },
          agente: {
            nome: 'agente',
            politica: { modo: null, regras: [], temporario: null },
            sempreAprovado: [],
          },
        }}
      />
    </Modal>
  )
}

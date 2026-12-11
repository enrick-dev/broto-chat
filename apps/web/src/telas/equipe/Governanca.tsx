import { LIMITES_PADRAO, type LimitesPessoa, limiteDe } from '@broto/tipos'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, type UsoEquipe } from '../../api'
import { vai } from '../../rota'
import { ouveAvisos, recarrega, useEstado } from '../../store'
import { avisa, avisaErro } from '../../ui/Avisos'
import { Broto } from '../../ui/Broto'
import { Botao, duracao, Interruptor, Segmentado } from '../../ui/base'
import { Escolha, Numero } from '../../ui/Escolha'
import { AvatarPessoa, cargosDe, dinheiro, MarcaSetor, NOME_CARGO } from '../../ui/Gente'
import { Icone } from '../../ui/Icone'
import { BarraUso } from './Lista'

type Faixa = 'perto' | 'no' | 'sem'

/**
 * Governança e uso: quanto cada pessoa usa dos agentes (pedidos, gasto, agentes mais usados),
 * o que está rodando agora em nome de quem, e os limites do mês por pessoa e por cargo.
 */
export function Governanca() {
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const [aba, setAba] = useState<'uso' | 'limites'>('uso')
  if (!painel) return null
  return (
    <section className="governanca">
      <div className="governanca-barra">
        <p className="discreto">
          Quanto cada pessoa usa dos agentes, e os limites.{' '}
          {painel.permissoes.includes('custos.ver') && (
            <button type="button" className="link-botao" onClick={() => vai(`/w/${ws}/ajustes/uso`)}>
              Uso por agente nas Configurações <Icone nome="direita" tamanho={12} />
            </button>
          )}
        </p>
        <span className="espaco" />
        <Segmentado
          rotulo="Uso ou limites"
          valor={aba}
          muda={setAba}
          opcoes={[
            { valor: 'uso', texto: 'Uso' },
            { valor: 'limites', texto: 'Limites' },
          ]}
        />
      </div>
      {aba === 'uso' ? <UsoPorPessoa irLimites={() => setAba('limites')} /> : <Limites />}
    </section>
  )
}

const nivel = (g: number, l: number | null): Faixa | 'ok' =>
  l === null ? 'ok' : g >= l ? 'no' : g >= l * 0.8 ? 'perto' : 'ok'

function UsoPorPessoa({ irLimites }: { irLimites: () => void }) {
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const [dias, setDias] = useState('0')
  const [cargo, setCargo] = useState('')
  const [agente, setAgente] = useState('')
  const [faixa, setFaixa] = useState<Faixa | null>(null)
  const [uso, setUso] = useState<UsoEquipe | null>(null)
  const [ordem, setOrdem] = useState<'gasto' | 'pedidos' | 'nome'>('gasto')

  const carrega = useCallback(() => api.usoEquipe(ws, Number(dias)).then(setUso).catch(avisaErro), [ws, dias])
  useEffect(() => {
    carrega()
    let t: ReturnType<typeof setTimeout> | undefined
    return ouveAvisos((a) => {
      if (a.tipo !== 'execucao' && a.tipo !== 'membros') return
      clearTimeout(t)
      t = setTimeout(carrega, 800)
    })
  }, [carrega])

  const linhas = useMemo(() => {
    if (!uso || !painel) return []
    return uso.pessoas
      .map((u) => ({ u, m: painel.membros.find((m) => m.id === u.pessoaId) }))
      .filter((x) => !!x.m)
      .filter(({ m }) => !cargo || m?.cargo === cargo || m?.cargos.includes(cargo))
      .filter(
        ({ u }) => !agente || u.agentes.some((a) => a.agenteId === agente) || u.cuidaDe.includes(agente),
      )
      .filter(
        ({ u }) => !faixa || (faixa === 'sem' ? u.pedidos === 0 : nivel(u.gastoMes, u.limite) === faixa),
      )
      .sort((a, b) =>
        ordem === 'nome'
          ? (a.m?.nome ?? '').localeCompare(b.m?.nome ?? '')
          : ordem === 'pedidos'
            ? b.u.pedidos - a.u.pedidos
            : b.u.gasto - a.u.gasto,
      )
  }, [uso, painel, cargo, agente, faixa, ordem])

  if (!painel) return null
  if (!uso) return <p className="discreto carregando-equipe">Somando o uso…</p>

  const conta = (f: Faixa) =>
    uso.pessoas.filter((u) => (f === 'sem' ? u.pedidos === 0 : nivel(u.gastoMes, u.limite) === f)).length
  const total = uso.pessoas.reduce((s, u) => s + u.gasto, 0)
  const mes = new Date().toLocaleDateString('pt-BR', { month: 'long' })
  const periodo = dias === '0' ? mes.charAt(0).toUpperCase() + mes.slice(1) : `Últimos ${dias} dias`
  const nome = (id: string | null) => painel.membros.find((m) => m.id === id)?.nome ?? 'Rotina'
  const temLimite = uso.pessoas.some((u) => u.limite !== null)

  const exporta = () => {
    const cab = [
      'Pessoa',
      'E-mail',
      'Cargos',
      'Pedidos',
      'Gasto (US$)',
      'Gasto do mês (US$)',
      'Limite (US$)',
      'Cuida de',
      'Criou',
    ]
    const corpo = linhas.map(({ u, m }) => [
      m?.nome ?? '',
      m?.email ?? '',
      m ? cargosDe(m, painel.cargosTime) : '',
      u.pedidos,
      u.gasto.toFixed(4),
      u.gastoMes.toFixed(4),
      u.limite ?? '',
      u.cuidaDe.map((id) => painel.agentes.find((a) => a.id === id)?.nome).join(', '),
      u.criou,
    ])
    const csv = [cab, ...corpo]
      .map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n')
    const url = URL.createObjectURL(new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8' }))
    const el = document.createElement('a')
    el.href = url
    el.download = `uso-por-pessoa-${new Date().toISOString().slice(0, 10)}.csv`
    el.click()
    URL.revokeObjectURL(url)
  }

  return (
    <>
      <header className="uso-topo">
        <div>
          <h2>
            Uso por pessoa
            {!uso.todos && <span className="etiqueta papel-neutro">só o seu</span>}
          </h2>
          <p className="discreto pequeno">
            {periodo} · {uso.pessoas.length} {uso.pessoas.length === 1 ? 'pessoa' : 'pessoas'} ·{' '}
            {dinheiro(total)} de IA
          </p>
        </div>
        <span className="espaco" />
        {uso.todos && (
          <Botao icone="download" pequeno onClick={exporta}>
            Exportar CSV
          </Botao>
        )}
      </header>

      <div className="uso-filtros">
        <Escolha
          rotulo="Período"
          tamanho="p"
          valor={dias}
          muda={setDias}
          opcoes={[
            { valor: '0', rotulo: 'Este mês' },
            { valor: '7', rotulo: 'Últimos 7 dias' },
            { valor: '30', rotulo: 'Últimos 30 dias' },
            { valor: '90', rotulo: 'Últimos 90 dias' },
          ]}
        />
        {uso.todos && (
          <>
            <Escolha
              rotulo="Cargo"
              tamanho="p"
              valor={cargo}
              muda={setCargo}
              opcoes={[
                { valor: '', rotulo: 'Cargo: todos' },
                { valor: 'dono', rotulo: 'Donos' },
                { valor: 'admin', rotulo: 'Admins' },
                { valor: 'membro', rotulo: 'Membros' },
                ...painel.cargosTime.map((c) => ({
                  valor: c.id,
                  rotulo: c.nome,
                  marca: <MarcaSetor setor={c} />,
                })),
              ]}
            />
            <Escolha
              rotulo="Agente"
              tamanho="p"
              valor={agente}
              muda={setAgente}
              opcoes={[
                { valor: '', rotulo: 'Agente: todos' },
                ...painel.agentes.map((a) => ({
                  valor: a.id,
                  rotulo: a.nome,
                  marca: <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={16} />,
                })),
              ]}
            />
            {(
              [
                ['perto', 'Perto do limite'],
                ['no', 'No limite'],
                ['sem', 'Sem uso'],
              ] as const
            ).map(([f, t]) => (
              <button
                key={f}
                type="button"
                aria-pressed={faixa === f}
                className={`pilula pilula-${f} ${faixa === f ? 'sel' : ''}`}
                onClick={() => setFaixa((x) => (x === f ? null : f))}
              >
                {t} <span className="pilula-n">{conta(f)}</span>
              </button>
            ))}
          </>
        )}
      </div>

      {!temLimite && painel.permissoes.includes('workspace.ajustes') && (
        <button type="button" className="dica-faixa" onClick={irLimites}>
          <Icone nome="ajuda" tamanho={14} /> Defina um limite por pessoa em <strong>Limites</strong>
        </button>
      )}

      {uso.agora.length > 0 && (
        <section className="uso-agora" aria-label="Rodando agora">
          <h3>
            <span className="ponto-estado ponto-ao-vivo" /> Agora{' '}
            <span className="discreto">{uso.agora.length}</span>
          </h3>
          <ul>
            {uso.agora.slice(0, 6).map((x) => {
              const a = painel.agentes.find((y) => y.id === x.agenteId)
              return (
                <li key={x.id}>
                  <button
                    type="button"
                    onClick={() => x.conversaId && vai(`/w/${ws}/c/${x.conversaId}`)}
                    disabled={!x.conversaId}
                  >
                    {a && (
                      <Broto
                        cor={a.cor}
                        agenteId={a.id}
                        expressao={a.expressao}
                        estado={a.estado}
                        tamanho={18}
                      />
                    )}
                    <strong>
                      {x.pessoaId === eu ? 'Você' : nome(x.pessoaId)} → {a?.nome ?? '?'}
                    </strong>
                    <span className="uso-agora-titulo">{x.titulo}</span>
                    <span className="discreto pequeno">
                      {x.estado === 'esperando'
                        ? 'esperando um ok'
                        : x.estado === 'na_fila'
                          ? 'na fila'
                          : `há ${duracao(x.desde)}`}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      <div className="tabela-equipe tabela-uso">
        <div className="te-cabeca">
          <button type="button" className="te-ordena" onClick={() => setOrdem('nome')}>
            Pessoa {ordem === 'nome' && <Icone nome="baixo" tamanho={11} />}
          </button>
          <span className="te-so-largo">Agora</span>
          <button type="button" className="te-ordena" onClick={() => setOrdem('pedidos')}>
            Pedidos {ordem === 'pedidos' && <Icone nome="baixo" tamanho={11} />}
          </button>
          <span className="te-so-largo">Mais usou</span>
          <button type="button" className="te-ordena" onClick={() => setOrdem('gasto')}>
            {dias === '0' ? 'Uso do mês' : 'Uso no período'}{' '}
            {ordem === 'gasto' && <Icone nome="baixo" tamanho={11} />}
          </button>
          <span className="te-so-largo">Cuida de</span>
          <span className="te-so-largo">Criou</span>
        </div>
        {linhas.length === 0 && <p className="te-vazio">Ninguém com esses filtros.</p>}
        {linhas.map(({ u, m }) => {
          if (!m) return null
          const rodando = uso.agora.find((x) => x.pessoaId === m.id && x.estado === 'rodando')
          const ag = rodando ? painel.agentes.find((a) => a.id === rodando.agenteId) : null
          return (
            <div key={m.id} className="te-linha">
              <span className="te-agente">
                <AvatarPessoa nome={m.nome} tamanho={28} voce={m.id === eu} />
                <span className="te-nomes">
                  <strong>{m.id === eu ? `${m.nome} (você)` : m.nome}</strong>
                  <span className="discreto pequeno">{cargosDe(m, painel.cargosTime)}</span>
                </span>
              </span>
              <span className="te-so-largo te-agora-texto">
                {ag ? (
                  <>
                    Com <strong>{ag.nome}</strong>
                  </>
                ) : (
                  <span className="discreto">—</span>
                )}
              </span>
              <span className="te-num">{u.pedidos.toLocaleString('pt-BR')}</span>
              <span className="te-brotos te-so-largo">
                {u.agentes.length ? (
                  <span
                    className="pilha-brotos"
                    data-dica={u.agentes
                      .map(
                        (x) =>
                          `${painel.agentes.find((a) => a.id === x.agenteId)?.nome ?? '?'}: ${x.pedidos}`,
                      )
                      .join(' · ')}
                  >
                    {u.agentes.slice(0, 4).map((x) => {
                      const a = painel.agentes.find((y) => y.id === x.agenteId)
                      return a ? (
                        <Broto key={a.id} cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={22} />
                      ) : null
                    })}
                  </span>
                ) : (
                  <span className="discreto">—</span>
                )}
              </span>
              <span>
                <BarraUso
                  gasto={dias === '0' ? u.gastoMes : u.gasto}
                  limite={dias === '0' ? u.limite : null}
                />
              </span>
              <span className="te-brotos te-so-largo">
                {u.cuidaDe.length ? (
                  <span
                    className="pilha-brotos"
                    data-dica={u.cuidaDe
                      .map((id) => painel.agentes.find((a) => a.id === id)?.nome)
                      .join(', ')}
                  >
                    {u.cuidaDe.slice(0, 4).map((id) => {
                      const a = painel.agentes.find((y) => y.id === id)
                      return a ? (
                        <Broto key={a.id} cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={22} />
                      ) : null
                    })}
                    {u.cuidaDe.length > 4 && <span className="chip-mais">+{u.cuidaDe.length - 4}</span>}
                  </span>
                ) : (
                  <span className="discreto">—</span>
                )}
              </span>
              <span className="te-num te-so-largo">{u.criou}</span>
            </div>
          )
        })}
      </div>
    </>
  )
}

const opcoesLimite = (valor: number | null | undefined) =>
  valor === undefined ? 'padrao' : valor === null ? 'livre' : 'valor'

/** Limites do mês: o padrão do time, por cargo e por pessoa, e o que acontece ao chegar nele. */
function Limites() {
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const salvo = painel?.workspace.ajustes.limites ?? LIMITES_PADRAO
  const [l, setL] = useState<LimitesPessoa>(salvo)
  const [salvando, setSalvando] = useState(false)
  useEffect(() => setL(salvo), [salvo])
  if (!painel) return null
  const pode = painel.permissoes.includes('workspace.ajustes')
  const mudou = JSON.stringify(l) !== JSON.stringify(salvo)
  const meu = painel.meuUso

  if (!pode)
    return (
      <div className="cartao limites-leitura">
        <h2>Seu limite do mês</h2>
        <BarraUso gasto={meu.gasto} limite={meu.limite} />
        <p className="discreto pequeno">
          {meu.limite === null
            ? 'Você não tem limite de uso.'
            : `Vem ${meu.origem === 'pessoa' ? 'de um limite só seu' : meu.origem === 'cargo' ? 'do seu cargo' : 'do padrão do workspace'}. Ao chegar nele, ${meu.noLimite === 'parar' ? 'os agentes param o trabalho novo que você pedir' : 'quem cuida dos custos recebe um aviso'}.`}{' '}
          Quem cuida dos ajustes do workspace muda isso.
        </p>
      </div>
    )

  const salva = async () => {
    setSalvando(true)
    const antes = salvo
    try {
      await api.ajusta(ws, { ajustes: { limites: l } })
      await recarrega()
      avisa('Limites salvos.', {
        desfazer: async () => {
          await api.ajusta(ws, { ajustes: { limites: antes } })
          await recarrega()
        },
      })
    } catch (e) {
      avisaErro(e)
    } finally {
      setSalvando(false)
    }
  }

  const cargos = [
    { id: 'admin', nome: 'Admin', cor: 'bleu' },
    { id: 'membro', nome: 'Membro', cor: 'vert' },
    ...painel.cargosTime,
  ]
  const comPessoa = Object.keys(l.porPessoa)
  const semExcecao = painel.membros.filter((m) => m.cargo !== 'dono' && !comPessoa.includes(m.id))

  return (
    <div className="limites">
      <header className="uso-topo">
        <div>
          <h2>Limite de uso por pessoa</h2>
          <p className="discreto pequeno">
            Quanto cada pessoa pode usar de IA por mês, somando todos os agentes. Donos não têm limite.
          </p>
        </div>
      </header>
      <div className="cartao limites-cartao">
        <LinhaLimite
          titulo="Padrão do workspace"
          dica="Vale para quem não tem um limite pelo cargo ou só seu."
          valor={l.padrao}
          podeHerdar={false}
          muda={(v) => setL({ ...l, padrao: v ?? null })}
        />
        <div className="limite-linha">
          <span className="limite-titulo">
            Quando alguém chega no limite
            <span className="discreto pequeno">
              Vale para o trabalho novo; o que já está rodando termina.
            </span>
          </span>
          <Escolha
            rotulo="Quando alguém chega no limite"
            tamanho="p"
            valor={l.noLimite}
            muda={(v) => setL({ ...l, noLimite: v })}
            opcoes={[
              { valor: 'parar', rotulo: 'Parar trabalho novo', sub: 'Os agentes avisam e não começam' },
              { valor: 'avisar', rotulo: 'Só avisar', sub: 'Continua, e quem cuida dos custos fica sabendo' },
            ]}
          />
        </div>
        <div className="limite-linha">
          <span className="limite-titulo">
            Avisar em 80%
            <span className="discreto pequeno">A pessoa vê no Início e quem cuida dos custos vê aqui.</span>
          </span>
          <Interruptor rotulo="Avisar em 80%" ligado={l.aviso80} muda={(v) => setL({ ...l, aviso80: v })} />
        </div>

        <p className="limite-grupo">Por cargo</p>
        <p className="discreto pequeno limite-nota">
          Quem tem mais de um cargo fica com o limite mais generoso.
        </p>
        {cargos.map((c) => (
          <LinhaLimite
            key={c.id}
            titulo={c.nome}
            marca={<MarcaSetor setor={c} />}
            valor={c.id in l.porCargo ? l.porCargo[c.id] : undefined}
            podeHerdar
            muda={(v) => {
              const porCargo = { ...l.porCargo }
              if (v === undefined) delete porCargo[c.id]
              else porCargo[c.id] = v
              setL({ ...l, porCargo })
            }}
          />
        ))}

        <p className="limite-grupo">Por pessoa</p>
        {comPessoa.length === 0 && <p className="discreto pequeno limite-nota">Ninguém com limite só seu.</p>}
        {comPessoa.map((id) => {
          const m = painel.membros.find((x) => x.id === id)
          if (!m) return null
          return (
            <LinhaLimite
              key={id}
              titulo={m.id === eu ? `${m.nome} (você)` : m.nome}
              marca={<AvatarPessoa nome={m.nome} tamanho={18} />}
              valor={l.porPessoa[id]}
              podeHerdar
              textoHerdar="Tirar exceção"
              muda={(v) => {
                const porPessoa = { ...l.porPessoa }
                if (v === undefined) delete porPessoa[id]
                else porPessoa[id] = v
                setL({ ...l, porPessoa })
              }}
            />
          )
        })}
        {semExcecao.length > 0 && (
          <div className="limite-linha">
            <Escolha
              rotulo="Adicionar exceção para uma pessoa"
              tamanho="p"
              valor=""
              vazio="Adicionar exceção para uma pessoa"
              muda={(id) => {
                const m = painel.membros.find((x) => x.id === id)
                if (!m) return
                setL({ ...l, porPessoa: { ...l.porPessoa, [id]: limiteDe(m, l).valor ?? 50 } })
              }}
              opcoes={semExcecao.map((m) => ({
                valor: m.id,
                rotulo: m.nome,
                sub: NOME_CARGO[m.cargo],
                marca: <AvatarPessoa nome={m.nome} tamanho={18} />,
              }))}
            />
          </div>
        )}
        <footer className="limites-rodape">
          {mudou && <span className="discreto pequeno">Mudanças não salvas</span>}
          <span className="espaco" />
          {mudou && (
            <button type="button" className="botao botao-fantasma botao-p" onClick={() => setL(salvo)}>
              Descartar
            </button>
          )}
          <Botao tipo="principal" pequeno disabled={!mudou || salvando} onClick={salva}>
            {salvando ? 'Salvando…' : 'Salvar'}
          </Botao>
        </footer>
      </div>
    </div>
  )
}

/** Uma linha de limite: usar o padrão, sem limite ou um valor em US$. */
function LinhaLimite({
  titulo,
  dica,
  marca,
  valor,
  podeHerdar,
  textoHerdar = 'Usar o padrão',
  muda,
}: {
  titulo: string
  dica?: string
  marca?: React.ReactNode
  /** undefined: herda; null: sem limite */
  valor: number | null | undefined
  podeHerdar: boolean
  textoHerdar?: string
  muda: (v: number | null | undefined) => void
}) {
  const modo = opcoesLimite(valor)
  return (
    <div className="limite-linha">
      <span className="limite-titulo">
        <span className="limite-nome">
          {marca}
          {titulo}
        </span>
        {dica && <span className="discreto pequeno">{dica}</span>}
      </span>
      <span className="limite-controles">
        {modo === 'valor' && (
          <span className="limite-valor">
            <span className="discreto">US$</span>
            <Numero
              rotulo={`Limite de ${titulo} em dólares`}
              valor={valor ?? 0}
              min={1}
              max={1_000_000}
              passo={5}
              muda={(v) => muda(v)}
            />
            <span className="discreto pequeno">/mês</span>
          </span>
        )}
        <Escolha
          rotulo={`Limite de ${titulo}`}
          tamanho="p"
          valor={modo}
          muda={(m) => muda(m === 'padrao' ? undefined : m === 'livre' ? null : (valor ?? 50))}
          opcoes={[
            ...(podeHerdar ? [{ valor: 'padrao', rotulo: textoHerdar }] : []),
            { valor: 'livre', rotulo: 'Sem limite' },
            { valor: 'valor', rotulo: 'Limite em US$' },
          ]}
        />
      </span>
    </div>
  )
}

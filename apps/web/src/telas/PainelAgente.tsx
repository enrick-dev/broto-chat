import {
  CORES_BROTO,
  type Conversa as Conv,
  type Execucao,
  NOME_EXPRESSAO,
  type Participante,
} from '@broto/tipos'
import { type ReactNode, useEffect, useState } from 'react'
import { type Arquivo, api, type RotinaD } from '../api'
import { vai } from '../rota'
import { ouveAvisos, useEstado } from '../store'
import { Broto, EscolheExpressao, reage } from '../ui/Broto'
import { ESTADO_INFO, iniciais, quando } from '../ui/base'
import { Icone } from '../ui/Icone'
import { ModeloAgente, nomeDoModelo } from '../ui/Modelo'
import { AcessoAba, Cerebro, Computador, MemoriaAba, RotinasDoAgente } from './Agente'
import { ComputadorDoAgente, MiniaturaTela } from './Maquinas'

type Sub = 'raiz' | 'aparencia' | 'cerebro' | 'acesso' | 'memoria' | 'rotinas' | 'computador'

const TITULOS: Record<Sub, string> = {
  raiz: 'Agente',
  aparencia: 'Aparência',
  cerebro: 'Cérebro',
  acesso: 'Permissões',
  memoria: 'Memória',
  rotinas: 'Rotinas',
  computador: 'Computador',
}

/** Uma linha de ajuste: ícone, rótulo, valor à direita e a seta para a subpágina. */
function Linha({
  icone,
  rotulo,
  valor,
  onClick,
  children,
}: {
  icone: string
  rotulo: string
  valor?: ReactNode
  onClick?: () => void
  children?: ReactNode
}) {
  const conteudo = (
    <>
      <Icone nome={icone} tamanho={16} />
      <span className="linha-rotulo">{rotulo}</span>
      <span className="espaco" />
      {children}
      {valor !== undefined && <span className="linha-valor">{valor}</span>}
      {onClick && <Icone nome="direita" tamanho={14} />}
    </>
  )
  return onClick ? (
    <button type="button" className="painel-linha" onClick={onClick}>
      {conteudo}
    </button>
  ) : (
    <div className="painel-linha">{conteudo}</div>
  )
}

/**
 * O painel à direita da conversa com um agente: quem ele é, o cérebro, a aparência e as regras.
 * Cada linha abre uma subpágina no próprio painel; a seta volta.
 */
export function PainelAgente({ agenteId }: { agenteId: string }) {
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const agente = painel?.agentes.find((a) => a.id === agenteId)
  const [sub, setSub] = useState<Sub>('raiz')
  const [nome, setNome] = useState(agente?.nome ?? '')
  const [funcao, setFuncao] = useState(agente?.funcao ?? '')
  const [instrucoes, setInstrucoes] = useState(agente?.instrucoes ?? '')
  const [rotinas, setRotinas] = useState<RotinaD[]>([])
  const [recentes, setRecentes] = useState<Execucao[]>([])
  const [arquivos, setArquivos] = useState<Arquivo[] | null>(null)
  const [memorias, setMemorias] = useState(0)
  const [salvo, setSalvo] = useState('')
  const [previaExpr, setPreviaExpr] = useState<string | null>(null)

  // biome-ignore lint/correctness/useExhaustiveDependencies: os campos seguem o agente quando ele muda de fora
  useEffect(() => {
    if (!agente) return
    setNome(agente.nome)
    setFuncao(agente.funcao)
    setInstrucoes(agente.instrucoes)
  }, [agente?.nome, agente?.funcao, agente?.instrucoes])

  useEffect(() => {
    const carrega = () => {
      api
        .agente(ws, agenteId)
        .then((d) => {
          setRotinas(d.rotinas)
          setRecentes(d.execucoes.slice(0, 3))
        })
        .catch(() => {})
      api
        .arquivos(ws, agenteId)
        .then(setArquivos)
        .catch(() => setArquivos([]))
      api
        .memorias(ws, agenteId)
        .then((ms) => setMemorias(ms.filter((m) => m.estado === 'ativa').length))
        .catch(() => {})
    }
    carrega()
    return ouveAvisos((a) => {
      if (
        (a.tipo === 'rotina' && a.rotina.agenteId === agenteId) ||
        (a.tipo === 'memoria' && a.memoria.agenteId === agenteId) ||
        (a.tipo === 'execucao' && a.execucao.agenteId === agenteId && a.execucao.estado === 'pronta')
      )
        carrega()
    })
  }, [ws, agenteId])

  if (!agente || !painel) return null
  const salva = async (d: Parameters<typeof api.mudaAgente>[2], campo: string) => {
    try {
      await api.mudaAgente(ws, agente.id, d)
      setSalvo(campo)
      setTimeout(() => setSalvo(''), 1400)
    } catch {}
  }
  const liberados = painel.grupos.filter((g) => (agente.acessos[g.id] ?? 'nenhum') !== 'nenhum').length
  const apps = Object.keys(agente.acessos).filter(
    (k) => k.startsWith('app:') && agente.acessos[k] !== 'nenhum',
  ).length
  const info = ESTADO_INFO[agente.estado]
  const maquina = painel.maquinas.find((m) => m.id === agente.maquinaId)

  return (
    <aside className="painel-direito" aria-label={`Ajustes de ${agente.nome}`}>
      <header className="painel-topo">
        {sub !== 'raiz' ? (
          <button type="button" className="topo-botao" aria-label="Voltar" onClick={() => setSub('raiz')}>
            <Icone nome="esquerda" tamanho={16} />
          </button>
        ) : (
          <span className="topo-botao-vazio" />
        )}
        <span className="painel-titulo centro">{TITULOS[sub]}</span>
        <button
          type="button"
          className="topo-botao"
          aria-label="Abrir o perfil completo"
          title="Abrir o perfil completo"
          onClick={() =>
            vai(
              `/w/${ws}/a/${agente.id}${sub === 'raiz' ? '' : `/${sub === 'aparencia' ? 'instrucoes' : sub}`}`,
            )
          }
        >
          <Icone nome="externo" tamanho={15} />
        </button>
      </header>

      <div className={`painel-rolagem ${sub !== 'raiz' ? 'painel-sub' : ''}`}>
        {sub === 'raiz' && (
          <>
            <div className="painel-identidade">
              <button
                type="button"
                className="avatar-editavel"
                aria-label="Mudar a aparência"
                onClick={() => setSub('aparencia')}
              >
                <Broto
                  cor={agente.cor}
                  estado={agente.estado}
                  expressao={agente.expressao}
                  agenteId={agente.id}
                  tamanho={128}
                  seguir
                  interativo
                />
                <span className="lapis">
                  <Icone nome="lapis" tamanho={12} />
                </span>
              </button>
              <strong className="painel-nome">{agente.nome}</strong>
              <span className="discreto">{agente.funcao || 'Agente'}</span>
              <span className={`selo-estado papel-texto-${info.papel}`}>
                <span className="ponto-selo" />
                {info.texto}
              </span>
              {agente.atividade && agente.estado !== 'parado' && (
                <span className="painel-atividade">{agente.atividade}</span>
              )}
            </div>

            <MiniaturaTela agente={agente} abre={() => setSub('computador')} />

            {recentes.length > 0 && (
              <>
                <p className="painel-grupo-titulo">Trabalho recente</p>
                <ul className="painel-recentes">
                  {recentes.map((e) => (
                    <li key={e.id}>
                      <Icone
                        nome={e.estado === 'pronta' ? 'feito' : e.estado === 'falhou' ? 'falhou' : 'relogio'}
                        tamanho={15}
                        className={`papel-texto-${e.estado === 'falhou' ? 'erro' : e.estado === 'esperando' ? 'atencao' : 'neutro'}`}
                      />
                      <span className="painel-recente-titulo">{e.titulo}</span>
                      <span className="discreto pequeno">{quando(e.atualizadoEm)}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}

            <p className="painel-grupo-titulo">Sobre</p>

            <label className="campo-painel">
              <span>Nome {salvo === 'nome' && <em className="salvo">salvo</em>}</span>
              <input
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                onBlur={() => nome.trim() && nome !== agente.nome && salva({ nome: nome.trim() }, 'nome')}
                maxLength={40}
              />
            </label>
            <label className="campo-painel">
              <span>Função {salvo === 'funcao' && <em className="salvo">salvo</em>}</span>
              <input
                value={funcao}
                onChange={(e) => setFuncao(e.target.value)}
                onBlur={() => funcao !== agente.funcao && salva({ funcao }, 'funcao')}
                placeholder="Ex.: Pesquisa, Atendimento"
                maxLength={80}
              />
            </label>
            <label className="campo-painel">
              <span>Como trabalha {salvo === 'instrucoes' && <em className="salvo">salvo</em>}</span>
              <textarea
                value={instrucoes}
                onChange={(e) => setInstrucoes(e.target.value)}
                onBlur={() => instrucoes !== agente.instrucoes && salva({ instrucoes }, 'instrucoes')}
                rows={4}
                placeholder="O que ele faz, o que evita e a quem pede ajuda."
              />
            </label>

            <p className="painel-grupo-titulo">Cérebro</p>
            <div className="painel-grupo">
              <Linha icone="chip" rotulo="Modelo">
                <ModeloAgente agente={agente} cheio />
              </Linha>
              <Linha
                icone="ia"
                rotulo="Reserva e esforço"
                valor={
                  agente.reserva
                    ? nomeDoModelo(agente.reserva.provedor, agente.reserva.modelo)
                    : 'sem reserva'
                }
                onClick={() => setSub('cerebro')}
              />
            </div>

            <div className="painel-grupo">
              <Linha
                icone="paleta"
                rotulo="Aparência"
                valor={
                  <>
                    {NOME_EXPRESSAO[agente.expressao as keyof typeof NOME_EXPRESSAO] ?? 'Neutro'}
                    <Broto cor={agente.cor} expressao={agente.expressao} tamanho={18} />
                  </>
                }
                onClick={() => setSub('aparencia')}
              />
            </div>

            <p className="painel-grupo-titulo">Regras</p>
            <div className="painel-grupo">
              <Linha
                icone="escudo"
                rotulo="Permissões"
                valor={`${liberados} de ${painel.grupos.length}${apps ? ` · ${apps} apps` : ''}`}
                onClick={() => setSub('acesso')}
              />
              <Linha
                icone="memoria"
                rotulo="Memória"
                valor={memorias || 'vazia'}
                onClick={() => setSub('memoria')}
              />
              <Linha
                icone="relogio"
                rotulo="Rotinas"
                valor={rotinas.length || 'nenhuma'}
                onClick={() => setSub('rotinas')}
              />
              <Linha
                icone="computador"
                rotulo="Computador"
                valor={
                  maquina
                    ? `${maquina.nome} · ${maquina.estado === 'ligada' ? 'ligada' : 'desligada'}`
                    : arquivos === null
                      ? '…'
                      : `só a pasta · ${arquivos.length} ${arquivos.length === 1 ? 'arquivo' : 'arquivos'}`
                }
                onClick={() => setSub('computador')}
              />
            </div>
          </>
        )}

        {sub === 'aparencia' && (
          <div className="aparencia">
            <div className="aparencia-previa">
              <Broto
                cor={agente.cor}
                expressao={previaExpr ?? agente.expressao}
                agenteId={agente.id}
                tamanho={128}
                seguir
                interativo
              />
            </div>
            <p className="painel-grupo-titulo">Cor</p>
            <fieldset className="cores-pontos" aria-label="Cor do Broto">
              {CORES_BROTO.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={c}
                  aria-pressed={agente.cor === c}
                  className={agente.cor === c ? 'sel' : ''}
                  onClick={() => {
                    salva({ cor: c }, 'cor')
                    reage(agente.id, 'swirl')
                  }}
                >
                  <span className={`ponto-cor cor-${c}`} />
                </button>
              ))}
            </fieldset>
            <p className="painel-grupo-titulo">Personalidade</p>
            <EscolheExpressao
              cor={agente.cor}
              previa={setPreviaExpr}
              valor={agente.expressao}
              muda={(e) => {
                salva({ expressao: e }, 'expressao')
                reage(agente.id, e)
              }}
            />
          </div>
        )}
        {sub === 'cerebro' && <Cerebro agente={agente} />}
        {sub === 'acesso' && <AcessoAba agente={agente} />}
        {sub === 'memoria' && <MemoriaAba agente={agente} />}
        {sub === 'rotinas' && <RotinasDoAgente agente={agente} rotinas={rotinas} />}
        {sub === 'computador' && (
          <>
            <ComputadorDoAgente agente={agente} />
            <p className="painel-grupo-titulo">Arquivos</p>
            <Computador agente={agente} />
          </>
        )}
      </div>
    </aside>
  )
}

/** O painel à direita de um canal: descrição, agentes e pessoas. */
export function PainelCanal({ conversa, participantes }: { conversa: Conv; participantes: Participante[] }) {
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const [adiciona, setAdiciona] = useState(false)
  const [tirar, setTirar] = useState<string | null>(null)
  if (!painel) return null
  const agentes = participantes
    .filter((p) => p.tipo === 'agente')
    .map((p) => painel.agentes.find((a) => a.id === p.id))
    .filter((a) => a !== undefined)
  const pessoas = participantes
    .filter((p) => p.tipo === 'pessoa')
    .map((p) => painel.membros.find((m) => m.id === p.id))
    .filter((m) => m !== undefined)
  const fora = painel.agentes.filter((a) => !agentes.some((x) => x.id === a.id))
  return (
    <aside className="painel-direito" aria-label="Detalhes do canal">
      <header className="painel-topo">
        <span className="topo-botao-vazio" />
        <span className="painel-titulo centro">Canal</span>
        <span className="topo-botao-vazio" />
      </header>
      <div className="painel-rolagem">
        <div className="painel-identidade">
          <span className="canal-icone enorme">
            <Icone nome="hash" tamanho={30} />
          </span>
          <h2 className="painel-nome">#{conversa.nome}</h2>
          <p className="discreto centro">{conversa.descricao || 'Sem descrição'}</p>
        </div>
        <p className="painel-grupo-titulo">Agentes · {agentes.length}</p>
        <div className="painel-grupo">
          {agentes.map((a) => (
            <div key={a.id} className="painel-linha">
              <Broto cor={a.cor} estado={a.estado} expressao={a.expressao} tamanho={30} />
              <span className="linha-rotulo">{a.nome}</span>
              <span className={`linha-valor papel-texto-${ESTADO_INFO[a.estado].papel}`}>
                {ESTADO_INFO[a.estado].texto}
              </span>
              {/* tirar do canal: aparece ao passar o mouse e pede um segundo clique */}
              <button
                type="button"
                className={`botao-icone so-no-hover ${tirar === a.id ? 'perigo visivel' : ''}`}
                aria-label={
                  tirar === a.id ? `Confirmar: tirar ${a.nome} do canal` : `Tirar ${a.nome} do canal`
                }
                title={tirar === a.id ? 'Clique de novo para tirar do canal' : 'Tirar do canal'}
                onClick={() => {
                  if (tirar !== a.id) {
                    setTirar(a.id)
                    setTimeout(() => setTirar((x) => (x === a.id ? null : x)), 3000)
                    return
                  }
                  api.participante(ws, conversa.id, { tipo: 'agente', id: a.id, remover: true })
                }}
              >
                <Icone nome="x" tamanho={14} />
              </button>
            </div>
          ))}
          {adiciona ? (
            fora.length ? (
              fora.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  className="painel-linha"
                  onClick={() => {
                    api.participante(ws, conversa.id, { tipo: 'agente', id: a.id })
                    setAdiciona(false)
                  }}
                >
                  <Broto cor={a.cor} expressao={a.expressao} tamanho={22} />
                  <span className="linha-rotulo">{a.nome}</span>
                  <span className="espaco" />
                  <Icone nome="mais" tamanho={14} />
                </button>
              ))
            ) : (
              <p className="painel-linha discreto">Todos os agentes já estão aqui.</p>
            )
          ) : (
            <button type="button" className="painel-linha" onClick={() => setAdiciona(true)}>
              <Icone nome="mais" tamanho={16} />
              <span className="linha-rotulo">Adicionar agente</span>
            </button>
          )}
        </div>
        <p className="painel-grupo-titulo">Pessoas · {pessoas.length}</p>
        <div className="painel-grupo">
          {pessoas.map((p) => (
            <div key={p.id} className="painel-linha">
              <span className="avatar-pessoa pequeno">{iniciais(p.nome)}</span>
              <span className="linha-rotulo">{p.nome}</span>
              <span className="linha-valor">{p.cargo}</span>
            </div>
          ))}
        </div>
      </div>
    </aside>
  )
}

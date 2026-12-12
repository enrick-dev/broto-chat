import { acessoEfetivo, type Conversa as Conv, type Execucao, type Participante } from '@broto/tipos'
import { type ReactNode, useEffect, useState } from 'react'
import { api, type RotinaD } from '../api'
import { vai } from '../rota'
import { ouveAvisos, useEstado } from '../store'
import { Broto, reage } from '../ui/Broto'
import { ESTADO_INFO, iniciais, quando } from '../ui/base'
import { DetalheExecucao } from '../ui/DetalheExecucao'
import { NOME_CARGO } from '../ui/Gente'
import { Icone } from '../ui/Icone'
import { nomeDoModelo } from '../ui/Modelo'
import { ComputadorAba as Computador } from './agente/ComputadorAba'
import { CartaoComPonteiro } from './CartaoComPonteiro'
import { PermissoesCanal, resumoPermissoes } from './equipe/PermissoesCanal'
import { ComputadorDoAgente, MiniaturaTela } from './maquinas/ComputadorDoAgente'

type Sub = 'raiz' | 'computador'

/** Uma linha de resumo: ícone, rótulo e valor; clicar leva à aba do perfil onde se muda. */
function Linha({
  icone,
  rotulo,
  valor,
  onClick,
}: {
  icone: string
  rotulo: string
  valor: ReactNode
  onClick: () => void
}) {
  return (
    <button type="button" className="painel-linha" onClick={onClick}>
      <Icone nome={icone} tamanho={16} />
      <span className="linha-rotulo">{rotulo}</span>
      <span className="espaco" />
      <span className="linha-valor">{valor}</span>
      <Icone nome="direita" tamanho={14} />
    </button>
  )
}

/**
 * O painel à direita da conversa com um agente: só para ver. Quem ele é, o que está fazendo, a
 * tela ao vivo e o trabalho recente; mudar qualquer coisa é no perfil (cada linha leva à aba certa).
 */
export function PainelAgente({ agenteId }: { agenteId: string }) {
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const agente = painel?.agentes.find((a) => a.id === agenteId)
  const [sub, setSub] = useState<Sub>('raiz')
  // abriu a tela do agente: o Broto grande varre a sala, uma vez (o Broto monta no quadro seguinte)
  useEffect(() => {
    const t = setTimeout(() => reage(agenteId, 'varre-sala', { prioridade: 'ocioso' }), 600)
    return () => clearTimeout(t)
  }, [agenteId])
  const [rotinas, setRotinas] = useState<RotinaD[]>([])
  const [recentes, setRecentes] = useState<Execucao[]>([])
  const [memorias, setMemorias] = useState(0)
  const [detalhe, setDetalhe] = useState<string | null>(null)

  useEffect(() => {
    const carrega = () => {
      api
        .agente(ws, agenteId)
        .then((d) => {
          setRotinas(d.rotinas)
          setRecentes(d.execucoes.slice(0, 5))
        })
        .catch(() => {})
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
  const perfil = (aba = '') => vai(`/w/${ws}/a/${agente.id}${aba ? `/${aba}` : ''}`)
  const liberados = painel.grupos.filter(
    (g) => acessoEfetivo(agente, g.id, painel.workspace.ajustes.principalId) !== 'nenhum',
  ).length
  const info = ESTADO_INFO[agente.estado]
  const maquina = painel.maquinas.find((m) => m.id === agente.maquinaId)

  return (
    <aside className="painel-direito" aria-label={agente.nome}>
      <header className="painel-topo">
        {sub !== 'raiz' ? (
          <button type="button" className="topo-botao" aria-label="Voltar" onClick={() => setSub('raiz')}>
            <Icone nome="esquerda" tamanho={16} />
          </button>
        ) : (
          <span className="topo-botao-vazio" />
        )}
        <span className="painel-titulo centro">{sub === 'raiz' ? 'Agente' : 'Computador'}</span>
        <span className="topo-botao-vazio" />
      </header>

      <div className={`painel-rolagem ${sub !== 'raiz' ? 'painel-sub' : ''}`}>
        {sub === 'raiz' && (
          <>
            <CartaoComPonteiro agente={agente} className="painel-identidade">
              <Broto
                cor={agente.cor}
                estado={agente.estado}
                expressao={agente.expressao}
                agenteId={agente.id}
                tamanho={128}
                seguir
                interativo
              />
              <strong className="painel-nome">{agente.nome}</strong>
              <span className="discreto">{agente.funcao || 'Agente'}</span>
              <span className={`selo-estado papel-texto-${agente.pausado ? 'neutro' : info.papel}`}>
                <span className="ponto-selo" />
                {agente.pausado ? 'pausado' : info.texto}
              </span>
              {agente.atividade && agente.estado !== 'parado' && (
                <span className="painel-atividade">{agente.atividade}</span>
              )}
            </CartaoComPonteiro>

            <MiniaturaTela agente={agente} abre={() => setSub('computador')} />

            {detalhe && <DetalheExecucao id={detalhe} fecha={() => setDetalhe(null)} />}
            {recentes.length > 0 && (
              <>
                <p className="painel-grupo-titulo">Trabalho recente</p>
                <ul className="painel-recentes">
                  {recentes.map((e) => (
                    <li key={e.id}>
                      <button
                        type="button"
                        className="painel-recente"
                        title="Por que rodou e o que fez"
                        onClick={() => setDetalhe(e.id)}
                      >
                        <Icone
                          nome={
                            e.estado === 'pronta' ? 'feito' : e.estado === 'falhou' ? 'falhou' : 'relogio'
                          }
                          tamanho={15}
                          className={`papel-texto-${e.estado === 'falhou' ? 'erro' : e.estado === 'esperando' ? 'atencao' : 'neutro'}`}
                        />
                        <span className="painel-recente-titulo">{e.titulo}</span>
                        <span className="discreto pequeno">{quando(e.atualizadoEm)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}

            <div className="painel-grupo">
              <Linha
                icone="chip"
                rotulo="Cérebro"
                valor={nomeDoModelo(agente.provedor, agente.modelo)}
                onClick={() => perfil('cerebro')}
              />
              <Linha
                icone="escudo"
                rotulo="Acesso"
                valor={`${liberados} de ${painel.grupos.length}`}
                onClick={() => perfil('acesso')}
              />
              <Linha
                icone="memoria"
                rotulo="Memória"
                valor={memorias || 'vazia'}
                onClick={() => perfil('memoria')}
              />
              <Linha
                icone="relogio"
                rotulo="Rotinas"
                valor={rotinas.length || 'nenhuma'}
                onClick={() => perfil('rotinas')}
              />
              <Linha
                icone="computador"
                rotulo="Computador"
                valor={maquina ? maquina.nome : 'só a pasta'}
                onClick={() => perfil('computador')}
              />
            </div>
            <button type="button" className="botao botao-secundario painel-perfil" onClick={() => perfil()}>
              <Icone nome="externo" tamanho={14} /> Abrir o perfil
            </button>
          </>
        )}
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

export function PainelCanal({ conversa, participantes }: { conversa: Conv; participantes: Participante[] }) {
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const [adiciona, setAdiciona] = useState(false)
  const [tirar, setTirar] = useState<string | null>(null)
  const [permissoes, setPermissoes] = useState(false)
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
              <Broto cor={a.cor} agenteId={a.id} estado={a.estado} expressao={a.expressao} tamanho={30} />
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
                  <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={22} />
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
        <p className="painel-grupo-titulo">Permissões</p>
        <div className="painel-grupo">
          <button type="button" className="painel-linha" onClick={() => setPermissoes(true)}>
            <Icone nome="escudo" tamanho={16} />
            <span className="linha-rotulo">Permissões avançadas</span>
            <span className="linha-valor">{resumoPermissoes(conversa)}</span>
            <Icone nome="direita" tamanho={14} />
          </button>
        </div>
        <p className="painel-grupo-titulo">Pessoas · {pessoas.length}</p>
        <div className="painel-grupo">
          {pessoas.map((p) => (
            <div key={p.id} className="painel-linha">
              <span className="avatar-pessoa pequeno">{iniciais(p.nome)}</span>
              <span className="linha-rotulo">{p.nome}</span>
              <span className="linha-valor">{NOME_CARGO[p.cargo]}</span>
            </div>
          ))}
        </div>
      </div>
      {permissoes && <PermissoesCanal conversa={conversa} fecha={() => setPermissoes(false)} />}
    </aside>
  )
}

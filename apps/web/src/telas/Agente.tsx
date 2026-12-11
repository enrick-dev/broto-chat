import type { Execucao } from '@broto/tipos'
import { useEffect, useState } from 'react'
import { api, type RotinaD } from '../api'
import { vai } from '../rota'
import { ouveAvisos, useEstado } from '../store'
import { Broto, reage } from '../ui/Broto'
import { Botao, duracao, ESTADO_INFO, Vazio } from '../ui/base'
import { Icone } from '../ui/Icone'
import { AcessoAba } from './agente/Acesso'
import { CerebroAba } from './agente/CerebroAba'
import { ComputadorAba } from './agente/ComputadorAba'
import { exportaAgente } from './agente/exporta'
import { Instrucoes } from './agente/Instrucoes'
import { MemoriaAba } from './agente/Memoria'
import { RotinasDoAgente } from './agente/Rotinas'
import { Visao } from './agente/Visao'
import { gerencio } from './equipe/comum'

const ABAS: [string, string][] = [
  ['visao', 'Visão geral'],
  ['instrucoes', 'Instruções'],
  ['memoria', 'Memória'],
  ['acesso', 'Acesso'],
  ['cerebro', 'Cérebro'],
  ['computador', 'Computador'],
  ['rotinas', 'Rotinas'],
]

export function Agente({ id, aba }: { id: string; aba: string }) {
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const agente = painel?.agentes.find((a) => a.id === id)
  const [execucoes, setExecucoes] = useState<Execucao[]>([])
  // abriu a tela do agente: o Broto grande varre a sala, uma vez (o Broto monta no quadro seguinte)
  useEffect(() => {
    const t = setTimeout(() => reage(id, 'varre-sala', { prioridade: 'ocioso' }), 600)
    return () => clearTimeout(t)
  }, [id])
  const [rotinas, setRotinas] = useState<RotinaD[]>([])
  const [uso, setUso] = useState({ execucoes: 0, entrada: 0, saida: 0 })
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const [menu, setMenu] = useState(false)
  const [confirmaArquivo, setConfirmaArquivo] = useState(false)

  useEffect(() => {
    const carrega = () =>
      api.agente(ws, id).then((d) => {
        setExecucoes(d.execucoes)
        setRotinas(d.rotinas)
        setUso(d.uso)
      })
    carrega().catch(() => {})
    return ouveAvisos((a) => {
      if (
        (a.tipo === 'execucao' && a.execucao.agenteId === id) ||
        (a.tipo === 'rotina' && a.rotina.agenteId === id)
      )
        carrega().catch(() => {})
    })
  }, [ws, id])

  if (!painel) return null
  if (!agente)
    return (
      <div className="pagina">
        <Vazio titulo="Agente não encontrado" texto="Ele pode ter sido arquivado." />
      </div>
    )

  const conversar = async () => {
    const c = painel.conversas.find((x) => x.agenteId === agente.id) ?? (await api.conversaCom(ws, agente.id))
    vai(`/w/${ws}/c/${c.id}`)
  }
  const info = ESTADO_INFO[agente.estado]

  return (
    <div className="pagina perfil">
      <header className="perfil-topo">
        <Broto
          cor={agente.cor}
          estado={agente.estado}
          expressao={agente.expressao}
          agenteId={agente.id}
          tamanho={112}
          seguir
          interativo
        />
        <div className="perfil-textos">
          <h1>{agente.nome}</h1>
          <p>
            {agente.funcao || 'Agente'} ·{' '}
            {agente.pausado ? (
              <span className="discreto">pausado</span>
            ) : (
              <span className={`papel-texto-${info.papel}`}>{info.texto}</span>
            )}
            {!agente.pausado && agente.estado !== 'parado' && agente.estado !== 'dormindo' && (
              <span className="discreto"> há {duracao(agente.estadoDesde)}</span>
            )}
          </p>
        </div>
        <span className="espaco" />
        <Botao icone="conversa" pequeno onClick={conversar}>
          Conversar
        </Botao>
        <div className="menu-ancora">
          <button
            type="button"
            className="botao-icone botao-icone-borda"
            aria-label="Mais ações"
            onClick={() => {
              setMenu((v) => !v)
              setConfirmaArquivo(false)
            }}
          >
            <Icone nome="pontos" tamanho={17} />
          </button>
          {menu && (
            <div className="menu">
              <button
                type="button"
                onClick={async () => {
                  setMenu(false)
                  await api.mudaAgente(ws, agente.id, { pausado: !agente.pausado })
                }}
              >
                <Icone nome={agente.pausado ? 'play' : 'pausa'} tamanho={15} />{' '}
                {agente.pausado ? `Voltar a ligar ${agente.nome}` : `Pausar ${agente.nome}`}
              </button>
              <button
                type="button"
                onClick={async () => {
                  setMenu(false)
                  const d = await api.duplica(ws, agente.id)
                  vai(`/w/${ws}/a/${d.agente.id}`)
                }}
              >
                <Icone nome="duplicar" tamanho={15} /> Duplicar
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenu(false)
                  exportaAgente(agente)
                }}
              >
                <Icone nome="download" tamanho={15} /> Exportar (.json)
              </button>
              {gerencio(painel, eu, agente) && (
                <button
                  type="button"
                  className="perigo"
                  onClick={async () => {
                    // dois cliques: o primeiro pede confirmação no próprio menu
                    if (!confirmaArquivo) {
                      setConfirmaArquivo(true)
                      return
                    }
                    setMenu(false)
                    await api.arquiva(ws, agente.id)
                    vai(`/w/${ws}`)
                  }}
                >
                  <Icone nome="lixo" tamanho={15} />{' '}
                  {confirmaArquivo ? `Sim, arquivar (ele para de trabalhar)` : `Arquivar ${agente.nome}`}
                </button>
              )}
            </div>
          )}
        </div>
      </header>
      <nav className="abas-pagina" aria-label="Seções do agente">
        {ABAS.map(([k, t]) => (
          <button
            key={k}
            type="button"
            className={aba === k ? 'sel' : ''}
            aria-current={aba === k ? 'page' : undefined}
            onClick={() => vai(`/w/${ws}/a/${id}/${k}`)}
          >
            {t}
          </button>
        ))}
      </nav>
      {agente.pausado && (
        <p className="aviso-faixa">
          <Icone nome="pausa" tamanho={15} /> {agente.nome} está pausado: não responde nem roda rotinas.
          <button
            type="button"
            className="link-botao"
            onClick={() => api.mudaAgente(ws, agente.id, { pausado: false })}
          >
            Voltar a ligar
          </button>
        </p>
      )}
      {aba === 'visao' && <Visao agente={agente} execucoes={execucoes} uso={uso} />}
      {aba === 'instrucoes' && <Instrucoes agente={agente} />}
      {aba === 'memoria' && <MemoriaAba agente={agente} />}
      {aba === 'acesso' && <AcessoAba agente={agente} />}
      {aba === 'cerebro' && <CerebroAba agente={agente} />}
      {aba === 'computador' && <ComputadorAba agente={agente} />}
      {aba === 'rotinas' && <RotinasDoAgente agente={agente} rotinas={rotinas} />}
    </div>
  )
}

import type { Agente } from '@broto/tipos'
import { useEffect, useState } from 'react'
import { api } from '../../api'
import { useEstado } from '../../store'
import { Broto } from '../../ui/Broto'
import { Botao } from '../../ui/base'
import { Escolha } from '../../ui/Escolha'
import { Icone } from '../../ui/Icone'
import { TelaAoVivo } from '../../ui/TelaAoVivo'
import { UsoDaTela } from '../../ui/UsoDaTela'
import { EstadoMaquina } from './comum'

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
        <Escolha
          rotulo="Máquina"
          cheia
          desativado={painel.cargo === 'membro'}
          valor={agente.maquinaId ?? ''}
          opcoes={[
            { valor: '', rotulo: 'Nenhuma', sub: 'Só a pasta no servidor' },
            ...painel.maquinas.map((x) => ({
              valor: x.id,
              rotulo: x.nome,
              sub: x.estado === 'ligada' ? 'ligada' : 'desligada',
              marca: <span className={`ponto-estado ${x.estado === 'ligada' ? 'ligado' : ''}`} />,
            })),
          ]}
          muda={(v) => api.mudaAgente(ws, agente.id, { maquinaId: v || null })}
        />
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
              <UsoDaTela maquinaId={m.id} agenteId={agente.id} />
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
                        agenteId={agente.id}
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

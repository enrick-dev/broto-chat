import { type Agente as Ag, acessoEfetivo, type Execucao } from '@broto/tipos'
import { useState } from 'react'
import { vai } from '../../rota'
import { useEstado } from '../../store'
import { Etiqueta, quando } from '../../ui/base'
import { DetalheExecucao } from '../../ui/DetalheExecucao'
import { Texto } from '../../ui/Texto'
import { ComQuem } from '../equipe/ComQuem'

const ESTADO_EXEC: Record<
  Execucao['estado'],
  { papel: 'ao-vivo' | 'atencao' | 'pronto' | 'erro' | 'neutro'; texto: string }
> = {
  na_fila: { papel: 'neutro', texto: 'na fila' },
  rodando: { papel: 'ao-vivo', texto: 'trabalhando' },
  esperando: { papel: 'atencao', texto: 'esperando você' },
  pronta: { papel: 'neutro', texto: 'pronta' },
  falhou: { papel: 'erro', texto: 'falhou' },
  parada: { papel: 'neutro', texto: 'parada' },
}

export function Visao({
  agente,
  execucoes,
  uso,
}: {
  agente: Ag
  execucoes: Execucao[]
  uso: { execucoes: number; entrada: number; saida: number }
}) {
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const [detalhe, setDetalhe] = useState<string | null>(null)
  if (!painel) return null
  return (
    <div className="perfil-grade">
      {detalhe && <DetalheExecucao id={detalhe} fecha={() => setDetalhe(null)} />}
      <div className="coluna">
        <section className="cartao">
          <div className="cartao-topo">
            <h2>O que {agente.nome} faz</h2>
            <button
              type="button"
              className="link-botao pequeno"
              onClick={() => vai(`/w/${ws}/a/${agente.id}/instrucoes`)}
            >
              Editar
            </button>
          </div>
          {agente.instrucoes ? (
            <Texto texto={agente.instrucoes.slice(0, 600)} />
          ) : (
            <p className="discreto">Sem instruções ainda.</p>
          )}
        </section>
        <section className="cartao">
          <h2>Trabalho recente</h2>
          {execucoes.length === 0 ? (
            <p className="discreto">Nada ainda.</p>
          ) : (
            <ul className="lista-execucoes">
              {execucoes.map((e) => (
                <li key={e.id}>
                  <Etiqueta papel={ESTADO_EXEC[e.estado].papel}>{ESTADO_EXEC[e.estado].texto}</Etiqueta>
                  <span className="item-textos">
                    <span className="item-nome">{e.titulo}</span>
                    <span className="item-sub">
                      {quando(e.criadoEm)}
                      {e.passos.length
                        ? ` · ${e.passos.length} ${e.passos.length === 1 ? 'passo' : 'passos'}`
                        : ''}
                      {e.erro ? ` · ${e.erro}` : ''}
                    </span>
                  </span>
                  <button type="button" className="link-botao pequeno" onClick={() => setDetalhe(e.id)}>
                    Detalhes
                  </button>
                  {e.conversaId && (
                    <button
                      type="button"
                      className="link-botao pequeno"
                      onClick={() => vai(`/w/${ws}/c/${e.conversaId}`)}
                    >
                      Ver
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <div className="coluna">
        <section className="cartao">
          <div className="cartao-topo">
            <h2>Com quem</h2>
            <button
              type="button"
              className="link-botao pequeno"
              onClick={() => vai(`/w/${ws}/equipe/organograma`)}
            >
              Ver no organograma
            </button>
          </div>
          <ComQuem agente={agente} />
        </section>
        <section className="cartao">
          <h2>Esta semana</h2>
          <p className="numero-grande">{uso.execucoes}</p>
          <p className="discreto">execuções · {(uso.entrada + uso.saida).toLocaleString('pt-BR')} tokens</p>
        </section>
        <section className="cartao">
          <h2>Acesso</h2>
          <p className="discreto">
            {
              painel.grupos.filter(
                (g) => acessoEfetivo(agente, g.id, painel.workspace.ajustes.principalId) !== 'nenhum',
              ).length
            }{' '}
            de {painel.grupos.length} ferramentas
            {(() => {
              const n = Object.entries(agente.acessos).filter(
                ([k, v]) => k.startsWith('app:') && v !== 'nenhum',
              ).length
              return n ? ` · ${n} ${n === 1 ? 'app' : 'apps'}` : ''
            })()}
            {agente.sitesLiberados ? ` · ${agente.sitesLiberados.length} sites liberados` : ''}
          </p>
          <button
            type="button"
            className="link-botao pequeno"
            onClick={() => vai(`/w/${ws}/a/${agente.id}/acesso`)}
          >
            Ver e mudar
          </button>
        </section>
      </div>
    </div>
  )
}

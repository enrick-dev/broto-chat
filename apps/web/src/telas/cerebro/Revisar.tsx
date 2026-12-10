import { type PaginaWiki, type RegrasCerebro, type SaudeCerebro, tipoDe } from '@broto/tipos'
import { useState } from 'react'
import { api } from '../../api'
import { useEstado } from '../../store'
import { Broto } from '../../ui/Broto'
import { Botao, Etiqueta, quando } from '../../ui/base'
import { type Autor, ChipTipo, type Vista, Voltar } from './comum'
import { Diferenca } from './Editor'

export function Revisar({
  notas,
  saude,
  regras,
  autor,
  abre,
  edita,
}: {
  notas: PaginaWiki[]
  saude: SaudeCerebro
  regras: RegrasCerebro
  autor: Autor
  abre: (p: PaginaWiki | Vista | null) => void
  edita: (p: PaginaWiki) => void
}) {
  const ws = useEstado((e) => e.ws) as string
  const [erro, setErro] = useState('')
  const itens = notas.filter((n) => saude.sugeridas.includes(n.id) || saude.propostas.includes(n.id))
  const age = async (f: () => Promise<unknown>) => {
    setErro('')
    try {
      await f()
    } catch (x) {
      setErro((x as Error).message)
    }
  }
  return (
    <div className="cerebro-vista">
      <Voltar abre={abre} />
      <h2>Para revisar</h2>
      <p className="discreto">
        Tipos marcados como “os agentes propõem” chegam aqui antes de valer para o time. O que está aqui os
        agentes ainda não leem.
      </p>
      {erro && (
        <p className="erro-texto" role="alert">
          {erro}
        </p>
      )}
      {itens.length === 0 ? (
        <div className="cerebro-vazio">
          <Broto cor="vert" expressao="content" tamanho={64} />
          <p className="discreto">Nada esperando revisão.</p>
        </div>
      ) : (
        <ul className="cerebro-cartoes">
          {itens.map((n) => {
            const t = tipoDe(regras, n.tipo)
            const sugerida = n.estado === 'sugerida'
            const quem = sugerida
              ? autor(n.autorTipo, n.autorId)
              : autor('agente', n.proposta?.agenteId ?? null)
            return (
              <li key={n.id} className="cerebro-cartao">
                <div className="linha">
                  <ChipTipo tipo={t} />
                  <Etiqueta papel={sugerida ? 'ia' : 'atencao'}>
                    {sugerida ? 'nota nova' : 'mudança'}
                  </Etiqueta>
                  <span className="espaco" />
                  <span className="discreto pequeno">
                    {quem?.nome ?? 'Um agente'} ·{' '}
                    {quando(sugerida ? n.criadoEm : (n.proposta?.em ?? n.criadoEm))}
                  </span>
                </div>
                <button type="button" className="cerebro-cartao-titulo" onClick={() => abre(n)}>
                  {sugerida ? n.titulo : (n.proposta?.titulo ?? n.titulo)}
                </button>
                <p className="discreto">{sugerida ? n.resumo : n.proposta?.motivo || n.proposta?.resumo}</p>
                {!sugerida && n.proposta && (
                  <Diferenca
                    antes={`${n.resumo}\n\n${n.corpo}`}
                    depois={`${n.proposta.resumo}\n\n${n.proposta.corpo}`}
                  />
                )}
                <div className="linha">
                  <Botao
                    pequeno
                    tipo="principal"
                    onClick={() => age(() => api.revisaNota(ws, n.id, 'aceitar'))}
                  >
                    Aceitar
                  </Botao>
                  {sugerida && (
                    <Botao pequeno tipo="secundario" icone="lapis" onClick={() => edita(n)}>
                      Editar antes
                    </Botao>
                  )}
                  <Botao
                    pequeno
                    tipo="fantasma"
                    onClick={() => age(() => api.revisaNota(ws, n.id, 'descartar'))}
                  >
                    Descartar
                  </Botao>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

// ---- saúde

/** O índice que vai no prompt de cada agente, do mesmo jeito que o motor monta: só tipos e endereços. */

import type { ItemCaixa } from '@broto/tipos'
import { useState } from 'react'
import type { ItemResumo, ResumoDeVolta as Resumo } from '../api'
import { quando } from '../ui/base'
import { Icone } from '../ui/Icone'

/** Quantos itens cada grupo mostra antes de mandar para a Caixa. */
const POR_GRUPO = 3

const GRUPOS = [
  { chave: 'esperando', rotulo: 'Esperando você', icone: 'relogio' },
  { chave: 'falhou', rotulo: 'Falhou', icone: 'falhou' },
  { chave: 'feito', rotulo: 'Feito', icone: 'feito' },
] as const

/** Um id por navegador, para o servidor saber de quando foi a última visita neste aparelho. */
export function dispositivo(guarda: Pick<Storage, 'getItem' | 'setItem'> = localStorage) {
  const atual = guarda.getItem('broto:dispositivo')
  if (atual && /^[\w-]{8,64}$/.test(atual)) return atual
  const novo = crypto.randomUUID()
  guarda.setItem('broto:dispositivo', novo)
  return novo
}

/** "3 h", "2 dias": quanto tempo a pessoa ficou fora, sem segundos. */
export function tempoFora(ms: number) {
  const min = Math.max(1, Math.round(ms / 60_000))
  if (min < 60) return `${min} min`
  const h = Math.round(min / 60)
  if (h < 48) return `${h} h`
  return `${Math.round(h / 24)} dias`
}

/**
 * O resumo de volta, só a vista: três grupos com ícone e texto, no máximo três itens por grupo e o
 * resto na Caixa. Não decide nada aqui: um pedido pendente leva ao cartão de aprovação.
 */
export function ResumoDeVoltaVista({
  resumo,
  aoAbrir,
  aoVerCaixa,
  aoDispensar,
}: {
  resumo: Resumo
  aoAbrir: (i: ItemResumo) => void
  aoVerCaixa: () => void
  aoDispensar: () => void
}) {
  const [aberto, setAberto] = useState(true)
  if (!resumo.mostrar || resumo.total === 0) return null
  const sobra = GRUPOS.reduce((n, g) => n + Math.max(0, resumo.grupos[g.chave].length - POR_GRUPO), 0)
  return (
    <section className="pilha-cartao resumo-volta" aria-label="Enquanto você esteve fora">
      <div className="resumo-volta-topo">
        <button
          type="button"
          className="pilha-topo"
          aria-expanded={aberto}
          onClick={() => setAberto((v) => !v)}
        >
          <Icone nome="historico" tamanho={14} />
          <strong>Enquanto você esteve fora</strong>
          <span className="discreto pequeno">
            {tempoFora(resumo.fora)} · {resumo.total} {resumo.total === 1 ? 'novidade' : 'novidades'}
          </span>
          <span className="espaco" />
          <Icone nome={aberto ? 'baixo' : 'cima'} tamanho={14} />
        </button>
        <button
          type="button"
          className="botao-icone"
          aria-label="Dispensar o resumo"
          title="Dispensar"
          onClick={aoDispensar}
        >
          <Icone nome="x" tamanho={14} />
        </button>
      </div>
      {aberto && (
        <>
          {GRUPOS.map((g) => {
            const itens = resumo.grupos[g.chave]
            if (!itens.length) return null
            return (
              <div key={g.chave}>
                <p className="pilha-linha">
                  <Icone nome={g.icone} tamanho={13} />
                  <strong>{g.rotulo}</strong>
                  <span className="discreto pequeno">{itens.length}</span>
                </p>
                <ul className="resumo-volta-itens">
                  {itens.slice(0, POR_GRUPO).map((i) => (
                    <li key={i.chave}>
                      <button
                        type="button"
                        className="pilha-linha resumo-volta-item"
                        onClick={() => aoAbrir(i)}
                      >
                        <span className="pilha-texto">{i.titulo}</span>
                        <span className="discreto pequeno">
                          {i.autor} · {quando(i.em)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )
          })}
          <p className="pilha-linha">
            <button type="button" className="link-botao pequeno" onClick={aoVerCaixa}>
              {sobra > 0 ? `Mais ${sobra} na Caixa` : 'Ver tudo na Caixa'}
            </button>
          </p>
        </>
      )}
    </section>
  )
}

/** Para onde um item leva: o mesmo destino da Caixa; aprovação vai ao cartão no Início. */
export const destinoDe = (ws: string, alvo: ItemCaixa['alvo'] | undefined) => {
  if (!alvo || alvo.tela === 'aprovar') return `/w/${ws}`
  if (alvo.tela === 'conversa')
    return `/w/${ws}/c/${alvo.conversaId}${alvo.threadId ? `/t/${alvo.threadId}` : ''}`
  if (alvo.tela === 'tarefa') return `/w/${ws}/trabalho`
  if (alvo.tela === 'entrega') return `/w/${ws}/biblioteca/arquivos`
  if (alvo.tela === 'servidor') return `/w/${ws}/ajustes/servidor`
  return `/w/${ws}/biblioteca/wiki/${alvo.paginaId}`
}

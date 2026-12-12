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

type Chave = (typeof GRUPOS)[number]['chave']

/**
 * O que cada grupo lista. Aprovações saem de "Esperando você": o cartão "Precisa de você", logo
 * abaixo, já decide ali; o grupo só conta quantas estão nos pedidos abaixo.
 */
export function separa(resumo: Resumo) {
  const esperando = resumo.grupos.esperando
  const aprovacoes = esperando.filter((i) => i.tipo === 'aprovacao').length
  const lista: Record<Chave, ItemResumo[]> = {
    esperando: esperando.filter((i) => i.tipo !== 'aprovacao'),
    falhou: resumo.grupos.falhou,
    feito: resumo.grupos.feito,
  }
  return { lista, aprovacoes }
}

/**
 * O texto do link para a Caixa. Só conta o que sobra dos grupos à vista: com "Feito" recolhido
 * (e com itens), a contagem enganaria, então vira "Ver tudo na Caixa".
 */
export function rotuloCaixa(lista: Record<Chave, ItemResumo[]>, feitoAberto: boolean) {
  if (!feitoAberto && lista.feito.length > 0) return 'Ver tudo na Caixa'
  const sobra = GRUPOS.reduce((n, g) => n + Math.max(0, lista[g.chave].length - POR_GRUPO), 0)
  return sobra > 0 ? `Mais ${sobra} na Caixa` : 'Ver tudo na Caixa'
}

/** O que o leitor de tela ouve quando o resumo aparece: só a contagem. */
export function anuncio(resumo: Resumo) {
  const n = resumo.total
  const esp = resumo.grupos.esperando.length
  return `${n} ${n === 1 ? 'novidade' : 'novidades'} enquanto você esteve fora${esp ? `, ${esp} esperando você` : ''}`
}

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
  // Feito começa recolhido: o que precisa da pessoa vem primeiro
  const [feitoAberto, setFeitoAberto] = useState(false)
  if (!resumo.mostrar || resumo.total === 0) return null
  const { lista, aprovacoes } = separa(resumo)
  return (
    <section
      className={`pilha-cartao resumo-volta${aprovacoes > 0 ? ' com-pedido' : ''}`}
      aria-label="Enquanto você esteve fora"
    >
      <p className="so-leitor" role="status" aria-live="polite">
        {anuncio(resumo)}
      </p>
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
            const itens = lista[g.chave]
            const abaixo = g.chave === 'esperando' ? aprovacoes : 0
            const conta = itens.length + abaixo
            if (!conta) return null
            const recolhe = g.chave === 'feito'
            const mostra = !recolhe || feitoAberto
            const rotulo = (
              <>
                <Icone nome={g.icone} tamanho={13} className={`resumo-volta-icone ${g.chave}`} />
                <strong>{g.rotulo}</strong>
                <span className="discreto pequeno">
                  {conta}
                  {abaixo > 0 && (itens.length ? ` · ${abaixo} nos pedidos abaixo` : ' · nos pedidos abaixo')}
                </span>
              </>
            )
            return (
              <div key={g.chave}>
                {recolhe ? (
                  <button
                    type="button"
                    className="pilha-linha resumo-volta-grupo"
                    aria-expanded={feitoAberto}
                    onClick={() => setFeitoAberto((v) => !v)}
                  >
                    {rotulo}
                    <span className="espaco" />
                    <Icone nome={feitoAberto ? 'baixo' : 'cima'} tamanho={13} />
                  </button>
                ) : (
                  <p className="pilha-linha">{rotulo}</p>
                )}
                {mostra && itens.length > 0 && (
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
                )}
              </div>
            )
          })}
          <p className="pilha-linha">
            <button type="button" className="link-botao pequeno" onClick={aoVerCaixa}>
              {rotuloCaixa(lista, feitoAberto)}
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

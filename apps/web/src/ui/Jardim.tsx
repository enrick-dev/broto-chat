import type { CSSProperties } from 'react'

/**
 * O jardim das telas de entrada: Brotos de várias cores boiando ao fundo, os de longe menores e
 * desfocados. Mesmo sorteio do app de computador (apps/desktop/recursos/inicio/inicio.js): a ordem
 * das chamadas de r() importa, porque é ela que faz o jardim sair igual nos dois lugares.
 */
export const CORES_JARDIM = ['ouro', 'bleu', 'vert', 'violet', 'orange', 'rose', 'turquoise', 'ambre']
export const EXPRESSOES_JARDIM = ['heureux', 'curieux', 'neutre', 'attentif', 'timide', 'fier', 'somnolent']
export const TOTAL_JARDIM = 22
/** no celular só os primeiros aparecem (o cartão ocupa quase tudo) */
export const TOTAL_JARDIM_CELULAR = 10

export interface PlantaJardim {
  cor: string
  expressao: string
  tamanho: number
  congelado: number
  esquerda: number
  topo: number
  opacidade: number
  desfoque: number
  duracao: number
  atraso: number
  dx: number
  dy: number
}

/** Sorteio de semente fixa (7): o jardim é o mesmo toda vez. */
export function sorteiaJardim(total = TOTAL_JARDIM): PlantaJardim[] {
  let s = 7
  const r = () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
  const plantas: PlantaJardim[] = []
  for (let i = 0; i < total; i++) {
    const longe = r()
    const tamanho = Math.round(18 + (1 - longe) * 30)
    // fora do miolo, onde fica o cartão
    let x = r() * 100
    if (x > 32 && x < 68) x = x < 50 ? x - 30 : x + 30
    const topo = 4 + r() * 88
    const opacidade = 0.25 + (1 - longe) * 0.5
    const desfoque = Number((longe * 1.6).toFixed(1))
    const duracao = 10 + r() * 10
    const atraso = -r() * 10
    const dx = Math.round((r() - 0.5) * 40)
    const dy = Math.round(-12 - r() * 30)
    plantas.push({
      cor: CORES_JARDIM[i % CORES_JARDIM.length] as string,
      expressao: EXPRESSOES_JARDIM[i % EXPRESSOES_JARDIM.length] as string,
      tamanho,
      congelado: (i * 0.37) % 3,
      esquerda: x,
      topo,
      opacidade,
      desfoque,
      duracao,
      atraso,
      dx,
      dy,
    })
  }
  return plantas
}

const JARDIM = sorteiaJardim()

export function Jardim() {
  return (
    <div className="jardim" aria-hidden="true">
      {JARDIM.map((p, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: a lista é fixa e a ordem é o sorteio
          key={i}
          className={`jardim-broto${i >= TOTAL_JARDIM_CELULAR ? ' so-largo' : ''}`}
          style={
            {
              left: `${p.esquerda}%`,
              top: `${p.topo}%`,
              '--o': p.opacidade,
              '--b': `${p.desfoque}px`,
              '--t': `${p.duracao}s`,
              '--d': `${p.atraso}s`,
              '--x': `${p.dx}px`,
              '--y': `${p.dy}px`,
            } as CSSProperties
          }
        >
          <broto-pet size={p.tamanho} color={p.cor} expression={p.expressao} frozen={p.congelado} />
        </span>
      ))}
    </div>
  )
}

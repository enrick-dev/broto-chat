import { type ReactNode, useCallback, useRef, useState } from 'react'
import { Balao, useBalao } from './Escolha'
import { Icone } from './Icone'

/** Próximo índice do foco no menu: setas dão a volta, Home e End vão às pontas. */
export function indiceMenu(tecla: string, atual: number, total: number): number | null {
  if (total <= 0) return null
  if (tecla === 'Home') return 0
  if (tecla === 'End') return total - 1
  if (tecla === 'ArrowDown') return (atual + 1) % total
  if (tecla === 'ArrowUp') return (atual - 1 + total) % total
  return null
}

const TECLAS: Record<string, string> = { '⌘': 'Meta', '⇧': 'Shift', '⌥': 'Alt', '⌃': 'Control' }

/** "⇧⌘N" vira "Shift+Meta+N", o formato de aria-keyshortcuts. */
export function ariaAtalho(atalho: string): string {
  return [...atalho.replace(/\s+/g, '')].map((c) => TECLAS[c] ?? c.toUpperCase()).join('+')
}

export interface ItemMenu {
  rotulo: string
  icone?: string
  perigo?: boolean
  desativado?: boolean
  /** linha antes deste item */
  separa?: boolean
  /** tecla que faz o mesmo fora do menu (ex.: ⇧⌘N), só para mostrar */
  atalho?: string
  faz: () => void
}

/**
 * Menu de ações ("⋯"): um botão que abre um balão com itens. Setas andam, Enter escolhe,
 * Esc e Tab fecham e devolvem o foco ao botão.
 */
export function Menu({
  itens,
  rotulo,
  icone = 'pontos',
  gatilho,
  className = '',
  classeBase,
  aberto: abertoFora,
  aoMudar,
}: {
  itens: ItemMenu[]
  rotulo: string
  icone?: string
  /** algo no lugar do ícone (um texto) */
  gatilho?: ReactNode
  className?: string
  /** troca as classes do botão (o padrão é botao-icone, ou botao-fantasma com gatilho) */
  classeBase?: string
  /** controle de fora (ex.: abrir pelo botão direito); sem isso o menu cuida do próprio estado */
  aberto?: boolean
  aoMudar?: (aberto: boolean) => void
}) {
  const [abertoDentro, setAbertoDentro] = useState(false)
  const aberto = abertoFora ?? abertoDentro
  const setAberto = (v: boolean | ((x: boolean) => boolean)) => {
    const novo = typeof v === 'function' ? v(aberto) : v
    setAbertoDentro(novo)
    aoMudar?.(novo)
  }
  const botao = useRef<HTMLButtonElement>(null)
  const fecha = useCallback(() => {
    setAbertoDentro(false)
    aoMudar?.(false)
  }, [aoMudar])
  const { balao, pos } = useBalao(aberto, fecha, botao)
  const validos = itens.filter((i) => !i.desativado)
  if (!itens.length) return null
  const foca = (tecla: string) => {
    const bts = [...(balao.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])]
    const i = bts.indexOf(document.activeElement as HTMLButtonElement)
    const alvo = indiceMenu(tecla, i, bts.length)
    if (alvo !== null) bts[alvo]?.focus()
  }
  return (
    <>
      <button
        ref={botao}
        type="button"
        className={`${classeBase ?? (gatilho ? 'botao botao-fantasma botao-p' : 'botao-icone')} ${className}`}
        aria-label={rotulo}
        aria-haspopup="menu"
        aria-expanded={aberto}
        data-dica={gatilho ? undefined : rotulo}
        onClick={(e) => {
          e.stopPropagation()
          setAberto((v) => !v)
          requestAnimationFrame(() =>
            balao.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus(),
          )
        }}
      >
        {gatilho ?? <Icone nome={icone} tamanho={16} />}
      </button>
      <Balao aberto={aberto} pos={pos} balao={balao} rotulo={rotulo} className="balao-menu">
        <div
          role="menu"
          tabIndex={-1}
          onKeyDown={(e) => {
            if (e.key === 'Tab') {
              // devolve o foco ao botão e deixa o Tab seguir dali (sem preventDefault)
              fecha()
              botao.current?.focus()
              return
            }
            if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) foca(e.key)
            else if (e.key === 'Escape') {
              fecha()
              botao.current?.focus()
            } else return
            e.preventDefault()
          }}
        >
          {itens.map((i) => (
            <div key={i.rotulo}>
              {i.separa && <hr className="menu-separa" />}
              <button
                type="button"
                role="menuitem"
                aria-keyshortcuts={i.atalho ? ariaAtalho(i.atalho) : undefined}
                className={`menu-item ${i.perigo ? 'perigo' : ''}`}
                disabled={i.desativado}
                onClick={(e) => {
                  e.stopPropagation()
                  fecha()
                  i.faz()
                }}
              >
                {i.icone && <Icone nome={i.icone} tamanho={15} />}
                {i.rotulo}
                {i.atalho && <kbd className="menu-kbd">{i.atalho}</kbd>}
              </button>
            </div>
          ))}
          {!validos.length && <p className="discreto pequeno menu-vazio">Nada a fazer aqui.</p>}
        </div>
      </Balao>
    </>
  )
}

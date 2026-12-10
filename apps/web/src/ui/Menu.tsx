import { type ReactNode, useCallback, useRef, useState } from 'react'
import { Balao, useBalao } from './Escolha'
import { Icone } from './Icone'

export interface ItemMenu {
  rotulo: string
  icone?: string
  perigo?: boolean
  desativado?: boolean
  /** linha antes deste item */
  separa?: boolean
  faz: () => void
}

/**
 * Menu de ações ("⋯"): um botão que abre um balão com itens. Setas andam, Enter escolhe,
 * Esc fecha e devolve o foco ao botão.
 */
export function Menu({
  itens,
  rotulo,
  icone = 'pontos',
  gatilho,
  className = '',
}: {
  itens: ItemMenu[]
  rotulo: string
  icone?: string
  /** algo no lugar do ícone (um texto) */
  gatilho?: ReactNode
  className?: string
}) {
  const [aberto, setAberto] = useState(false)
  const botao = useRef<HTMLButtonElement>(null)
  const fecha = useCallback(() => setAberto(false), [])
  const { balao, pos } = useBalao(aberto, fecha, botao)
  const validos = itens.filter((i) => !i.desativado)
  if (!itens.length) return null
  const foca = (passo: number) => {
    const bts = [...(balao.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])]
    const i = bts.indexOf(document.activeElement as HTMLButtonElement)
    bts[(i + passo + bts.length) % bts.length]?.focus()
  }
  return (
    <>
      <button
        ref={botao}
        type="button"
        className={gatilho ? `botao botao-fantasma botao-p ${className}` : `botao-icone ${className}`}
        aria-label={rotulo}
        aria-haspopup="menu"
        aria-expanded={aberto}
        data-dica={gatilho ? undefined : rotulo}
        onClick={(e) => {
          e.stopPropagation()
          setAberto((v) => !v)
          requestAnimationFrame(() => balao.current?.querySelector<HTMLButtonElement>('button')?.focus())
        }}
      >
        {gatilho ?? <Icone nome={icone} tamanho={16} />}
      </button>
      <Balao aberto={aberto} pos={pos} balao={balao} rotulo={rotulo} className="balao-menu">
        <div
          role="menu"
          tabIndex={-1}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') foca(1)
            else if (e.key === 'ArrowUp') foca(-1)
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
              </button>
            </div>
          ))}
          {!validos.length && <p className="discreto pequeno menu-vazio">Nada a fazer aqui.</p>}
        </div>
      </Balao>
    </>
  )
}

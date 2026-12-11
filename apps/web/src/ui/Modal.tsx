import { type ReactNode, useEffect, useRef } from 'react'
import { BotaoIcone } from './base'

/**
 * Janela por cima da página: título, corpo e rodapé. Fecha com Esc, no X ou clicando fora;
 * o foco entra no primeiro campo e volta para quem abriu.
 */
export function Modal({
  titulo,
  texto,
  fecha,
  children,
  rodape,
  largura = 'estreito',
}: {
  titulo: string
  texto?: string
  fecha: () => void
  children: ReactNode
  rodape?: ReactNode
  largura?: 'estreito' | 'medio' | 'largo'
}) {
  const caixa = useRef<HTMLDialogElement>(null)
  // `fecha` costuma chegar como função nova a cada render; guardada em ref, o efeito roda só ao abrir
  // e o foco não volta ao primeiro campo enquanto a pessoa digita.
  const fechaRef = useRef(fecha)
  fechaRef.current = fecha
  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null
    const primeiro = caixa.current?.querySelector<HTMLElement>(
      'input, textarea, [role="combobox"], button:not(.botao-icone)',
    )
    primeiro?.focus()
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('.balao')) return
      e.stopPropagation()
      fechaRef.current()
    }
    // Tab fica dentro da janela: do último volta ao primeiro e vice-versa.
    const prende = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !caixa.current) return
      const foc = [
        ...caixa.current.querySelectorAll<HTMLElement>(
          'a[href], button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])',
        ),
      ]
      const primeiro = foc[0]
      const ultimo = foc[foc.length - 1]
      if (!primeiro || !ultimo) return
      const ativo = document.activeElement
      const fora = !caixa.current.contains(ativo)
      if (e.shiftKey && (ativo === primeiro || fora)) {
        e.preventDefault()
        ultimo.focus()
      } else if (!e.shiftKey && (ativo === ultimo || fora)) {
        e.preventDefault()
        primeiro.focus()
      }
    }
    window.addEventListener('keydown', esc)
    window.addEventListener('keydown', prende)
    return () => {
      window.removeEventListener('keydown', esc)
      window.removeEventListener('keydown', prende)
      antes?.focus?.()
    }
  }, [])
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: clicar fora fecha; o teclado fecha com Esc
    <div className="fundo-modal" onMouseDown={(e) => e.target === e.currentTarget && fecha()}>
      <dialog open ref={caixa} className={`modal modal-${largura}`} aria-label={titulo} aria-modal="true">
        <header className="modal-topo">
          <div>
            <h2>{titulo}</h2>
            {texto && <p className="discreto pequeno">{texto}</p>}
          </div>
          <BotaoIcone icone="x" rotulo="Fechar" onClick={fecha} />
        </header>
        <div className="modal-corpo">{children}</div>
        {rodape && <footer className="modal-rodape">{rodape}</footer>}
      </dialog>
    </div>
  )
}

/** Pergunta com confirmação ("Excluir o setor Vendas?"). */
export function Confirma({
  titulo,
  texto,
  acao,
  perigo = true,
  fecha,
  confirma,
}: {
  titulo: string
  texto: ReactNode
  acao: string
  perigo?: boolean
  fecha: () => void
  confirma: () => void | Promise<void>
}) {
  return (
    <Modal
      titulo={titulo}
      fecha={fecha}
      rodape={
        <>
          <span className="espaco" />
          <button type="button" className="botao botao-fantasma" onClick={fecha}>
            Cancelar
          </button>
          <button
            type="button"
            className={`botao ${perigo ? 'botao-perigo' : 'botao-principal'}`}
            onClick={async () => {
              await confirma()
              fecha()
            }}
          >
            {acao}
          </button>
        </>
      }
    >
      <div className="confirma-texto">{texto}</div>
    </Modal>
  )
}

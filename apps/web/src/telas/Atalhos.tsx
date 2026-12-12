import { useEffect } from 'react'
import { BotaoIcone } from '../ui/base'

const LISTA: [string, string][] = [
  ['⌘ K', 'Buscar ou pedir a qualquer agente'],
  ['⌘ /', 'Mostrar estes atalhos'],
  ['⇧ ⌘ A', 'Ver todos os agentes'],
  ['⇧ ⌘ N', 'Criar um agente'],
  ['⌘ F', 'Buscar na conversa aberta'],
  ['⌘ B', 'Recolher a lista de conversas'],
  ['⌘ .', 'Abrir ou fechar o painel do agente'],
  ['J  K', 'Andar pela caixa de entrada'],
  ['E', 'Arquivar o item da caixa'],
  ['@', 'Chamar um agente na conversa'],
  ['/', 'Usar uma habilidade salva'],
  ['Enter', 'Enviar'],
  ['⇧ Enter', 'Nova linha'],
  ['Esc', 'Fechar janelas e painéis'],
]

/** Atalhos de teclado (⌘/), como no Grok Bot. No Windows e no Linux, ⌘ é Ctrl. */
export function Atalhos({ fecha }: { fecha: () => void }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && fecha()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [fecha])
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: clicar fora fecha; o teclado fecha com Esc
    <div className="fundo-modal" onMouseDown={(e) => e.target === e.currentTarget && fecha()}>
      <dialog open className="modal modal-estreito" aria-label="Atalhos de teclado">
        <header className="modal-topo">
          <div>
            <h2>Atalhos de teclado</h2>
          </div>
          <BotaoIcone icone="x" rotulo="Fechar" onClick={fecha} />
        </header>
        <dl className="atalhos">
          {LISTA.map(([k, t]) => (
            <div key={k}>
              <dt>
                {k.split(' ').map((x) => (
                  <kbd key={x}>{x}</kbd>
                ))}
              </dt>
              <dd>{t}</dd>
            </div>
          ))}
        </dl>
        <p className="discreto pequeno atalhos-nota">No Windows e no Linux, ⌘ é Ctrl.</p>
      </dialog>
    </div>
  )
}

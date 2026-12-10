import { useEffect, useSyncExternalStore } from 'react'
import { Icone } from './Icone'

/**
 * Avisos curtos no canto da tela: "Bia foi para Produto · Desfazer". Somem sozinhos; com
 * desfazer, ficam um pouco mais. Quem chama não precisa montar nada: o <Avisos/> fica no App.
 */

interface Aviso {
  id: number
  texto: string
  tipo: 'ok' | 'erro'
  desfazer?: () => void | Promise<void>
}

let lista: Aviso[] = []
let seq = 0
const ouvintes = new Set<() => void>()
const emite = () => {
  for (const o of ouvintes) o()
}

export function avisa(texto: string, o: { desfazer?: Aviso['desfazer']; erro?: boolean } = {}) {
  const a: Aviso = {
    id: ++seq,
    texto,
    tipo: o.erro ? 'erro' : 'ok',
    ...(o.desfazer ? { desfazer: o.desfazer } : {}),
  }
  lista = [...lista.slice(-2), a]
  emite()
  setTimeout(() => fecha(a.id), o.desfazer ? 7000 : o.erro ? 6000 : 3500)
}

/** Atalho para o catch: mostra a mensagem do servidor. */
export const avisaErro = (e: unknown) => avisa((e as Error).message || 'Não deu certo.', { erro: true })

function fecha(id: number) {
  lista = lista.filter((a) => a.id !== id)
  emite()
}

export function Avisos() {
  const atuais = useSyncExternalStore(
    (f) => {
      ouvintes.add(f)
      return () => ouvintes.delete(f)
    },
    () => lista,
  )
  // Esc fecha o último
  useEffect(() => {
    if (!atuais.length) return
    const esc = (e: KeyboardEvent) => {
      const ultimo = atuais.at(-1)
      if (e.key === 'Escape' && ultimo && !document.querySelector('.fundo-modal, .balao')) fecha(ultimo.id)
    }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [atuais])
  return (
    <div className="avisos" aria-live="polite">
      {atuais.map((a) => (
        <div
          key={a.id}
          className={`aviso-tela aviso-${a.tipo}`}
          role={a.tipo === 'erro' ? 'alert' : 'status'}
        >
          <Icone nome={a.tipo === 'erro' ? 'aviso' : 'ok'} tamanho={15} />
          <span>{a.texto}</span>
          {a.desfazer && (
            <button
              type="button"
              className="aviso-desfazer"
              onClick={async () => {
                fecha(a.id)
                try {
                  await a.desfazer?.()
                  avisa('Tudo voltou como estava.')
                } catch (e) {
                  avisaErro(e)
                }
              }}
            >
              Desfazer
            </button>
          )}
          <button type="button" className="aviso-fecha" aria-label="Fechar aviso" onClick={() => fecha(a.id)}>
            <Icone nome="x" tamanho={13} />
          </button>
        </div>
      ))}
    </div>
  )
}

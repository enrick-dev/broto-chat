import { useSyncExternalStore } from 'react'

/**
 * Roteador mínimo. No navegador usa o history; na demonstração (VITE_ROTA=memoria), onde a
 * página roda num quadro isolado, guarda o caminho em memória.
 */
const memoria = import.meta.env.VITE_ROTA === 'memoria'
let atual = '/'
const ouvintes = new Set<() => void>()
const avisa = () => {
  for (const o of ouvintes) o()
}
if (!memoria) window.addEventListener('popstate', avisa)

const caminhoAtual = () => (memoria ? atual.split('?')[0] || '/' : location.pathname)

export function vai(caminho: string, substitui = false) {
  if (memoria) {
    if (caminho === atual) return
    atual = caminho
  } else {
    if (caminho === location.pathname + location.search) return
    if (substitui) history.replaceState(null, '', caminho)
    else history.pushState(null, '', caminho)
  }
  avisa()
}

export function useCaminho() {
  return useSyncExternalStore((f) => {
    ouvintes.add(f)
    return () => ouvintes.delete(f)
  }, caminhoAtual)
}

/** Confere um caminho contra um padrão como /w/:ws/c/:id. */
export function casa(padrao: string, caminho: string): Record<string, string> | null {
  const p = padrao.split('/').filter(Boolean)
  const c = caminho.split('/').filter(Boolean)
  if (p.length !== c.length) return null
  const r: Record<string, string> = {}
  for (let i = 0; i < p.length; i++) {
    const a = p[i] as string
    const b = c[i] as string
    if (a.startsWith(':')) r[a.slice(1)] = decodeURIComponent(b)
    else if (a !== b) return null
  }
  return r
}

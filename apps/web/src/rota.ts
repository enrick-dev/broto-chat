import { useSyncExternalStore } from 'react'

/** Roteador mínimo sobre o history do navegador. */
const ouvintes = new Set<() => void>()
const avisa = () => {
  for (const o of ouvintes) o()
}
window.addEventListener('popstate', avisa)

export function vai(caminho: string, substitui = false) {
  if (caminho === location.pathname + location.search) return
  if (substitui) history.replaceState(null, '', caminho)
  else history.pushState(null, '', caminho)
  avisa()
}

export function useCaminho() {
  return useSyncExternalStore(
    (f) => {
      ouvintes.add(f)
      return () => ouvintes.delete(f)
    },
    () => location.pathname,
  )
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

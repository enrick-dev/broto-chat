import type { Aviso, Id } from '@broto/tipos'

type Ouvinte = (a: Aviso) => void

/** Quem está olhando cada workspace, para o SSE. */
export class Central {
  private readonly ouvintes = new Map<Id, Set<Ouvinte>>()

  ouve(workspaceId: Id, f: Ouvinte) {
    let s = this.ouvintes.get(workspaceId)
    if (!s) {
      s = new Set()
      this.ouvintes.set(workspaceId, s)
    }
    s.add(f)
    return () => {
      s?.delete(f)
      if (s?.size === 0) this.ouvintes.delete(workspaceId)
    }
  }

  avisa(workspaceId: Id, a: Aviso) {
    for (const f of this.ouvintes.get(workspaceId) ?? []) {
      try {
        f(a)
      } catch {
        // um ouvinte quebrado não derruba os outros
      }
    }
  }
}

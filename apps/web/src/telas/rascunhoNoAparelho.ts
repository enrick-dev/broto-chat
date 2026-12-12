import { useMemo, useSyncExternalStore } from 'react'
import * as r from './rascunho'

/**
 * Os rascunhos no localStorage deste aparelho (#683). Quem muda avisa a lista lateral; o texto
 * nunca vai para o servidor nem para o console.
 */

const ouvintes = new Set<() => void>()
let versao = 0
const avisa = () => {
  versao++
  for (const o of ouvintes) o()
}

function armazem(): r.Armazem | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

function com<T>(f: (a: r.Armazem) => T, muda: boolean): T | null {
  const a = armazem()
  if (!a) return null
  const v = f(a)
  if (muda) avisa()
  return v
}

export const rascunhos = {
  abre: (c: r.ChaveRascunho) => com((a) => r.abre(a, c, Date.now()), false),
  guarda: (c: r.ChaveRascunho, texto: string) => com((a) => r.guarda(a, c, texto, Date.now()), true),
  apaga: (c: r.ChaveRascunho) => com((a) => r.apaga(a, c, Date.now()), true),
  troca: (de: r.ChaveRascunho | null, textoDe: string, para: r.ChaveRascunho) =>
    com((a) => r.trocaDeConversa(a, de, textoDe, para, Date.now()), true),
  apagaDaConta: (pessoa: string) => com((a) => r.apagaDaConta(a, pessoa, Date.now()), true),
  apagaDaConversa: (ws: string, conversa: string) =>
    com((a) => r.apagaDaConversa(a, ws, conversa, Date.now()), true),
  podaSemAcesso: (pessoa: string, ws: string, visiveis: ReadonlySet<string>) =>
    com((a) => r.podaSemAcesso(a, pessoa, ws, visiveis, Date.now()), true),
}

/** O rascunho do topo de cada conversa (id → texto), para a prévia da lista lateral. */
export function useRascunhosDaLista(pessoa: string | undefined, ws: string | undefined) {
  const v = useSyncExternalStore(
    (f) => {
      ouvintes.add(f)
      return () => ouvintes.delete(f)
    },
    () => versao,
  )
  // biome-ignore lint/correctness/useExhaustiveDependencies: a versão diz quando o armazém mudou
  return useMemo(
    () =>
      (pessoa && ws ? com((a) => r.daLista(a, pessoa, ws, Date.now()), false) : null) ??
      new Map<string, string>(),
    [pessoa, ws, v],
  )
}

import type { ResumoDeVolta as Resumo } from '../api'

/**
 * Um pedido de resumo por workspace e por página aberta. Guarda a promessa, não só a marca: uma
 * montagem que desmonta antes da resposta (StrictMode, troca de conversa) não perde o resumo, e a
 * próxima montagem lê o mesmo resultado. A visita só é marcada quando a resposta chega bem.
 */
export function cacheDeResumo() {
  const pedidos = new Map<string, Promise<Resumo | null>>()
  return {
    pega(ws: string, busca: () => Promise<Resumo>, marca: () => unknown) {
      let p = pedidos.get(ws)
      if (!p) {
        p = busca().then(
          (r) => {
            marca()
            return r
          },
          // o resumo é um extra: se falhar, a conversa segue sem ele e a visita não é marcada
          () => {
            pedidos.delete(ws)
            return null
          },
        )
        pedidos.set(ws, p)
      }
      return p
    },
    /** Dispensado: as próximas montagens desta página não mostram de novo. */
    dispensa(ws: string) {
      pedidos.set(ws, Promise.resolve(null))
    },
  }
}

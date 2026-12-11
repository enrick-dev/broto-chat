/**
 * Quem usou a tela de cada agente, e quando. É só aviso: registrar nunca bloqueia nem atrasa
 * uma ação de tela. Guarda o último uso e uma janela curta de usos recentes por conversa.
 */

export interface UsoDeTela {
  /** a conversa que mandou a ação (null quando veio de fora de uma conversa) */
  conversaId: string | null
  /** o agente que usou */
  agenteId: string
  /** hora do uso mais recente, em ms */
  em: number
  /** quantas ações nesta janela */
  acoes: number
}

export interface UsosDaTela {
  ultimo: UsoDeTela | null
  recentes: UsoDeTela[]
}

/** Janela dos usos recentes. */
export const JANELA_USO_MS = 120_000
const MAX_USOS = 20

export class RegistroDeUso {
  private porTela = new Map<string, UsoDeTela[]>()
  constructor(private agora: () => number = Date.now) {}

  registra(tela: string, agenteId: string, conversaId?: string | null) {
    const t = this.agora()
    const lista = this.poda(tela, t)
    const conversa = conversaId ?? null
    const ja = lista.find((u) => u.conversaId === conversa && u.agenteId === agenteId)
    if (ja) {
      ja.em = t
      ja.acoes++
    } else lista.push({ conversaId: conversa, agenteId, em: t, acoes: 1 })
    lista.sort((a, b) => b.em - a.em)
    lista.splice(MAX_USOS)
    this.porTela.set(tela, lista)
  }

  /** O último uso (mesmo antigo) e os usos dentro da janela, do mais novo para o mais velho. */
  usos(tela: string): UsosDaTela {
    const t = this.agora()
    const todos = this.porTela.get(tela) ?? []
    const recentes = todos.filter((u) => t - u.em <= JANELA_USO_MS).map((u) => ({ ...u }))
    return { ultimo: todos[0] ? { ...todos[0] } : null, recentes }
  }

  /** Esquece os usos de uma tela que foi desligada. */
  esquece(tela: string) {
    this.porTela.delete(tela)
  }

  // mantém o último uso mesmo velho; descarta os outros fora da janela
  private poda(tela: string, t: number) {
    const lista = this.porTela.get(tela) ?? []
    return lista.filter((u, i) => i === 0 || t - u.em <= JANELA_USO_MS)
  }
}

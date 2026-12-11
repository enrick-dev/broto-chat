import type { Aviso, Conversa, Execucao } from '@broto/tipos'

/**
 * Mapa dos avisos do servidor (SSE) para as reações do Broto (#421, briefing da #416).
 * Guarda o último estado de cada execução para detectar transições; um aviso repetido
 * (o SSE reenvia ao reconectar) não reage duas vezes. Tudo roda no navegador.
 */

export const PEDIDO_LONGO = 300
export const PASSOS_LISTA = 3
export const PASSOS_COMEMORA = 8
export const JANELA_ALIVIO_MS = 10 * 60 * 1000

export interface DepsEventos {
  /** toca a reação em todos os Brotos do agente (prioridade evento) */
  reage: (agenteId: string, reacao: string) => void
  /** `espiadinha` em até 2 Brotos visíveis de outros agentes */
  espia: (agenteId: string) => void
  /** a conversa aberta na tela agora */
  aberta: () => string | null
  conversa: (id: string) => Pick<Conversa, 'agenteId'> | undefined
  agora?: () => number
}

interface Memoria {
  estado: Execucao['estado']
  passos: number
  falhas: number
}

export function criarEventos(deps: DepsEventos) {
  const agora = deps.agora ?? (() => Date.now())
  const exec = new Map<string, Memoria>()
  const visto = new Set<string>()
  const falhouEm = new Map<string, number>()

  /** reage uma vez por (chave, valor): repetir o aviso não repete o gesto */
  const uma = (chave: string, valor: string, agenteId: string | null | undefined, reacao: string) => {
    if (!agenteId || visto.has(`${chave}|${valor}`)) return
    if (visto.size > 2000) visto.clear()
    visto.add(`${chave}|${valor}`)
    deps.reage(agenteId, reacao)
  }

  function execucao(e: Execucao) {
    const antes = exec.get(e.id)
    const falhas = e.passos.filter((p) => p.estado === 'falhou').length
    const agoraMem: Memoria = { estado: e.estado, passos: e.passos.length, falhas }
    if (exec.size > 1000) exec.clear()
    exec.set(e.id, agoraMem)
    if (e.conversaId && falhas > (antes?.falhas ?? 0)) falhouEm.set(e.conversaId, agora())
    // a primeira vez que vemos a execução já andando (recarregou a página) não reage
    if (!antes && e.estado !== 'na_fila' && e.estado !== 'rodando') return
    if (antes && antes.estado === e.estado) {
      if (e.estado === 'rodando') {
        if (falhas > antes.falhas) deps.reage(e.agenteId, 'ops')
        else if (Math.floor(agoraMem.passos / PASSOS_LISTA) > Math.floor(antes.passos / PASSOS_LISTA))
          deps.reage(e.agenteId, 'confere-lista')
      }
      return
    }
    switch (e.estado) {
      case 'rodando':
        if (!antes || antes.estado === 'na_fila')
          deps.reage(e.agenteId, e.pedido.length > PEDIDO_LONGO ? 'respira-fundo' : 'pensa-rapido')
        break
      case 'esperando':
        deps.reage(e.agenteId, 'espera-resposta')
        break
      case 'pronta': {
        const t = e.conversaId ? falhouEm.get(e.conversaId) : undefined
        const recuperou = falhas > 0 || (t !== undefined && agora() - t < JANELA_ALIVIO_MS)
        deps.reage(
          e.agenteId,
          recuperou ? 'aliviado' : e.passos.length >= PASSOS_COMEMORA ? 'comemora' : 'enviou',
        )
        break
      }
      case 'falhou':
        if (e.conversaId) falhouEm.set(e.conversaId, agora())
        deps.reage(e.agenteId, 'murcha')
        break
      case 'parada':
        deps.reage(e.agenteId, 'suspira')
        break
    }
  }

  return {
    processa(a: Aviso) {
      switch (a.tipo) {
        case 'mensagem': {
          const m = a.mensagem
          if (m.autorTipo !== 'pessoa' || m.threadId || deps.aberta() === a.conversaId) break
          uma(`ms:${m.id}`, 'ok', deps.conversa(a.conversaId)?.agenteId, 'chegou-mensagem')
          break
        }
        case 'execucao':
          execucao(a.execucao)
          break
        case 'aprovacao': {
          const ap = a.aprovacao
          if (ap.estado === 'pendente') uma(`ap:${ap.id}`, 'pendente', ap.agenteId, 'espera-resposta')
          else if (ap.estado === 'aprovada') uma(`ap:${ap.id}`, 'ok', ap.agenteId, 'concorda')
          else if (ap.estado === 'recusada') uma(`ap:${ap.id}`, 'nao', ap.agenteId, 'encolhe')
          break
        }
        case 'memoria':
          if (!a.removida && a.memoria.estado === 'ativa')
            uma(`me:${a.memoria.id}`, 'ok', a.memoria.agenteId, 'olha-diagonal')
          break
        case 'tarefa':
          if (a.tarefa.estado === 'feita') {
            if (!visto.has(`ta:${a.tarefa.id}|feita`)) deps.espia(a.tarefa.agenteId ?? '')
            uma(`ta:${a.tarefa.id}`, 'feita', a.tarefa.agenteId, 'pulinho')
          } else visto.delete(`ta:${a.tarefa.id}|feita`) // reaberta: concluir de novo reage de novo
          break
        case 'entrega':
          if (!visto.has(`en:${a.entrega.id}|ok`)) deps.espia(a.entrega.agenteId)
          uma(`en:${a.entrega.id}`, 'ok', a.entrega.agenteId, 'orgulhoso')
          break
        case 'delegacao':
          uma(`de:${a.delegacao.id}`, 'ok', a.delegacao.paraAgenteId, 'inclina-curioso')
          break
      }
    },
  }
}

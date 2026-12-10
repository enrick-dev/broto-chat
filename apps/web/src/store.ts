import type { Aprovacao, Aviso, Execucao } from '@broto/tipos'
import { useSyncExternalStore } from 'react'
import { api, type Conta, type Painel } from './api'

/**
 * Estado global mínimo: a conta, o painel do workspace aberto e as execuções em curso. O SSE
 * mantém tudo em dia; telas que precisam de mais (mensagens, tarefas) ouvem os avisos.
 */
export interface Estado {
  conta: Conta | null
  ws: string | null
  painel: Painel | null
  execucoes: Record<string, Execucao>
  aberta: string | null
  conexao: 'ligada' | 'caiu' | 'nenhuma'
}

let estado: Estado = { conta: null, ws: null, painel: null, execucoes: {}, aberta: null, conexao: 'nenhuma' }
const ouvintes = new Set<() => void>()
const ouvintesAviso = new Set<(a: Aviso) => void>()

export const pega = () => estado
export function muda(f: (e: Estado) => Partial<Estado>) {
  estado = { ...estado, ...f(estado) }
  for (const o of ouvintes) o()
}

export function useEstado<T>(sel: (e: Estado) => T): T {
  return useSyncExternalStore(
    (f) => {
      ouvintes.add(f)
      return () => ouvintes.delete(f)
    },
    () => sel(estado),
  )
}

/** Recebe todos os avisos do workspace (telas que mostram mensagens, tarefas…). */
export function ouveAvisos(f: (a: Aviso) => void) {
  ouvintesAviso.add(f)
  return () => {
    ouvintesAviso.delete(f)
  }
}

const mudaPainel = (f: (p: Painel) => Partial<Painel>) =>
  muda((e) => (e.painel ? { painel: { ...e.painel, ...f(e.painel) } } : {}))

function aplica(a: Aviso) {
  switch (a.tipo) {
    case 'agente':
      mudaPainel((p) => ({
        agentes: p.agentes.some((x) => x.id === a.agente.id)
          ? p.agentes.map((x) => (x.id === a.agente.id ? a.agente : x)).filter((x) => !x.arquivado)
          : [...p.agentes, a.agente],
      }))
      break
    case 'conversa':
      mudaPainel((p) => ({
        conversas: p.conversas.some((x) => x.id === a.conversa.id)
          ? p.conversas.map((x) => (x.id === a.conversa.id ? { ...x, ...a.conversa } : x))
          : [...p.conversas, a.conversa],
      }))
      break
    case 'mensagem': {
      if (a.mensagem.threadId) break
      const minha = a.mensagem.autorTipo === 'pessoa' && a.mensagem.autorId === estado.conta?.pessoa?.id
      mudaPainel((p) => ({
        conversas: p.conversas.map((c) =>
          c.id === a.conversaId
            ? {
                ...c,
                ultimaEm: a.mensagem.criadoEm,
                naoLidas: estado.aberta === c.id || minha ? 0 : (c.naoLidas ?? 0) + 1,
              }
            : c,
        ),
      }))
      break
    }
    case 'aprovacao':
      mudaPainel((p) => ({
        aprovacoes:
          a.aprovacao.estado === 'pendente'
            ? [a.aprovacao, ...p.aprovacoes.filter((x) => x.id !== a.aprovacao.id)]
            : p.aprovacoes.filter((x) => x.id !== a.aprovacao.id),
      }))
      break
    case 'habilidade':
      mudaPainel((p) => ({
        habilidades: a.removida
          ? p.habilidades.filter((h) => h.id !== a.habilidade.id)
          : p.habilidades.some((h) => h.id === a.habilidade.id)
            ? p.habilidades.map((h) => (h.id === a.habilidade.id ? a.habilidade : h))
            : [...p.habilidades, a.habilidade],
      }))
      break
    case 'conexao':
      mudaPainel((p) => ({
        conexoes: a.removida
          ? p.conexoes.filter((c) => c.id !== a.conexao.id)
          : p.conexoes.some((c) => c.id === a.conexao.id)
            ? p.conexoes.map((c) => (c.id === a.conexao.id ? a.conexao : c))
            : [...p.conexoes, a.conexao],
      }))
      break
    case 'execucao':
      muda((e) => {
        const x = { ...e.execucoes }
        if (['pronta', 'falhou', 'parada'].includes(a.execucao.estado)) delete x[a.execucao.id]
        else x[a.execucao.id] = a.execucao
        return { execucoes: x }
      })
      break
  }
  for (const o of ouvintesAviso) o(a)
}

let fonte: EventSource | null = null

/** Abre um workspace: carrega o painel e liga o tempo real. */
export async function abreWorkspace(ws: string) {
  if (estado.ws === ws && estado.painel) return
  fonte?.close()
  muda(() => ({ ws, painel: null, execucoes: {} }))
  const [painel, ativas] = await Promise.all([api.painel(ws), api.execucoes(ws, 'na_fila,rodando,esperando')])
  muda(() => ({ painel, execucoes: Object.fromEntries(ativas.map((x) => [x.id, x])) }))
  fonte = new EventSource(`/api/w/${ws}/eventos`)
  fonte.addEventListener('aviso', (ev) => aplica(JSON.parse((ev as MessageEvent).data) as Aviso))
  fonte.addEventListener('pronto', () => {
    if (estado.conexao === 'caiu') recarrega()
    muda(() => ({ conexao: 'ligada' }))
  })
  fonte.onerror = () => muda(() => ({ conexao: 'caiu' }))
}

export async function recarrega() {
  const ws = estado.ws
  if (!ws) return
  const painel = await api.painel(ws)
  muda(() => ({ painel }))
}

export function fechaWorkspace() {
  fonte?.close()
  fonte = null
  muda(() => ({ ws: null, painel: null, execucoes: {}, conexao: 'nenhuma' }))
}

export const pendentesDe = (aprovacoes: Aprovacao[], conversaId: string) =>
  aprovacoes.filter((a) => a.conversaId === conversaId)

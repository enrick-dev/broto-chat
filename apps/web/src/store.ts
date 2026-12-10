import type { Aprovacao, Aviso, EstadoTela, Execucao } from '@broto/tipos'
import { useSyncExternalStore } from 'react'
import { api, type Caixa, type Conta, type Painel } from './api'
import { reage } from './ui/Broto'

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
  /** caixa de entrada da pessoa: o que aconteceu e pode precisar dela */
  caixa: Caixa | null
  /** quem assiste ou assumiu a tela de cada agente (maquina:agente) */
  telas: Record<string, EstadoTela>
}

let estado: Estado = {
  conta: null,
  ws: null,
  painel: null,
  execucoes: {},
  aberta: null,
  conexao: 'nenhuma',
  caixa: null,
  telas: {},
}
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

/** O que já reagiu, para um aviso repetido (o SSE reenvia ao reconectar) não repetir o gesto. */
const visto = new Map<string, string>()
function uma(chave: string, valor: string, agenteId: string | null | undefined, reacao: string) {
  if (!agenteId || visto.get(chave) === valor) return
  if (visto.size > 2000) visto.clear()
  visto.set(chave, valor)
  reage(agenteId, reacao)
}

/**
 * Os Brotos reagem ao que acontece com o agente deles: uma aprovação concedida deixa feliz,
 * uma recusa deixa triste, uma memória nova vira piscadinha, uma entrega anima.
 */
function reacoes(a: Aviso) {
  switch (a.tipo) {
    case 'aprovacao':
      if (a.aprovacao.estado === 'aprovada')
        uma(`ap:${a.aprovacao.id}`, 'ok', a.aprovacao.agenteId, 'heureux')
      else if (a.aprovacao.estado === 'recusada')
        uma(`ap:${a.aprovacao.id}`, 'nao', a.aprovacao.agenteId, 'triste')
      break
    case 'memoria':
      if (!a.removida && a.memoria.estado === 'ativa')
        uma(`me:${a.memoria.id}`, 'ok', a.memoria.agenteId, 'piscadinha')
      break
    case 'tarefa':
      if (a.tarefa.estado === 'feita') uma(`ta:${a.tarefa.id}`, 'feita', a.tarefa.agenteId, 'heureux')
      else visto.set(`ta:${a.tarefa.id}`, a.tarefa.estado)
      break
    case 'entrega':
      uma(`en:${a.entrega.id}`, 'ok', a.entrega.agenteId, 'excite')
      break
  }
}

/** A caixa é montada no servidor; recarrega um pouco depois de qualquer novidade que entre nela. */
let relogioCaixa: ReturnType<typeof setTimeout> | undefined
export function recarregaCaixa(ja = false) {
  clearTimeout(relogioCaixa)
  relogioCaixa = setTimeout(
    () => {
      const ws = estado.ws
      if (!ws) return
      api
        .caixa(ws)
        .then((caixa) => estado.ws === ws && muda(() => ({ caixa })))
        .catch(() => {})
    },
    ja ? 0 : 700,
  )
}
const MEXE_NA_CAIXA = new Set(['aprovacao', 'mensagem', 'execucao', 'entrega', 'tarefa', 'pagina'])

function aplica(a: Aviso) {
  reacoes(a)
  if (MEXE_NA_CAIXA.has(a.tipo) && (a.tipo !== 'execucao' || a.execucao.estado === 'falhou')) recarregaCaixa()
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
                previa: {
                  texto: a.mensagem.texto.slice(0, 160),
                  autorTipo: a.mensagem.autorTipo,
                  autorId: a.mensagem.autorId,
                },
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
    case 'maquina':
      mudaPainel((p) => ({
        maquinas: a.removida
          ? p.maquinas.filter((m) => m.id !== a.maquina.id)
          : p.maquinas.some((m) => m.id === a.maquina.id)
            ? p.maquinas.map((m) => (m.id === a.maquina.id ? a.maquina : m))
            : [...p.maquinas, a.maquina],
        ...(a.removida
          ? { agentes: p.agentes.map((x) => (x.maquinaId === a.maquina.id ? { ...x, maquinaId: null } : x)) }
          : {}),
      }))
      break
    case 'tela':
      muda((e) => ({ telas: { ...e.telas, [`${a.tela.maquinaId}:${a.tela.agenteId}`]: a.tela } }))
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
  muda(() => ({ ws, painel: null, execucoes: {}, caixa: null }))
  const [painel, ativas] = await Promise.all([api.painel(ws), api.execucoes(ws, 'na_fila,rodando,esperando')])
  muda(() => ({ painel, execucoes: Object.fromEntries(ativas.map((x) => [x.id, x])) }))
  recarregaCaixa(true)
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

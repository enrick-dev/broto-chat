import type { Aprovacao, Aviso, EstadoTela, Execucao, Permissao, Preferencias } from '@broto/tipos'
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
  /** avisos e arrumação das conversas desta pessoa neste workspace */
  prefs: Preferencias | null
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
  prefs: null,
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

/** Muda as preferências na hora e salva no servidor (volta se der errado). */
export async function mudaPrefs(f: (p: Preferencias) => Preferencias) {
  const ws = estado.ws
  const antes = estado.prefs
  if (!ws || !antes) return
  const novas = f(antes)
  muda(() => ({ prefs: novas }))
  await api.salvaPreferencias(ws, novas).catch(() => muda(() => ({ prefs: antes })))
}

/** Liga ou desliga um id numa das listas das conversas (fixadas, silenciadas, arquivadas). */
export const alternaConversa = (lista: keyof Preferencias['conversas'], id: string) =>
  mudaPrefs((p) => {
    const atual = p.conversas[lista]
    return {
      ...p,
      conversas: {
        ...p.conversas,
        [lista]: atual.includes(id) ? atual.filter((x) => x !== id) : [...atual, id],
      },
    }
  })

/** Em silêncio agora, pelo relógio deste aparelho no fuso do workspace? */
function emSilencio(p: Preferencias) {
  const s = p.notificacoes.silencio
  if (!s) return false
  const fuso = estado.painel?.workspace.ajustes.fuso
  const agora = new Date().toLocaleTimeString('en-GB', { timeZone: fuso, hour: '2-digit', minute: '2-digit' })
  return s.de <= s.ate ? agora >= s.de && agora < s.ate : agora >= s.de || agora < s.ate
}

/** Aviso do navegador para o que a pessoa escolheu, com a aba em segundo plano. */
function avisoDoNavegador(a: Aviso) {
  const p = estado.prefs
  if (!p?.notificacoes.navegador || typeof Notification === 'undefined') return
  if (Notification.permission !== 'granted' || !document.hidden || emSilencio(p)) return
  const nome = (id: string | null | undefined) =>
    estado.painel?.agentes.find((x) => x.id === id)?.nome ?? 'Um agente'
  const t = p.notificacoes.tipos
  let titulo = ''
  let corpo = ''
  if (a.tipo === 'aprovacao' && a.aprovacao.estado === 'pendente' && t.aprovacoes) {
    titulo = `${nome(a.aprovacao.agenteId)} pede seu ok`
    corpo = a.aprovacao.titulo
  } else if (a.tipo === 'execucao' && a.execucao.estado === 'falhou' && t.falhas) {
    titulo = `${nome(a.execucao.agenteId)} não conseguiu`
    corpo = a.execucao.titulo
  } else if (a.tipo === 'entrega' && t.entregas) {
    titulo = `${nome(a.entrega.agenteId)} entregou`
    corpo = a.entrega.titulo
  } else if (a.tipo === 'mensagem' && a.mensagem.autorTipo === 'agente' && t.mencoes) {
    const primeiro = estado.conta?.pessoa?.nome.split(' ')[0]
    if (!primeiro || p.conversas.silenciadas.includes(a.conversaId)) return
    if (!new RegExp(`@${primeiro}\\b`, 'iu').test(a.mensagem.texto)) return
    titulo = `${nome(a.mensagem.autorId)} mencionou você`
    corpo = a.mensagem.texto.slice(0, 140)
  }
  if (!titulo) return
  try {
    const n = new Notification(titulo, { body: corpo, tag: titulo })
    n.onclick = () => {
      window.focus()
      n.close()
    }
  } catch {}
}

function aplica(a: Aviso) {
  reacoes(a)
  avisoDoNavegador(a)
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
    case 'setor':
      mudaPainel((p) => ({
        setores: (a.removido
          ? p.setores.filter((s) => s.id !== a.setor.id)
          : p.setores.some((s) => s.id === a.setor.id)
            ? p.setores.map((s) => (s.id === a.setor.id ? a.setor : s))
            : [...p.setores, a.setor]
        ).sort((x, y) => x.ordem - y.ordem || x.criadoEm - y.criadoEm),
        ...(a.removido
          ? { agentes: p.agentes.map((x) => (x.setorId === a.setor.id ? { ...x, setorId: null } : x)) }
          : {}),
      }))
      break
    case 'cargoTime':
      mudaPainel((p) => ({
        cargosTime: a.removido
          ? p.cargosTime.filter((c) => c.id !== a.cargo.id)
          : p.cargosTime.some((c) => c.id === a.cargo.id)
            ? p.cargosTime.map((c) => (c.id === a.cargo.id ? a.cargo : c))
            : [...p.cargosTime, a.cargo],
      }))
      break
    case 'membros':
    case 'workspace':
      // cargos, permissões, limites ou ajustes mudaram: o painel diz de novo o que esta pessoa pode
      recarregaPainelLogo()
      break
    case 'proposta':
      mudaPainel((p) => ({
        propostas:
          a.proposta.estado === 'aberta'
            ? [a.proposta, ...(p.propostas ?? []).filter((x) => x.id !== a.proposta.id)]
            : (p.propostas ?? []).filter((x) => x.id !== a.proposta.id),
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
  muda(() => ({ ws, painel: null, execucoes: {}, caixa: null, prefs: null }))
  const [painel, ativas, prefs] = await Promise.all([
    api.painel(ws),
    api.execucoes(ws, 'na_fila,rodando,esperando'),
    api.preferencias(ws).catch(() => null),
  ])
  muda(() => ({ painel, prefs, execucoes: Object.fromEntries(ativas.map((x) => [x.id, x])) }))
  recarregaCaixa(true)
  fonte = new EventSource(`/api/w/${ws}/eventos`)
  fonte.addEventListener('aviso', (ev) => aplica(JSON.parse((ev as MessageEvent).data) as Aviso))
  fonte.addEventListener('pronto', () => {
    if (estado.conexao === 'caiu') recarrega()
    muda(() => ({ conexao: 'ligada' }))
  })
  fonte.onerror = () => muda(() => ({ conexao: 'caiu' }))
}

let relogioPainel: ReturnType<typeof setTimeout> | undefined
function recarregaPainelLogo() {
  clearTimeout(relogioPainel)
  relogioPainel = setTimeout(() => recarrega().catch(() => {}), 400)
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

/** Esta pessoa pode isso neste workspace? */
export const usePode = (p: Permissao) => useEstado((e) => e.painel?.permissoes.includes(p) ?? false)
export const pode = (p: Permissao) => estado.painel?.permissoes.includes(p) ?? false

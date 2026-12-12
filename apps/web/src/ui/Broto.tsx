import { ESTADO_BROTO, type EstadoAgente, EXPRESSOES_BROTO, NOME_EXPRESSAO } from '@broto/tipos'
import { useEffect, useRef, useSyncExternalStore } from 'react'
import type { BrotoPetElement } from '../broto.d'
import { criarAgendador } from './agendador'
import { criarReator, type OpcoesReage } from './reator'
import { temperamento } from './temperamento'

/** A cor de cada Broto em hexadecimal, para o nome do autor e outros detalhes de texto. */
export const COR_HEX: Record<string, string> = {
  ouro: '#f2c94c',
  orange: '#ff8a3d',
  rose: '#ff6fa8',
  violet: '#9b7bff',
  bleu: '#4a95ff',
  turquoise: '#2ec4b6',
  vert: '#34c77b',
  ambre: '#ffb547',
}

/**
 * Ponto único das reações de um agente (lista, conversa, galeria): prioridade, intervalo
 * mínimo e troca pelo temperamento. Eventos vão para todos os Brotos do agente; `so` toca
 * num só (ponteiro em cima de um card). Expressões antigas (`heureux`, `swirl`) passam direto.
 */
const reator = criarReator()
const agendador = criarAgendador()

export function reage(agenteId: string, reacao: string, opcoes?: OpcoesReage) {
  return reator.reage(agenteId, reacao, opcoes)
}

/**
 * Agentes dormindo que a pessoa acordou ao começar a escrever para eles (#554): ficam de olhos
 * abertos enquanto ela digita e um pouco depois, e voltam a dormir sozinhos.
 */
export const ACORDADO_MS = 15000
const acordados = new Map<string, ReturnType<typeof setTimeout>>()
const ouvemAcordar = new Set<() => void>()
const avisaAcordar = () => {
  for (const f of ouvemAcordar) f()
}

/** Abre os olhos dos Brotos do agente; devolve se ele estava dormindo (acabou de acordar). */
export function acorda(agenteId: string): boolean {
  const antes = acordados.get(agenteId)
  if (antes !== undefined) clearTimeout(antes)
  acordados.set(
    agenteId,
    setTimeout(() => {
      acordados.delete(agenteId)
      avisaAcordar()
    }, ACORDADO_MS),
  )
  if (antes === undefined) avisaAcordar()
  return antes === undefined
}

function useAcordado(agenteId: string | undefined) {
  return useSyncExternalStore(
    (f) => {
      ouvemAcordar.add(f)
      return () => ouvemAcordar.delete(f)
    },
    () => (agenteId ? acordados.has(agenteId) : false),
    () => false,
  )
}

/** Brotos vivos no agendador (para o espreguiçar na volta). */
const vivos = new Set<{ agenteId: string; el: HTMLElement | null }>()
const VOLTA_LONGA_MS = 30 * 60 * 1000
let ociosoDesde = 0

function espreguica() {
  const lista = [...vivos].filter((v) => v.el)
  for (let i = 0; i < 2 && lista.length; i++) {
    const v = lista.splice(Math.floor(Math.random() * lista.length), 1)[0]
    if (v) reage(v.agenteId, 'espreguica', { prioridade: 'ocioso', so: v.el })
  }
}

/** `espiadinha` em até 2 Brotos visíveis de outros agentes (alguém fez algo: entrega, tarefa feita). */
export function espiadinha(origem: string) {
  const vh = typeof innerHeight === 'number' ? innerHeight : 0
  const vw = typeof innerWidth === 'number' ? innerWidth : 0
  const porAgente = new Map<string, HTMLElement>()
  for (const v of vivos) {
    if (v.agenteId === origem || !v.el || !v.el.isConnected || porAgente.has(v.agenteId)) continue
    const r = v.el.getBoundingClientRect()
    if (r.width > 0 && r.bottom > 0 && r.right > 0 && r.top < vh && r.left < vw)
      porAgente.set(v.agenteId, v.el)
  }
  const lista = [...porAgente]
  for (let i = 0; i < 2 && lista.length; i++) {
    const [id, el] = lista.splice(Math.floor(Math.random() * lista.length), 1)[0] as [string, HTMLElement]
    reage(id, 'espiadinha', { prioridade: 'ocioso', so: el })
  }
}

/**
 * Ocioso: sem ponteiro, teclado ou toque por 20s, os Brotos em repouso congelam numa pose.
 * Cada <broto-pet> tem seu laço de animação (~30 quadros por segundo) e o app aberto parado
 * gastava CPU e GPU à toa (#155). Qualquer atividade os acorda.
 */
const OCIOSO_MS = 20000
let ocioso = false
let relogioOcioso: ReturnType<typeof setTimeout> | undefined
const assinantes = new Set<() => void>()

function muda(v: boolean) {
  if (ocioso === v) return
  ocioso = v
  if (v) ociosoDesde = Date.now()
  else if (ociosoDesde && Date.now() - ociosoDesde > VOLTA_LONGA_MS) setTimeout(espreguica, 400)
  for (const f of assinantes) f()
}

function atividade() {
  muda(false)
  clearTimeout(relogioOcioso)
  relogioOcioso = setTimeout(() => muda(true), OCIOSO_MS)
}

function assina(f: () => void) {
  if (assinantes.size === 0 && typeof window !== 'undefined') {
    for (const e of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'focus'])
      window.addEventListener(e, atividade, { passive: true })
    atividade()
  }
  assinantes.add(f)
  return () => {
    assinantes.delete(f)
    if (assinantes.size === 0 && typeof window !== 'undefined') {
      for (const e of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'focus'])
        window.removeEventListener(e, atividade)
      clearTimeout(relogioOcioso)
      ocioso = false
    }
  }
}

function useOcioso() {
  return useSyncExternalStore(
    assina,
    () => ocioso,
    () => false,
  )
}

/** O Broto animado (Web Component do broto-chat-mascot). */
export function Broto({
  cor = 'ouro',
  estado: estadoDoAgente = 'parado',
  tamanho = 28,
  seguir = false,
  expressao,
  olhar,
  interativo = false,
  agenteId,
  reacao,
}: {
  cor?: string
  estado?: EstadoAgente
  tamanho?: number
  seguir?: boolean
  /** expressão de repouso (a personalidade do agente) */
  expressao?: string | undefined
  /** olhar parado: cima, baixo, esquerda, direita */
  olhar?: string | undefined
  /** reage ao ponteiro: atento, feliz no clique, contente com carinho */
  interativo?: boolean
  /** recebe as reações deste agente */
  agenteId?: string | undefined
  /** reação ao montar (um agente que acabou de nascer, por exemplo) */
  reacao?: string | undefined
}) {
  const ref = useRef<BrotoPetElement>(null)
  const caixa = useRef<HTMLSpanElement>(null)
  // a pessoa escrevendo acorda o agente dormindo (só a cara: o estado real não muda)
  const acordado = useAcordado(agenteId)
  const estado = acordado && estadoDoAgente === 'dormindo' ? 'parado' : estadoDoAgente
  const congela = useOcioso() && estado === 'parado' && !interativo
  const foraDaTela = useRef(false)
  const dados = useRef({ estado, tamanho, congela, expressao })
  dados.current = { estado, tamanho, congela, expressao }
  // reações do agente (eventos, ponteiro, gestos ociosos)
  useEffect(() => {
    if (!agenteId) return
    return reator.registra(agenteId, {
      el: caixa.current,
      toca: (r) => ref.current?.reage?.(r),
      temperamento: () => temperamento(agenteId, dados.current.expressao),
    })
  }, [agenteId])
  // fora da tela não gasta gesto
  useEffect(() => {
    const el = caixa.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const o = new IntersectionObserver((es) => {
      for (const e of es) foraDaTela.current = !e.isIntersecting
    })
    o.observe(el)
    return () => o.disconnect()
  }, [])
  // gestos ociosos: só Broto de agente, 24 px ou mais e acordado
  useEffect(() => {
    if (!agenteId || tamanho < 24 || congela) return
    const v = { agenteId, el: caixa.current }
    vivos.add(v)
    const tira = agendador.registra({
      temperamento: () => temperamento(agenteId, dados.current.expressao),
      estado: () => ({
        congelado: dados.current.congela,
        foraDaTela: foraDaTela.current,
        tamanho: dados.current.tamanho,
        ocupado: dados.current.estado === 'pensando' || dados.current.estado === 'trabalhando',
        dormindo: dados.current.estado === 'dormindo',
        reacaoEventoEm: reator.ultimoEvento(agenteId),
      }),
      gesto: (id) => {
        const e = dados.current.estado
        if (
          e === 'parado' ||
          e === 'esperando' ||
          e === 'pensando' ||
          e === 'trabalhando' ||
          e === 'dormindo'
        )
          reage(agenteId, id, { prioridade: 'ocioso', so: caixa.current })
      },
    })
    return () => {
      vivos.delete(v)
      tira()
    }
  }, [agenteId, tamanho, congela])
  // cliques rápidos (3 em 1 s) no Broto deixam o agente bravo
  useEffect(() => {
    const el = ref.current
    if (!agenteId || !interativo || !el) return
    let toques: number[] = []
    const f = () => {
      const t = Date.now()
      toques = [...toques.filter((x) => t - x < 1000), t]
      if (toques.length >= 3) {
        toques = []
        reage(agenteId, 'bravo', { so: caixa.current })
      }
    }
    el.addEventListener('broto-toque', f)
    return () => el.removeEventListener('broto-toque', f)
  }, [agenteId, interativo])
  useEffect(() => {
    if (!reacao) return
    // o elemento termina de montar no próximo quadro
    const t = setTimeout(() => ref.current?.reage?.(reacao), 120)
    return () => clearTimeout(t)
  }, [reacao])
  return (
    <span
      ref={caixa}
      className={`broto ${interativo ? 'broto-interativo' : ''}`}
      style={{ width: tamanho, height: tamanho }}
      aria-hidden="true"
    >
      <broto-pet
        key={congela ? 'congelado' : 'vivo'}
        ref={ref}
        frozen={congela ? 0 : undefined}
        color={cor}
        state={ESTADO_BROTO[estado] ?? 'idle'}
        size={tamanho}
        follow={seguir || undefined}
        interactive={interativo || undefined}
        {...(expressao ? { expression: expressao } : {})}
        {...(olhar ? { look: olhar } : {})}
        {...(agenteId ? { semente: agenteId } : {})}
      />
    </span>
  )
}

/** Escolha da personalidade: cada expressão aparece no próprio Broto do agente. */
export function EscolheExpressao({
  cor,
  valor,
  muda,
  previa,
  colunas = 3,
}: {
  cor: string
  valor: string
  muda: (e: string) => void
  /** ao passar o mouse, o Broto grande mostra a personalidade antes de escolher */
  previa?: (e: string | null) => void
  colunas?: number
}) {
  return (
    <fieldset
      className="expressoes"
      aria-label="Personalidade do Broto"
      style={{ gridTemplateColumns: `repeat(${colunas}, minmax(0, 1fr))` }}
      onMouseLeave={() => previa?.(null)}
    >
      {EXPRESSOES_BROTO.map((e) => (
        <button
          key={e}
          type="button"
          aria-pressed={valor === e}
          className={valor === e ? 'sel' : ''}
          onClick={() => muda(e)}
          onMouseEnter={() => previa?.(e)}
          onFocus={() => previa?.(e)}
          onBlur={() => previa?.(null)}
        >
          <Broto cor={cor} expressao={e} tamanho={44} />
          <span>{NOME_EXPRESSAO[e]}</span>
        </button>
      ))}
    </fieldset>
  )
}

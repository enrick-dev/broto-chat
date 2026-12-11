import {
  type KeyboardEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import { Icone } from './Icone'

/**
 * Os controles de escolha do broto.chat, desenhados aqui em vez dos do navegador: lista
 * (no lugar do <select>), data, hora e número. Todos abrem um balão próprio, preso ao botão,
 * que vira para cima quando falta espaço embaixo e fecha com Esc ou clicando fora.
 */

// ---- balão: posicionado no body (não é cortado por quem rola) e preso ao botão

export function useBalao(aberto: boolean, fecha: () => void, ancora: React.RefObject<HTMLElement | null>) {
  const balao = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ top: number; left: number; minWidth: number; acima: boolean } | null>(null)

  const posiciona = useCallback(() => {
    const a = ancora.current
    const b = balao.current
    if (!a) return
    const r = a.getBoundingClientRect()
    const alto = b?.offsetHeight ?? 280
    const largo = b?.offsetWidth ?? r.width
    const embaixo = window.innerHeight - r.bottom
    const acima = embaixo < alto + 12 && r.top > embaixo
    const left = Math.max(8, Math.min(r.left, window.innerWidth - largo - 8))
    setPos({ top: acima ? r.top - alto - 6 : r.bottom + 6, left, minWidth: r.width, acima })
  }, [ancora])

  useLayoutEffect(() => {
    if (!aberto) {
      setPos(null)
      return
    }
    posiciona()
    // mede de novo depois de desenhar (a altura real do balão)
    const q = requestAnimationFrame(posiciona)
    return () => cancelAnimationFrame(q)
  }, [aberto, posiciona])

  useEffect(() => {
    if (!aberto) return
    const fora = (e: PointerEvent) => {
      const t = e.target as Node
      if (balao.current?.contains(t) || ancora.current?.contains(t)) return
      fecha()
    }
    const rola = (e: Event) => {
      if (balao.current?.contains(e.target as Node)) return
      posiciona()
    }
    // Esc com o foco dentro do balão (ex.: colunas de hora) fecha e devolve o foco ao botão
    const esc = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || !balao.current?.contains(document.activeElement)) return
      // o Esc é do balão: sem isto, um Modal por baixo (escuta na window) fecharia junto
      e.stopPropagation()
      fecha()
      ancora.current?.focus()
    }
    document.addEventListener('pointerdown', fora, true)
    document.addEventListener('keydown', esc)
    window.addEventListener('scroll', rola, true)
    window.addEventListener('resize', posiciona)
    return () => {
      document.removeEventListener('pointerdown', fora, true)
      document.removeEventListener('keydown', esc)
      window.removeEventListener('scroll', rola, true)
      window.removeEventListener('resize', posiciona)
    }
  }, [aberto, fecha, posiciona, ancora])

  return { balao, pos }
}

export function Balao({
  aberto,
  pos,
  balao,
  children,
  className = '',
  rotulo,
  id,
  papel = 'dialog',
}: {
  aberto: boolean
  pos: ReturnType<typeof useBalao>['pos']
  balao: React.RefObject<HTMLDivElement | null>
  children: ReactNode
  className?: string
  rotulo: string
  id?: string
  papel?: 'dialog' | 'listbox'
}) {
  if (!aberto || typeof document === 'undefined') return null
  const props = {
    ref: balao,
    id,
    'aria-label': rotulo,
    className: `balao ${pos?.acima ? 'acima' : ''} ${className}`,
    style: pos
      ? { top: pos.top, left: pos.left, minWidth: pos.minWidth }
      : { top: -9999, left: -9999, visibility: 'hidden' as const },
  }
  return createPortal(
    papel === 'listbox' ? (
      <div role="listbox" {...props}>
        {children}
      </div>
    ) : (
      <div role="dialog" {...props}>
        {children}
      </div>
    ),
    document.body,
  )
}

// ---- lista (o <select> do broto.chat)

export interface Opcao<T extends string = string> {
  valor: T
  rotulo: string
  /** segunda linha, mais apagada */
  sub?: string
  /** algo antes do rótulo: um Broto, um ícone */
  marca?: ReactNode
  /** título do grupo (opções seguidas com o mesmo grupo ficam juntas) */
  grupo?: string
  desativada?: boolean
}

export function Escolha<T extends string>({
  valor,
  opcoes,
  muda,
  rotulo,
  vazio = 'Escolha',
  tamanho = 'm',
  variante = 'campo',
  cheia = false,
  desativado = false,
  className = '',
}: {
  valor: T
  opcoes: Opcao<T>[]
  muda: (v: T) => void
  /** para leitores de tela */
  rotulo: string
  /** texto quando o valor não está nas opções */
  vazio?: string
  tamanho?: 'p' | 'm'
  /** campo: com borda, como um input; fantasma: só o texto e a seta (dentro de outra caixa) */
  variante?: 'campo' | 'fantasma'
  /** ocupa a largura toda */
  cheia?: boolean
  desativado?: boolean
  className?: string
}) {
  const [aberto, setAberto] = useState(false)
  const [ativo, setAtivo] = useState(0)
  const botao = useRef<HTMLButtonElement>(null)
  const id = useId()
  const fecha = useCallback(() => setAberto(false), [])
  const { balao, pos } = useBalao(aberto, fecha, botao)
  const atual = opcoes.find((o) => o.valor === valor)
  const busca = useRef({ texto: '', ate: 0 })

  const abre = () => {
    if (desativado) return
    setAtivo(
      Math.max(
        0,
        opcoes.findIndex((o) => o.valor === valor),
      ),
    )
    setAberto(true)
  }
  const escolhe = (o: Opcao<T>) => {
    if (o.desativada) return
    muda(o.valor)
    setAberto(false)
    botao.current?.focus()
  }
  const anda = (de: number, passo: number) => {
    for (let i = 1; i <= opcoes.length; i++) {
      const j = (de + passo * i + opcoes.length) % opcoes.length
      if (!opcoes[j]?.desativada) return j
    }
    return de
  }

  // a opção ativa fica visível ao andar pelo teclado
  useEffect(() => {
    if (!aberto) return
    balao.current?.querySelector(`[data-i="${ativo}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [ativo, aberto, balao])

  const teclas = (e: KeyboardEvent) => {
    if (desativado) return
    const k = e.key
    if (!aberto) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(k)) {
        e.preventDefault()
        abre()
      }
      return
    }
    if (k === 'Escape' || k === 'Tab') {
      if (k === 'Escape') e.preventDefault()
      setAberto(false)
    } else if (k === 'ArrowDown') {
      e.preventDefault()
      setAtivo((i) => anda(i, 1))
    } else if (k === 'ArrowUp') {
      e.preventDefault()
      setAtivo((i) => anda(i, -1))
    } else if (k === 'Home' || k === 'End') {
      e.preventDefault()
      setAtivo(k === 'Home' ? anda(-1, 1) : anda(opcoes.length, -1))
    } else if (k === 'Enter' || k === ' ') {
      e.preventDefault()
      const o = opcoes[ativo]
      if (o) escolhe(o)
    } else if (k.length === 1) {
      // digitar pula para a opção que começa com o que foi digitado
      const agora = Date.now()
      busca.current = {
        texto: (agora < busca.current.ate ? busca.current.texto : '') + k.toLowerCase(),
        ate: agora + 700,
      }
      const i = opcoes.findIndex(
        (o) => !o.desativada && o.rotulo.toLowerCase().startsWith(busca.current.texto),
      )
      if (i >= 0) setAtivo(i)
    }
  }

  return (
    <>
      <button
        ref={botao}
        type="button"
        role="combobox"
        className={`escolha escolha-${variante} escolha-${tamanho} ${cheia ? 'cheia' : ''} ${aberto ? 'aberta' : ''} ${className}`}
        aria-haspopup="listbox"
        aria-expanded={aberto}
        aria-controls={aberto ? id : undefined}
        aria-label={`${rotulo}: ${atual?.rotulo ?? vazio}`}
        aria-activedescendant={aberto ? `${id}-${ativo}` : undefined}
        disabled={desativado}
        onClick={() => (aberto ? setAberto(false) : abre())}
        onKeyDown={teclas}
      >
        {atual?.marca && <span className="escolha-marca">{atual.marca}</span>}
        <span className={`escolha-texto ${atual ? '' : 'sem-valor'}`}>{atual?.rotulo ?? vazio}</span>
        <Icone nome="baixo" tamanho={14} className="escolha-seta" />
      </button>
      <Balao
        aberto={aberto}
        pos={pos}
        balao={balao}
        rotulo={rotulo}
        id={id}
        papel="listbox"
        className="balao-lista"
      >
        {opcoes.map((o, i) => {
          const grupo = o.grupo && o.grupo !== opcoes[i - 1]?.grupo ? o.grupo : null
          return (
            <div key={`${o.grupo ?? ''}${o.valor}`} role="presentation">
              {grupo && (
                <p className="balao-grupo" role="presentation">
                  {grupo}
                </p>
              )}
              {/* biome-ignore lint/a11y/useFocusableInteractive: o foco fica no botão; a ativa vem por aria-activedescendant */}
              <div
                id={`${id}-${i}`}
                data-i={i}
                role="option"
                aria-selected={o.valor === valor}
                aria-disabled={o.desativada || undefined}
                className={`balao-opcao ${i === ativo ? 'ativa' : ''} ${o.valor === valor ? 'sel' : ''} ${o.desativada ? 'desativada' : ''}`}
                onPointerEnter={() => !o.desativada && setAtivo(i)}
                onClick={() => escolhe(o)}
                onKeyDown={() => {}}
              >
                {o.marca && <span className="escolha-marca">{o.marca}</span>}
                <span className="balao-opcao-textos">
                  <span>{o.rotulo}</span>
                  {o.sub && <span className="balao-opcao-sub">{o.sub}</span>}
                </span>
                {o.valor === valor && <Icone nome="ok" tamanho={14} className="balao-opcao-ok" />}
              </div>
            </div>
          )
        })}
      </Balao>
    </>
  )
}

// ---- data

const doisDig = (n: number) => String(n).padStart(2, '0')
/** "2026-12-12" de um Date, no fuso local. */
export const diaIso = (d: Date) => `${d.getFullYear()}-${doisDig(d.getMonth() + 1)}-${doisDig(d.getDate())}`
const deIso = (s: string) => {
  const [a, m, d] = s.split('-').map(Number)
  return a && m && d ? new Date(a, m - 1, d) : null
}
const SEMANA = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S']

/** Escolher um dia num calendário. O valor é "AAAA-MM-DD" ou "" (sem data). */
export function DataEscolha({
  valor,
  muda,
  rotulo,
  vazio = 'Sem data',
  limpar = true,
  tamanho = 'm',
  desativado = false,
}: {
  valor: string
  muda: (v: string) => void
  rotulo: string
  vazio?: string
  /** mostra "Limpar" (voltar para sem data) */
  limpar?: boolean
  tamanho?: 'p' | 'm'
  desativado?: boolean
}) {
  const [aberto, setAberto] = useState(false)
  const botao = useRef<HTMLButtonElement>(null)
  const fecha = useCallback(() => setAberto(false), [])
  const { balao, pos } = useBalao(aberto, fecha, botao)
  const escolhido = deIso(valor)
  const [mes, setMes] = useState(() => {
    const d = escolhido ?? new Date()
    return new Date(d.getFullYear(), d.getMonth(), 1)
  })
  const [foco, setFoco] = useState<string>(valor || diaIso(new Date()))
  const hoje = diaIso(new Date())

  const dias = useMemo(() => {
    const inicio = new Date(mes)
    inicio.setDate(1 - inicio.getDay())
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(inicio)
      d.setDate(inicio.getDate() + i)
      return d
    })
  }, [mes])

  const abre = () => {
    if (desativado) return
    const d = escolhido ?? new Date()
    setMes(new Date(d.getFullYear(), d.getMonth(), 1))
    setFoco(diaIso(d))
    setAberto(true)
  }
  // o foco do teclado anda pelos dias e leva o mês junto
  useEffect(() => {
    if (!aberto) return
    const d = deIso(foco)
    if (d && (d.getMonth() !== mes.getMonth() || d.getFullYear() !== mes.getFullYear()))
      setMes(new Date(d.getFullYear(), d.getMonth(), 1))
    balao.current?.querySelector<HTMLButtonElement>(`[data-dia="${foco}"]`)?.focus()
  }, [foco, aberto, mes, balao])

  const escolhe = (s: string) => {
    muda(s)
    setAberto(false)
    botao.current?.focus()
  }
  const move = (dias: number) => {
    const d = deIso(foco) ?? new Date()
    d.setDate(d.getDate() + dias)
    setFoco(diaIso(d))
  }
  const teclas = (e: KeyboardEvent) => {
    const mapa: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }
    if (e.key in mapa) {
      e.preventDefault()
      move(mapa[e.key] ?? 0)
    } else if (e.key === 'PageUp' || e.key === 'PageDown') {
      e.preventDefault()
      const d = deIso(foco) ?? new Date()
      d.setMonth(d.getMonth() + (e.key === 'PageUp' ? -1 : 1))
      setFoco(diaIso(d))
    } else if (e.key === 'Escape') {
      e.preventDefault()
      setAberto(false)
      botao.current?.focus()
    }
  }
  const texto = escolhido
    ? escolhido
        .toLocaleDateString('pt-BR', {
          day: 'numeric',
          month: 'short',
          ...(escolhido.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}),
        })
        .replace(/\./g, '')
        .replace(/ de /g, ' ')
    : vazio

  return (
    <>
      <button
        ref={botao}
        type="button"
        className={`escolha escolha-campo escolha-${tamanho} ${aberto ? 'aberta' : ''}`}
        aria-haspopup="dialog"
        aria-expanded={aberto}
        aria-label={`${rotulo}: ${texto}`}
        disabled={desativado}
        onClick={() => (aberto ? setAberto(false) : abre())}
        onKeyDown={(e) => {
          if (!aberto && (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault()
            abre()
          }
        }}
      >
        <Icone nome="calendario" tamanho={14} className="escolha-icone" />
        <span className={`escolha-texto ${escolhido ? '' : 'sem-valor'}`}>{texto}</span>
        <Icone nome="baixo" tamanho={14} className="escolha-seta" />
      </button>
      <Balao aberto={aberto} pos={pos} balao={balao} rotulo={rotulo} className="balao-calendario">
        <div className="calendario-topo">
          <button
            type="button"
            className="botao-icone"
            aria-label="Mês anterior"
            onClick={() => setMes(new Date(mes.getFullYear(), mes.getMonth() - 1, 1))}
          >
            <Icone nome="esquerda" tamanho={15} />
          </button>
          <strong>
            {(() => {
              const t = mes.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
              return t.charAt(0).toUpperCase() + t.slice(1)
            })()}
          </strong>
          <button
            type="button"
            className="botao-icone"
            aria-label="Próximo mês"
            onClick={() => setMes(new Date(mes.getFullYear(), mes.getMonth() + 1, 1))}
          >
            <Icone nome="direita" tamanho={15} />
          </button>
        </div>
        {/* biome-ignore lint/a11y/useSemanticElements: grade de dias com navegação por setas */}
        <div className="calendario-grade" role="grid" onKeyDown={teclas} tabIndex={-1}>
          {SEMANA.map((s, i) => (
            <span key={`${s}${i}`} className="calendario-semana" aria-hidden="true">
              {s}
            </span>
          ))}
          {dias.map((d) => {
            const s = diaIso(d)
            const fora = d.getMonth() !== mes.getMonth()
            return (
              <button
                key={s}
                type="button"
                data-dia={s}
                tabIndex={s === foco ? 0 : -1}
                aria-pressed={s === valor}
                aria-label={d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}
                className={`calendario-dia ${fora ? 'fora' : ''} ${s === hoje ? 'hoje' : ''} ${s === valor ? 'sel' : ''}`}
                onClick={() => escolhe(s)}
              >
                {d.getDate()}
              </button>
            )
          })}
        </div>
        <div className="calendario-rodape">
          <button type="button" className="link-botao pequeno" onClick={() => escolhe(hoje)}>
            Hoje
          </button>
          {limpar && valor && (
            <button type="button" className="link-botao pequeno" onClick={() => escolhe('')}>
              Limpar
            </button>
          )}
        </div>
      </Balao>
    </>
  )
}

// ---- hora

/** Escolher uma hora: duas colunas (horas e minutos de 5 em 5). O valor é "HH:MM". */
export function HoraEscolha({
  valor,
  muda,
  rotulo,
  tamanho = 'm',
}: {
  valor: string
  muda: (v: string) => void
  rotulo: string
  tamanho?: 'p' | 'm'
}) {
  const [aberto, setAberto] = useState(false)
  const botao = useRef<HTMLButtonElement>(null)
  const fecha = useCallback(() => setAberto(false), [])
  const { balao, pos } = useBalao(aberto, fecha, botao)
  const [h = 9, m = 0] = valor.split(':').map(Number)
  const minutos = [...new Set([...Array.from({ length: 12 }, (_, i) => i * 5), m])].sort((a, b) => a - b)
  // ao abrir, as colunas rolam até a hora e o minuto escolhidos
  useEffect(() => {
    if (!aberto) return
    const q = requestAnimationFrame(() => {
      for (const el of balao.current?.querySelectorAll('.hora-coluna .sel') ?? [])
        el.scrollIntoView({ block: 'center' })
    })
    return () => cancelAnimationFrame(q)
  }, [aberto, balao])
  const poe = (hh: number, mm: number) => muda(`${doisDig(hh)}:${doisDig(mm)}`)
  const coluna = (titulo: string, itens: number[], atual: number, f: (n: number) => void) => (
    <div className="hora-coluna" role="listbox" aria-label={titulo}>
      {itens.map((n) => (
        <button
          key={n}
          type="button"
          role="option"
          aria-selected={n === atual}
          className={n === atual ? 'sel' : ''}
          onClick={() => f(n)}
        >
          {doisDig(n)}
        </button>
      ))}
    </div>
  )
  return (
    <>
      <button
        ref={botao}
        type="button"
        className={`escolha escolha-campo escolha-${tamanho} escolha-hora ${aberto ? 'aberta' : ''}`}
        aria-haspopup="dialog"
        aria-expanded={aberto}
        aria-label={`${rotulo}: ${valor}`}
        onClick={() => setAberto((v) => !v)}
        onKeyDown={(e) => {
          // setas mudam de 5 em 5 minutos sem abrir
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault()
            const total = (h * 60 + m + (e.key === 'ArrowUp' ? 5 : -5) + 1440) % 1440
            poe(Math.floor(total / 60), total % 60)
          } else if (e.key === 'Escape') setAberto(false)
        }}
      >
        <Icone nome="relogio" tamanho={14} className="escolha-icone" />
        <span className="escolha-texto">{valor}</span>
      </button>
      <Balao aberto={aberto} pos={pos} balao={balao} rotulo={rotulo} className="balao-hora">
        {coluna(
          'Horas',
          Array.from({ length: 24 }, (_, i) => i),
          h,
          (x) => poe(x, m),
        )}
        {coluna('Minutos', minutos, m, (x) => {
          poe(h, x)
          setAberto(false)
          botao.current?.focus()
        })}
      </Balao>
    </>
  )
}

// ---- número

/** Um número com − e + (e digitável), entre mín e máx. */
export function Numero({
  valor,
  muda,
  rotulo,
  min = 0,
  max = 999,
  passo = 1,
}: {
  valor: number
  muda: (v: number) => void
  rotulo: string
  min?: number
  max?: number
  passo?: number
}) {
  const [texto, setTexto] = useState(String(valor))
  useEffect(() => setTexto(String(valor)), [valor])
  const poe = (n: number) => muda(Math.max(min, Math.min(max, n)))
  return (
    // biome-ignore lint/a11y/useSemanticElements: controle composto (− campo +)
    <span className="numero" role="group" aria-label={rotulo}>
      <button type="button" aria-label="Menos" disabled={valor <= min} onClick={() => poe(valor - passo)}>
        <Icone nome="menos" tamanho={14} />
      </button>
      <input
        inputMode="numeric"
        value={texto}
        aria-label={rotulo}
        onChange={(e) => setTexto(e.target.value.replace(/\D/g, ''))}
        onBlur={() => poe(Number(texto) || min)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault()
            poe(valor + (e.key === 'ArrowUp' ? passo : -passo))
          } else if (e.key === 'Enter') poe(Number(texto) || min)
        }}
      />
      <button type="button" aria-label="Mais" disabled={valor >= max} onClick={() => poe(valor + passo)}>
        <Icone nome="mais" tamanho={14} />
      </button>
    </span>
  )
}

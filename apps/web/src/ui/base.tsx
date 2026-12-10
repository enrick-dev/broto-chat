import type { EstadoAgente } from '@broto/tipos'
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Broto } from './Broto'
import { Icone } from './Icone'

type Tipo = 'principal' | 'secundario' | 'fantasma' | 'perigo'

export function Botao({
  tipo = 'secundario',
  icone,
  pequeno,
  children,
  className = '',
  ...resto
}: ButtonHTMLAttributes<HTMLButtonElement> & { tipo?: Tipo; icone?: string; pequeno?: boolean }) {
  return (
    <button
      type="button"
      className={`botao botao-${tipo} ${pequeno ? 'botao-p' : ''} ${className}`}
      {...resto}
    >
      {icone && <Icone nome={icone} tamanho={pequeno ? 14 : 16} />}
      {children}
    </button>
  )
}

export function BotaoIcone({
  icone,
  rotulo,
  ativo,
  ...resto
}: ButtonHTMLAttributes<HTMLButtonElement> & { icone: string; rotulo: string; ativo?: boolean }) {
  return (
    <button
      type="button"
      aria-label={rotulo}
      title={rotulo}
      className={`botao-icone ${ativo ? 'ativo' : ''}`}
      {...resto}
    >
      <Icone nome={icone} tamanho={17} />
    </button>
  )
}

export type Papel = 'atencao' | 'ao-vivo' | 'pronto' | 'risco' | 'erro' | 'ia' | 'agendado' | 'neutro'

export function Etiqueta({ papel, icone, children }: { papel: Papel; icone?: string; children: ReactNode }) {
  return (
    <span className={`etiqueta papel-${papel}`}>
      {icone && <Icone nome={icone} tamanho={12} />}
      {children}
    </span>
  )
}

/** Cor de cada Broto, para tingir o fundo do cartão do agente. */
export const COR_HEX: Record<string, string> = {
  ouro: '#f2c94c',
  orange: '#f0894b',
  rose: '#ee7fa6',
  violet: '#9d80f0',
  bleu: '#68a6ef',
  turquoise: '#4cc9bd',
  vert: '#68c48b',
  ambre: '#e2a64a',
}

/** Papel de cor e texto de cada estado de agente. */
export const ESTADO_INFO: Record<EstadoAgente, { papel: Papel; texto: string }> = {
  parado: { papel: 'neutro', texto: 'disponível' },
  pensando: { papel: 'ao-vivo', texto: 'pensando' },
  trabalhando: { papel: 'ao-vivo', texto: 'trabalhando' },
  esperando: { papel: 'atencao', texto: 'esperando você' },
  respondeu: { papel: 'pronto', texto: 'respondeu' },
  falhou: { papel: 'erro', texto: 'algo falhou' },
  dormindo: { papel: 'neutro', texto: 'dormindo' },
}

export function Vazio({
  titulo,
  texto,
  children,
  estado = 'dormindo',
}: {
  titulo: string
  texto: string
  children?: ReactNode
  estado?: EstadoAgente
}) {
  return (
    <div className="vazio">
      <Broto
        cor="ouro"
        estado={estado === 'dormindo' ? 'dormindo' : 'parado'}
        tamanho={132}
        seguir
        interativo
      />
      <h2>{titulo}</h2>
      <p>{texto}</p>
      {children && <div className="linha">{children}</div>}
    </div>
  )
}

export function Campo({ rotulo, dica, children }: { rotulo: string; dica?: string; children: ReactNode }) {
  return (
    <label className="campo">
      <span className="campo-rotulo">{rotulo}</span>
      {children}
      {dica && <span className="campo-dica">{dica}</span>}
    </label>
  )
}

export function Segmentado<T extends string>({
  valor,
  opcoes,
  muda,
  rotulo,
}: {
  valor: T
  opcoes: { valor: T; texto: string }[]
  muda: (v: T) => void
  rotulo: string
}) {
  return (
    <fieldset aria-label={rotulo} className="segmentado">
      {opcoes.map((o) => (
        <button
          key={o.valor}
          type="button"
          aria-pressed={o.valor === valor}
          className={o.valor === valor ? 'sel' : ''}
          onClick={() => muda(o.valor)}
        >
          {o.texto}
        </button>
      ))}
    </fieldset>
  )
}

export function Interruptor({
  ligado,
  muda,
  rotulo,
}: {
  ligado: boolean
  muda: (v: boolean) => void
  rotulo: string
}) {
  return (
    <button
      type="button"
      aria-pressed={ligado}
      aria-label={rotulo}
      className={`interruptor ${ligado ? 'ligado' : ''}`}
      onClick={() => muda(!ligado)}
    >
      <span />
    </button>
  )
}

const rtf = new Intl.RelativeTimeFormat('pt-BR', { numeric: 'auto' })
export function quando(t: number) {
  const d = (t - Date.now()) / 1000
  const abs = Math.abs(d)
  if (abs < 45) return d < 0 ? 'agora' : 'em instantes'
  if (abs < 3600) return rtf.format(Math.round(d / 60), 'minute')
  if (abs < 86400) return rtf.format(Math.round(d / 3600), 'hour')
  return rtf.format(Math.round(d / 86400), 'day')
}
export function hora(t: number) {
  return new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
}
/** Hora de uma mensagem: só a hora se for de hoje, "ontem" ou a data antes disso. */
export function horaMensagem(t: number) {
  const d = new Date(t)
  const hoje = new Date().setHours(0, 0, 0, 0)
  if (t >= hoje) return hora(t)
  if (t >= hoje - 86_400_000) return `ontem, ${hora(t)}`
  return `${d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' }).replace('.', '')}, ${hora(t)}`
}
export function duracao(desde: number) {
  const s = Math.max(0, Math.round((Date.now() - desde) / 1000))
  if (s < 60) return `${s} s`
  if (s < 3600) return `${Math.round(s / 60)} min`
  return `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`
}
export function iniciais(nome: string) {
  return nome
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('')
}

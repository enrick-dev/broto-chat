import type { PaginaWiki, TipoNota } from '@broto/tipos'
import { corAgente } from '@broto/tokens'
import type { ReactNode } from 'react'
import { Icone } from '../../ui/Icone'

export const ordena = (x: PaginaWiki, y: PaginaWiki) =>
  Number(y.fixada) - Number(x.fixada) || y.atualizadoEm - x.atualizadoEm

export const fmt = new Intl.NumberFormat('pt-BR')
/** Trecho de busca sem a marcação do markdown. */
export const limpa = (s: string) =>
  s
    .replace(/\[\[([^\]|]+)(\|[^\]]*)?\]\]/g, '$1')
    .replace(/[#*`>_]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
export const tokens = (n: number) => `≈ ${fmt.format(n)} tokens`

export function Ponto({ cor }: { cor: string }) {
  return <span className="cerebro-ponto" style={{ background: corAgente[cor] ?? corAgente.ouro }} />
}

export function Atalho({
  icone,
  texto,
  conta,
  sel,
  destaque,
  onClick,
}: {
  icone: string
  texto: string
  conta?: number
  sel: boolean
  destaque?: boolean
  onClick: () => void
}) {
  return (
    <button type="button" className={`cerebro-atalho ${sel ? 'sel' : ''}`} onClick={onClick}>
      <Icone nome={icone} tamanho={14} />
      <span>{texto}</span>
      <span className="espaco" />
      {!!conta && <span className={`cerebro-conta ${destaque ? 'forte' : ''}`}>{conta}</span>}
    </button>
  )
}

export function Voltar({ abre }: { abre: (p: null) => void }) {
  return (
    <button type="button" className="link-botao so-celular" onClick={() => abre(null)}>
      <Icone nome="esquerda" tamanho={14} /> Cérebro
    </button>
  )
}

export function ChipTipo({ tipo }: { tipo: TipoNota }) {
  return (
    <span
      className="cerebro-chip"
      style={{ '--cor': corAgente[tipo.cor] ?? corAgente.ouro } as React.CSSProperties}
    >
      <Icone nome={tipo.icone} tamanho={12} />
      {tipo.nome}
    </span>
  )
}

export const ESCRITA: Record<TipoNota['escrita'], string> = {
  livre: 'os agentes escrevem direto',
  revisao: 'os agentes propõem, uma pessoa aprova',
  pessoas: 'só pessoas escrevem',
}

// ---- leitura

export type Autor = (tipo: string, quem: string | null) => { nome: string } | undefined

export function Aviso({ icone, papel, children }: { icone: string; papel: string; children: ReactNode }) {
  return (
    <div className={`cerebro-aviso papel-${papel}`}>
      <Icone nome={icone} tamanho={15} />
      {children}
    </div>
  )
}

export const VISTAS = ['_revisar', '_saude', '_regras'] as const
export type Vista = (typeof VISTAS)[number]

import type { ReactNode } from 'react'
import { Botao } from './base'
import { Icone } from './Icone'

export type EstadoSaude = 'ok' | 'atencao' | 'problema'

/** Texto e ícone de cada estado: a cor nunca é o único sinal. */
export const ESTADO_SAUDE: Record<EstadoSaude, { texto: string; icone: string }> = {
  ok: { texto: 'Tudo certo', icone: 'ok' },
  atencao: { texto: 'Atenção', icone: 'aviso' },
  problema: { texto: 'Problema', icone: 'x' },
}

export type AcaoSaude = {
  rotulo: string
  aoClicar: () => void
  ocupado?: boolean
}

/** Uma linha da Saúde do servidor: estado, o que é, detalhe curto e a ação ao lado. */
export function LinhaSaude({
  titulo,
  detalhe,
  estado,
  acao,
}: {
  titulo: string
  detalhe?: ReactNode
  estado: EstadoSaude
  acao?: AcaoSaude
}) {
  const info = ESTADO_SAUDE[estado]
  return (
    <li className={`saude-linha saude-${estado}`}>
      <span className="saude-estado" role="img" aria-label={info.texto}>
        <Icone nome={info.icone} tamanho={14} />
      </span>
      <span className="saude-texto">
        <span className="saude-titulo">{titulo}</span>
        {detalhe && <span className="saude-detalhe">{detalhe}</span>}
      </span>
      {acao && (
        <Botao pequeno disabled={acao.ocupado} aria-busy={acao.ocupado || undefined} onClick={acao.aoClicar}>
          {acao.rotulo}
        </Botao>
      )}
    </li>
  )
}

/** Resume o pior estado de uma lista de linhas. */
export function piorEstado(estados: EstadoSaude[]): EstadoSaude {
  if (estados.includes('problema')) return 'problema'
  if (estados.includes('atencao')) return 'atencao'
  return 'ok'
}

/** Cartão da Saúde do servidor: título, resumo do pior estado e as linhas. */
export function CartaoSaude({
  titulo,
  estados,
  children,
}: {
  titulo: string
  /** Estados das linhas, para o resumo do cabeçalho. */
  estados: EstadoSaude[]
  children: ReactNode
}) {
  const pior = piorEstado(estados)
  const problemas = estados.filter((e) => e !== 'ok').length
  const resumo =
    problemas === 0 ? ESTADO_SAUDE.ok.texto : `${problemas} ${problemas === 1 ? 'ponto' : 'pontos'} para ver`
  return (
    <section className={`saude-cartao saude-${pior}`} aria-label={titulo}>
      <header className="saude-cabeca">
        <h3 className="saude-cartao-titulo">{titulo}</h3>
        <span
          className={`etiqueta papel-${pior === 'ok' ? 'pronto' : pior === 'atencao' ? 'risco' : 'erro'}`}
        >
          <Icone nome={ESTADO_SAUDE[pior].icone} tamanho={12} />
          {resumo}
        </span>
      </header>
      <ul className="saude-lista">{children}</ul>
    </section>
  )
}

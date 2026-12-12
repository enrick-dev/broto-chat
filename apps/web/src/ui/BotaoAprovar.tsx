import { SEGURAR_MIN_MS } from '@broto/tipos'
import { type KeyboardEvent, useCallback, useEffect, useId, useRef, useState } from 'react'
import { hora } from './base'
import { Icone } from './Icone'

/** Depois do gesto: enviando, deu erro (pode tentar de novo) ou o pedido já foi decidido. */
export type EstadoAprovar = 'enviando' | 'erro' | 'decidido'

/** Quem decidiu e quando, para o estado 'decidido'. Tudo opcional. */
export interface QuemDecidiu {
  porVoce?: boolean | undefined
  nome?: string | undefined
  resultado?: 'aprovada' | 'recusada' | undefined
  em?: number | undefined
}

export interface ComoAprovou {
  metodo: 'toque' | 'segurar' | 'segurar_teclado'
  segurouMs?: number
}

/** "Aprovar" vira "Aprovando", "Permitir" vira "Permitindo". */
function gerundio(verbo: string) {
  const v = verbo.trim()
  const m = /^(.*?)(ar|er|ir)$/i.exec(v)
  if (!m) return v
  const fim = m[2]?.toLowerCase()
  return `${m[1]}${fim === 'ar' ? 'ando' : fim === 'ir' ? 'indo' : 'endo'}`
}

export function textoDecidido(quem?: QuemDecidiu) {
  const quando = quem?.em ? `, às ${hora(quem.em)}` : ''
  if (quem?.porVoce) {
    return `${quem.resultado === 'recusada' ? 'Recusado' : 'Aprovado'} por você${quando}`
  }
  if (quem?.nome) return `Já decidido por ${quem.nome}${quando}`
  return `Já decidido${quando}`
}

/**
 * Aprovar. Em ação que não volta (apagar, dinheiro, enviar) é preciso segurar o botão por 1 segundo
 * (mouse, toque ou Espaço/Enter); soltar antes cancela. As outras aprovam com um toque.
 * `estado` mostra o que veio depois: enviando (preenchimento cheio e parado, foco fica no botão),
 * erro (frase fixa abaixo; o detalhe do servidor fica no log da tela, nunca aqui) e já decidido (quem e quando).
 */
export function BotaoAprovar({
  irreversivel,
  onAprova,
  disabled,
  pequeno,
  estado,
  decidiu,
  tipo = 'principal',
  className = '',
  children = 'Aprovar',
}: {
  irreversivel?: boolean | undefined
  onAprova: (como: ComoAprovou) => void
  disabled?: boolean | undefined
  pequeno?: boolean | undefined
  estado?: EstadoAprovar | undefined
  decidiu?: QuemDecidiu | undefined
  tipo?: 'principal' | 'claro'
  className?: string
  children?: string
}) {
  const idAjuda = useId()
  const idErro = useId()
  const [segurando, setSegurando] = useState(false)
  const [dica, setDica] = useState(false)
  const [errou, setErrou] = useState(estado === 'erro')
  const inicio = useRef(0)
  const quadro = useRef(0)
  const origem = useRef<'segurar' | 'segurar_teclado'>('segurar')
  const aprova = useRef(onAprova)
  aprova.current = onAprova
  const enviando = estado === 'enviando'
  const decidido = estado === 'decidido'
  const ocupado = enviando || decidido

  const para = useCallback(() => {
    cancelAnimationFrame(quadro.current)
    quadro.current = 0
    setSegurando(false)
  }, [])
  useEffect(() => para, [para])
  useEffect(() => {
    if (ocupado || disabled) para()
  }, [ocupado, disabled, para])
  useEffect(() => setErrou(estado === 'erro'), [estado])

  const comeca = (como: 'segurar' | 'segurar_teclado') => {
    if (quadro.current || disabled || ocupado) return
    origem.current = como
    inicio.current = performance.now()
    setSegurando(true)
    setDica(false)
    setErrou(false)
    const passo = () => {
      const ms = performance.now() - inicio.current
      if (ms >= SEGURAR_MIN_MS) {
        para()
        aprova.current({ metodo: origem.current, segurouMs: Math.round(ms) })
        return
      }
      quadro.current = requestAnimationFrame(passo)
    }
    quadro.current = requestAnimationFrame(passo)
  }
  const solta = () => {
    if (!quadro.current) return
    para()
    setDica(true)
  }

  const tamanho = pequeno ? 14 : 16
  const verbo = children.toLowerCase()
  const classe = `botao botao-${tipo} ${pequeno ? 'botao-p' : ''} ${className}`
  const linhaErro = errou ? (
    <span id={idErro} className="erro-texto segurar-erro" role="alert">
      {irreversivel
        ? `Não deu para ${verbo}. Segure de novo para tentar.`
        : `Não deu para ${verbo}. Toque de novo para tentar.`}
    </span>
  ) : null

  if (decidido) {
    // Sem `disabled`: o foco do teclado fica no botão depois de aprovar (no disabled ele cairia no body).
    const icone = decidiu?.resultado === 'aprovada' ? 'ok' : decidiu?.resultado === 'recusada' ? 'x' : null
    return (
      <button
        type="button"
        className={`${classe} botao-decidido`}
        aria-disabled="true"
        onClick={(e) => e.preventDefault()}
      >
        {icone ? <Icone nome={icone} tamanho={tamanho} /> : null}
        <span role="status">{textoDecidido(decidiu)}</span>
      </button>
    )
  }

  // Todos os rótulos ocupam a mesma célula: a largura não muda entre os estados.
  const rotulos = (atual: string, todos: string[]) => (
    <span className="botao-rotulos">
      {todos.map((r) => (
        <span key={r} className={r === atual ? undefined : 'botao-rotulo-oculto'}>
          {r}
        </span>
      ))}
    </span>
  )
  const rotuloEnviando = `${gerundio(children)}…`

  if (!irreversivel) {
    const botao = (
      <button
        type="button"
        className={classe}
        disabled={disabled}
        aria-disabled={enviando || undefined}
        aria-busy={enviando || undefined}
        aria-describedby={linhaErro ? idErro : undefined}
        onClick={() => {
          if (enviando) return
          setErrou(false)
          onAprova({ metodo: 'toque' })
        }}
      >
        <Icone nome="ok" tamanho={tamanho} />
        {rotulos(enviando ? rotuloEnviando : children, [children, rotuloEnviando])}
      </button>
    )
    if (!linhaErro) return botao
    return (
      <span className="segurar-bloco">
        {botao}
        {linhaErro}
      </span>
    )
  }
  const teclado = (e: KeyboardEvent, descendo: boolean) => {
    if (e.key !== ' ' && e.key !== 'Enter') return
    e.preventDefault()
    if (descendo) {
      if (!e.repeat) comeca('segurar_teclado')
    } else solta()
  }
  const rotuloNormal = `Segurar para ${verbo}`
  return (
    <span className="segurar-bloco">
      <button
        type="button"
        className={`${classe} botao-segurar ${segurando ? 'segurando' : ''} ${enviando ? 'enviando' : ''}`}
        disabled={disabled}
        aria-disabled={enviando || undefined}
        aria-busy={enviando || undefined}
        aria-describedby={linhaErro ? `${idAjuda} ${idErro}` : idAjuda}
        onPointerDown={(e) => {
          if (e.button === 0) comeca('segurar')
        }}
        onPointerUp={solta}
        onPointerLeave={solta}
        onPointerCancel={solta}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => teclado(e, true)}
        onKeyUp={(e) => teclado(e, false)}
        onBlur={solta}
        onClick={(e) => e.preventDefault()}
      >
        <span className="segurar-barra" aria-hidden="true" />
        <Icone nome="ok" tamanho={tamanho} />
        {rotulos(enviando ? rotuloEnviando : segurando ? 'Segure…' : rotuloNormal, [
          rotuloNormal,
          'Segure…',
          rotuloEnviando,
        ])}
      </button>
      <span
        id={idAjuda}
        className={dica && !enviando && !errou ? 'segurar-dica pequeno' : 'so-leitor'}
        role="status"
      >
        Esta ação não volta. Segure por 1 segundo.
      </span>
      {linhaErro}
    </span>
  )
}

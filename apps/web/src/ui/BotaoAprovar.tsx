import { SEGURAR_MIN_MS } from '@broto/tipos'
import { type KeyboardEvent, useCallback, useEffect, useId, useRef, useState } from 'react'
import { Icone } from './Icone'

export interface ComoAprovou {
  metodo: 'toque' | 'segurar' | 'segurar_teclado'
  segurouMs?: number
}

/**
 * Aprovar. Em ação que não volta (apagar, dinheiro, enviar) é preciso segurar o botão por 1 segundo
 * (mouse, toque ou Espaço/Enter); soltar antes cancela. As outras aprovam com um toque.
 */
export function BotaoAprovar({
  irreversivel,
  onAprova,
  disabled,
  pequeno,
  tipo = 'principal',
  className = '',
  children = 'Aprovar',
}: {
  irreversivel?: boolean | undefined
  onAprova: (como: ComoAprovou) => void
  disabled?: boolean | undefined
  pequeno?: boolean | undefined
  tipo?: 'principal' | 'claro'
  className?: string
  children?: string
}) {
  const idAjuda = useId()
  const [segurando, setSegurando] = useState(false)
  const [dica, setDica] = useState(false)
  const inicio = useRef(0)
  const quadro = useRef(0)
  const origem = useRef<'segurar' | 'segurar_teclado'>('segurar')
  const aprova = useRef(onAprova)
  aprova.current = onAprova

  const para = useCallback(() => {
    cancelAnimationFrame(quadro.current)
    quadro.current = 0
    setSegurando(false)
  }, [])
  useEffect(() => para, [para])

  const comeca = (como: 'segurar' | 'segurar_teclado') => {
    if (quadro.current || disabled) return
    origem.current = como
    inicio.current = performance.now()
    setSegurando(true)
    setDica(false)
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

  const classe = `botao botao-${tipo} ${pequeno ? 'botao-p' : ''} ${className}`
  if (!irreversivel) {
    return (
      <button
        type="button"
        className={classe}
        disabled={disabled}
        onClick={() => onAprova({ metodo: 'toque' })}
      >
        <Icone nome="ok" tamanho={pequeno ? 14 : 16} />
        {children}
      </button>
    )
  }
  const teclado = (e: KeyboardEvent, descendo: boolean) => {
    if (e.key !== ' ' && e.key !== 'Enter') return
    e.preventDefault()
    if (descendo) {
      if (!e.repeat) comeca('segurar_teclado')
    } else solta()
  }
  return (
    <span className="segurar-bloco">
      <button
        type="button"
        className={`${classe} botao-segurar ${segurando ? 'segurando' : ''}`}
        disabled={disabled}
        aria-describedby={idAjuda}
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
        <Icone nome="ok" tamanho={pequeno ? 14 : 16} />
        {segurando ? 'Segure…' : `Segurar para ${children.toLowerCase()}`}
      </button>
      <span id={idAjuda} className={dica ? 'segurar-dica pequeno' : 'so-leitor'} role="status">
        Esta ação não volta. Segure por 1 segundo.
      </span>
    </span>
  )
}

import { type ComponentProps, useEffect, useId, useRef, useState } from 'react'
import { CampoMensagem } from '../ui/Chat'
import { type ChaveRascunho, chaveDe, ESPERA_MS, quandoFoi } from './rascunho'
import { rascunhos } from './rascunhoNoAparelho'

type Props = ComponentProps<typeof CampoMensagem> & {
  /** conta + workspace + conversa + thread */
  chave: ChaveRascunho
  /** a região de status (oculta) da Conversa */
  anuncia: (texto: string) => void
}

const DESFAZER_MS = 5000
export const FALHOU = 'Não foi enviada. O texto ficou aqui.'

/**
 * Põe texto no campo como se a pessoa tivesse digitado, para o CampoMensagem (em ui) ficar
 * sabendo. Ele não recebe o texto de fora; ver a nota no PR da #683.
 */
function poeNoCampo(el: HTMLTextAreaElement, texto: string) {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(el, texto)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

/**
 * O campo de mensagem com rascunho (#683): guarda 400 ms depois de parar de digitar, troca junto
 * com a conversa ou a thread, volta ao reabrir e devolve o texto se o envio falha. Enviar, parar
 * e sugestões continuam no CampoMensagem.
 */
export function CampoRascunho({ chave, anuncia, envia, ...resto }: Props) {
  const k = chaveDe(chave)
  const caixa = useRef<HTMLDivElement>(null)
  const atual = useRef(chave)
  atual.current = chave
  const fala = useRef(anuncia)
  fala.current = anuncia
  // o que está no campo, e se ainda não foi guardado
  const ultimo = useRef('')
  const pendente = useRef(false)
  const anterior = useRef<ChaveRascunho | null>(null)
  const relogio = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  // enquanto o texto é posto no campo por aqui, não conta como digitação
  const quieto = useRef(false)
  const [linha, setLinha] = useState<string | null>(null)
  const [apagado, setApagado] = useState<string | null>(null)
  const [falhou, setFalhou] = useState(false)
  const idLinha = useId()

  const campo = () => caixa.current?.querySelector('textarea') ?? null
  const poe = (t: string) => {
    const el = campo()
    if (!el) return
    quieto.current = true
    try {
      poeNoCampo(el, t)
    } finally {
      quieto.current = false
    }
  }
  const esquece = () => {
    clearTimeout(relogio.current)
    pendente.current = false
  }

  // abrir outra conversa ou thread: guarda o que ficou e traz o rascunho de lá
  // biome-ignore lint/correctness/useExhaustiveDependencies: muda só quando a chave muda
  useEffect(() => {
    clearTimeout(relogio.current)
    const r = rascunhos.troca(pendente.current ? anterior.current : null, ultimo.current, atual.current)
    pendente.current = false
    anterior.current = atual.current
    ultimo.current = r?.texto ?? ''
    setFalhou(false)
    setApagado(null)
    setLinha(r ? quandoFoi(r.em, Date.now()) : null)
    if (r) {
      poe(r.texto)
      fala.current('Rascunho recuperado')
    }
  }, [k])

  // saindo da tela: o que ainda não foi guardado, guarda agora
  useEffect(
    () => () => {
      clearTimeout(relogio.current)
      if (pendente.current && anterior.current) rascunhos.guarda(anterior.current, ultimo.current)
    },
    [],
  )

  useEffect(() => {
    if (apagado === null) return
    const t = setTimeout(() => setApagado(null), DESFAZER_MS)
    return () => clearTimeout(t)
  }, [apagado])

  const temLinha = falhou || apagado !== null || linha !== null
  // biome-ignore lint/correctness/useExhaustiveDependencies: o campo muda junto com a chave
  useEffect(() => {
    const el = campo()
    if (!el) return
    if (temLinha) el.setAttribute('aria-describedby', idLinha)
    else el.removeAttribute('aria-describedby')
  }, [temLinha, idLinha, k])

  const mudou = (v: string) => {
    if (quieto.current || v === ultimo.current) return
    ultimo.current = v
    clearTimeout(relogio.current)
    if (!v.trim()) {
      pendente.current = false
      rascunhos.apaga(atual.current)
      setLinha(null)
      return
    }
    pendente.current = true
    relogio.current = setTimeout(() => {
      pendente.current = false
      rascunhos.guarda(atual.current, ultimo.current)
    }, ESPERA_MS)
  }

  // ouve o campo de dentro (input e, ao sair dele, focusout: escolher um @agente ou uma
  // /habilidade muda o texto sem digitar). Ouvinte nativo para a div não virar interativa.
  const ouve = useRef(mudou)
  ouve.current = mudou
  useEffect(() => {
    const el = caixa.current
    if (!el) return
    const h = (e: Event) => {
      if (e.target instanceof HTMLTextAreaElement) ouve.current(e.target.value)
    }
    el.addEventListener('input', h)
    el.addEventListener('focusout', h)
    return () => {
      el.removeEventListener('input', h)
      el.removeEventListener('focusout', h)
    }
  }, [])

  const mandou = async (t: string) => {
    const c = atual.current
    setFalhou(false)
    try {
      await envia(t)
    } catch {
      // o texto fica no campo e guardado; nada de erro cru (a mensagem vazia não aparece lá)
      esquece()
      rascunhos.guarda(c, ultimo.current || t)
      setFalhou(true)
      fala.current(FALHOU)
      throw new Error('')
    }
    // só some depois de o servidor confirmar
    rascunhos.apaga(c)
    if (chaveDe(c) !== chaveDe(atual.current)) return
    esquece()
    ultimo.current = ''
    setLinha(null)
    setApagado(null)
  }

  const apaga = () => {
    const t = ultimo.current
    esquece()
    rascunhos.apaga(atual.current)
    ultimo.current = ''
    poe('')
    setLinha(null)
    setApagado(t)
    campo()?.focus()
  }
  const desfaz = () => {
    if (apagado === null) return
    rascunhos.guarda(atual.current, apagado)
    ultimo.current = apagado
    poe(apagado)
    setApagado(null)
    campo()?.focus()
  }
  const tentaDeNovo = () =>
    caixa.current?.querySelector<HTMLButtonElement>('button.campo-enviar:not(.parar)')?.click()

  return (
    <div ref={caixa} style={{ display: 'contents' }}>
      <CampoMensagem key={k} {...resto} envia={mandou} />
      {temLinha && (
        <p id={idLinha} className={`pequeno linha ${falhou ? 'erro-texto' : 'discreto'}`}>
          {falhou ? (
            <>
              {FALHOU}{' '}
              <button type="button" className="link-botao pequeno" onClick={tentaDeNovo}>
                Tentar de novo
              </button>
            </>
          ) : apagado !== null ? (
            <>
              Rascunho apagado.{' '}
              <button type="button" className="link-botao pequeno" onClick={desfaz}>
                Desfazer
              </button>
            </>
          ) : (
            <>
              {linha}{' '}
              <button type="button" className="link-botao pequeno" onClick={apaga}>
                Apagar
              </button>
            </>
          )}
        </p>
      )}
    </div>
  )
}

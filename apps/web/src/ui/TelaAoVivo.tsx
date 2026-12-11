import { useEffect, useRef, useState } from 'react'
import { api } from '../api'
import { useEstado } from '../store'

const DEMO = import.meta.env.VITE_ROTA === 'memoria'

/**
 * A tela do computador do agente, ao vivo (VNC pelo servidor, com o noVNC). Assistindo, o mouse e o
 * teclado não chegam à máquina (o servidor e a máquina também barram); assumindo, você usa a tela e
 * o agente espera.
 */
export function TelaAoVivo({
  maquinaId,
  agenteId,
  assumir,
  aoCair,
}: {
  maquinaId: string
  agenteId: string
  assumir: boolean
  aoCair?: (motivo: string) => void
}) {
  const ws = useEstado((e) => e.ws) as string
  const caixa = useRef<HTMLDivElement>(null)
  const [estado, setEstado] = useState<'ligando' | 'ao-vivo' | 'caiu'>('ligando')
  const cair = useRef(aoCair)
  cair.current = aoCair

  useEffect(() => {
    if (DEMO) {
      setEstado('ao-vivo')
      return
    }
    const alvo = caixa.current
    if (!alvo) return
    let rfb: import('@novnc/novnc').default | null = null
    let vivo = true
    setEstado('ligando')
    import('@novnc/novnc')
      .then(({ default: RFB }) => {
        if (!vivo) return
        rfb = new RFB(alvo, api.urlTelaAoVivo(ws, maquinaId, agenteId, assumir), { shared: true })
        rfb.viewOnly = !assumir
        rfb.scaleViewport = true
        rfb.resizeSession = false
        rfb.focusOnClick = assumir
        rfb.background = 'transparent'
        rfb.addEventListener('connect', () => {
          setEstado('ao-vivo')
          if (assumir) rfb?.focus()
        })
        rfb.addEventListener('disconnect', () => {
          if (!vivo) return
          setEstado('caiu')
          cair.current?.('A conexão com a tela caiu.')
        })
      })
      .catch(() => setEstado('caiu'))
    return () => {
      vivo = false
      rfb?.disconnect()
    }
  }, [ws, maquinaId, agenteId, assumir])

  return (
    <div className={`tela-ao-vivo ${assumir ? 'assumida' : ''}`}>
      {DEMO ? <TelaDemo /> : <div ref={caixa} className="tela-vnc" />}
      {estado !== 'ao-vivo' && (
        <div className="tela-aviso" role="status" aria-live="polite">
          {estado === 'ligando' ? (
            <>
              <span className="girando" aria-hidden="true" /> Ligando a tela…
            </>
          ) : (
            'A tela não está disponível agora.'
          )}
        </div>
      )}
    </div>
  )
}

/** Na demonstração não há máquina: uma tela de mentira, com o navegador do agente aberto. */
function TelaDemo() {
  return (
    <div className="tela-demo" aria-hidden="true">
      <div className="tela-demo-janela">
        <div className="tela-demo-barra">
          <i />
          <i />
          <i />
          <span>app.linear.app/broto/issues</span>
        </div>
        <div className="tela-demo-corpo">
          <div className="tela-demo-lado">
            <b />
            <b />
            <b />
            <b />
          </div>
          <div className="tela-demo-lista">
            {[
              '#58 Arrastar e soltar no quadro',
              '#57 Composer no iPhone',
              '#55 Convites por e-mail',
              '#52 Tema claro',
            ].map((t) => (
              <p key={t}>{t}</p>
            ))}
          </div>
        </div>
      </div>
      <span className="tela-demo-cursor" />
    </div>
  )
}

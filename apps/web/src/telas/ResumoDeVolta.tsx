import { useEffect, useState } from 'react'
import { api, type ResumoDeVolta as Resumo } from '../api'
import { vai } from '../rota'
import { useEstado } from '../store'
import { destinoDe, dispositivo, ResumoDeVoltaVista } from './ResumoDeVoltaVista'

/** De quanto em quanto tempo a aba visível avisa que a pessoa está aqui. */
const PULSO = 5 * 60_000

// cada workspace pede o resumo uma vez por página aberta
const pedidos = new Set<string>()

/** Busca o resumo ao abrir, marca a visita e mantém a visita viva enquanto a aba está à vista. */
export function ResumoDeVolta() {
  const ws = useEstado((e) => e.ws) as string
  const caixa = useEstado((e) => e.caixa)
  const [resumo, setResumo] = useState<Resumo | null>(null)

  useEffect(() => {
    let id: string
    try {
      id = dispositivo()
    } catch {
      return
    }
    let vivo = true
    const marca = () => api.resumoVisita(ws, id).catch(() => {})
    if (!pedidos.has(ws)) {
      pedidos.add(ws)
      // o resumo é um extra: se falhar, a conversa segue sem ele
      api
        .resumo(ws, id)
        .then((r) => vivo && setResumo(r))
        .catch(() => {})
        .finally(marca)
    }
    const pulso = setInterval(() => {
      if (document.visibilityState === 'visible') marca()
    }, PULSO)
    return () => {
      vivo = false
      clearInterval(pulso)
    }
  }, [ws])

  if (!resumo) return null
  const fecha = () => {
    setResumo(null)
    try {
      api.resumoDispensa(ws, dispositivo()).catch(() => {})
    } catch {}
  }
  return (
    <ResumoDeVoltaVista
      resumo={resumo}
      aoAbrir={(i) => vai(destinoDe(ws, caixa?.itens.find((x) => x.chave === i.chave)?.alvo))}
      aoVerCaixa={() => vai(`/w/${ws}`)}
      aoDispensar={fecha}
    />
  )
}

import { useEffect, useState } from 'react'
import { api, type ResumoDeVolta as Resumo } from '../api'
import { vai } from '../rota'
import { useEstado } from '../store'
import { destinoDe, dispositivo, ResumoDeVoltaVista } from './ResumoDeVoltaVista'
import { cacheDeResumo } from './resumoCache'

/** De quanto em quanto tempo a aba visível avisa que a pessoa está aqui. */
const PULSO = 5 * 60_000

const cache = cacheDeResumo()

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
    cache.pega(ws, () => api.resumo(ws, id), marca).then((r) => vivo && setResumo(r))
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
    cache.dispensa(ws)
    try {
      api.resumoDispensa(ws, dispositivo()).catch(() => {})
    } catch {}
  }
  // com a Caixa ainda carregando, busca o destino nela antes de ir
  const abre = async (chave: string) => {
    const itens = caixa?.itens ?? (await api.caixa(ws).catch(() => null))?.itens
    vai(destinoDe(ws, itens?.find((x) => x.chave === chave)?.alvo))
  }
  return (
    <ResumoDeVoltaVista
      resumo={resumo}
      aoAbrir={(i) => void abre(i.chave)}
      aoVerCaixa={() => vai(`/w/${ws}`)}
      aoDispensar={fecha}
    />
  )
}

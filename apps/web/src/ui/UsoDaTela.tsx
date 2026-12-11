import { useEffect, useState } from 'react'
import { api, type UsoTela } from '../api'
import { useEstado } from '../store'
import { Icone } from './Icone'

/**
 * Quem está usando a tela do computador do agente: uma etiqueta com o agente e a conversa em uso e,
 * se outro agente usou a tela nos últimos 2 minutos, um aviso (texto e ícone). É só um aviso, não uma trava.
 */
export function UsoDaTela({ maquinaId, agenteId }: { maquinaId: string; agenteId: string }) {
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes)
  const [uso, setUso] = useState<UsoTela | null>(null)

  useEffect(() => {
    let vivo = true
    const busca = () =>
      api
        .usoTela(ws, maquinaId, agenteId)
        .then((u) => vivo && setUso(u))
        .catch(() => vivo && setUso(null))
    busca()
    const t = setInterval(busca, 15_000)
    return () => {
      vivo = false
      clearInterval(t)
    }
  }, [ws, maquinaId, agenteId])

  if (!uso) return null
  const nomeDe = (id: string) => agentes?.find((a) => a.id === id)?.nome ?? 'Um agente'
  const atual = uso.atual
  const outros = [
    ...new Set(uso.recentes.filter((u) => u.agenteId !== agenteId).map((u) => nomeDe(u.agenteId))),
  ]
  if (!atual && outros.length === 0) return null
  return (
    <div className="uso-tela">
      {atual && (
        <p className="uso-tela-etiqueta pequeno" role="status">
          <Icone nome="agente" tamanho={14} />
          <span>
            {nomeDe(atual.agenteId)} está usando a tela
            {atual.conversaTitulo ? ` · ${atual.conversaTitulo}` : ''}
          </span>
        </p>
      )}
      {outros.length > 0 && (
        <p className="uso-tela-aviso papel-texto-atencao pequeno">
          <Icone nome="aviso" tamanho={14} />
          <span>
            {outros.join(', ')} usou a tela nos últimos 2 minutos. Veja antes de assumir o controle.
          </span>
        </p>
      )}
    </div>
  )
}

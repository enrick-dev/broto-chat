import type { Agente, Esforco, Provedor } from '@broto/tipos'
import { useEffect, useRef, useState } from 'react'
import { api } from '../api'
import { useEstado } from '../store'
import { Icone } from './Icone'

const ESFORCO: [Esforco, string][] = [
  ['baixo', 'Baixo'],
  ['medio', 'Médio'],
  ['alto', 'Alto'],
]

/** Nome curto de um modelo para caber na barra: claude-sonnet-5-5 → Sonnet 5.5. */
export function nomeDoModelo(provedor: Provedor | string, modelo: string) {
  if (provedor === 'demo') return 'Demonstração'
  if (provedor === 'claude-code') return 'Claude Code'
  const m = modelo.match(/^claude-([a-z]+)-(\d+)-(\d+)/)
  if (m) return `${(m[1] ?? '').charAt(0).toUpperCase()}${(m[1] ?? '').slice(1)} ${m[2]}.${m[3]}`
  const gpt = modelo.match(/^gpt-([\d.o]+)(?:-(.+))?$/)
  if (gpt) return `GPT-${gpt[1]}${gpt[2] ? ` ${gpt[2]}` : ''}`
  // modelos locais (Ollama): qwen2.5:7b → Qwen 2.5 7B
  const local = modelo.match(/^([a-z]+)([\d.]*)(?::(\w+))?/i)
  if (local) {
    const nome = `${(local[1] ?? '').charAt(0).toUpperCase()}${(local[1] ?? '').slice(1)}`
    return [nome, local[2], local[3]?.toUpperCase()].filter(Boolean).join(' ')
  }
  return modelo
}

/** O cérebro do agente na barra de cima: modelo e esforço, trocados ali mesmo. */
export function ModeloAgente({ agente, cheio }: { agente: Agente; cheio?: boolean }) {
  const ws = useEstado((e) => e.ws) as string
  const provedores = useEstado((e) => e.painel?.provedores) ?? []
  const [aberto, setAberto] = useState(false)
  const caixa = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!aberto) return
    const fora = (e: MouseEvent) => {
      if (!caixa.current?.contains(e.target as Node)) setAberto(false)
    }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setAberto(false)
    document.addEventListener('mousedown', fora)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', fora)
      document.removeEventListener('keydown', esc)
    }
  }, [aberto])
  const muda = (d: Partial<Agente>) => api.mudaAgente(ws, agente.id, d).catch(() => {})
  const esforco = ESFORCO.find(([k]) => k === agente.esforco)?.[1] ?? 'Médio'
  return (
    <div className={`menu-ancora modelo-agente ${cheio ? 'cheio' : ''}`} ref={caixa}>
      <button
        type="button"
        className="pilula-modelo"
        aria-haspopup="menu"
        aria-expanded={aberto}
        title="Cérebro deste agente"
        onClick={() => setAberto((v) => !v)}
      >
        <Icone nome="ia" tamanho={14} />
        <strong>{nomeDoModelo(agente.provedor, agente.modelo)}</strong>
        {agente.provedor !== 'demo' && <span className="discreto">· {esforco}</span>}
        <Icone nome="baixo" tamanho={13} />
      </button>
      {aberto && (
        <div className="menu menu-modelo" role="menu">
          {provedores.map((p) => (
            <div key={p.id} className="menu-grupo">
              <p className="menu-grupo-titulo">{p.nome}</p>
              {p.modelos.map((m) => {
                const sel = agente.provedor === p.id && agente.modelo === m
                return (
                  <button
                    key={m}
                    type="button"
                    role="menuitemradio"
                    aria-checked={sel}
                    className={sel ? 'sel' : ''}
                    onClick={() => {
                      muda({ provedor: p.id, modelo: m })
                      setAberto(false)
                    }}
                  >
                    <span>{nomeDoModelo(p.id, m)}</span>
                    <span className="discreto mono pequeno">{p.id === 'demo' ? '' : m}</span>
                    {sel && <Icone nome="ok" tamanho={14} />}
                  </button>
                )
              })}
            </div>
          ))}
          {agente.provedor !== 'demo' && (
            <div className="menu-grupo">
              <p className="menu-grupo-titulo">Esforço</p>
              <div className="segmentos">
                {ESFORCO.map(([k, t]) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={agente.esforco === k}
                    className={agente.esforco === k ? 'sel' : ''}
                    onClick={() => muda({ esforco: k })}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

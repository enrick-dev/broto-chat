import type { PaginaWiki } from '@broto/tipos'
import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api'
import { vai } from '../rota'
import { useEstado } from '../store'
import { Broto } from '../ui/Broto'
import { Icone } from '../ui/Icone'

/** ⌘K: ir para algo ou pedir a um agente ("lia, resuma…"). */
export function Busca({ fecha }: { fecha: () => void }) {
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => ref.current?.focus(), [])
  // a wiki não vem no painel; busca uma vez ao abrir
  const [wiki, setWiki] = useState<PaginaWiki[]>([])
  useEffect(() => {
    api
      .wiki(ws)
      .then(setWiki)
      .catch(() => {})
  }, [ws])

  const opcoes = useMemo(() => {
    if (!painel) return []
    const t = q.trim().toLowerCase()
    const r: {
      chave: string
      rotulo: string
      sub: string
      icone: React.ReactNode
      faz: () => void | Promise<void>
    }[] = []
    const pedidoPara = painel.agentes.find(
      (a) => t.startsWith(`${a.nome.toLowerCase()},`) || t.startsWith(`${a.nome.toLowerCase()} `),
    )
    if (pedidoPara && t.length > pedidoPara.nome.length + 1) {
      const texto = q
        .trim()
        .slice(pedidoPara.nome.length + 1)
        .trim()
      r.push({
        chave: 'pedir',
        rotulo: `Pedir a ${pedidoPara.nome}: “${texto}”`,
        sub: 'envia na conversa direta',
        icone: <Broto cor={pedidoPara.cor} expressao={pedidoPara.expressao} tamanho={22} />,
        faz: async () => {
          const c =
            painel.conversas.find((x) => x.agenteId === pedidoPara.id) ??
            (await api.conversaCom(ws, pedidoPara.id))
          await api.envia(ws, c.id, texto)
          vai(`/w/${ws}/c/${c.id}`)
        },
      })
    }
    for (const a of painel.agentes) {
      if (t && !a.nome.toLowerCase().includes(t) && !a.funcao.toLowerCase().includes(t)) continue
      r.push({
        chave: `a${a.id}`,
        rotulo: a.nome,
        sub: `conversa · ${a.funcao}`,
        icone: <Broto cor={a.cor} estado={a.estado} expressao={a.expressao} tamanho={22} />,
        faz: async () => {
          const c = painel.conversas.find((x) => x.agenteId === a.id) ?? (await api.conversaCom(ws, a.id))
          vai(`/w/${ws}/c/${c.id}`)
        },
      })
    }
    for (const c of painel.conversas.filter((x) => x.tipo === 'canal')) {
      if (t && !c.nome.includes(t)) continue
      r.push({
        chave: `c${c.id}`,
        rotulo: `#${c.nome}`,
        sub: 'canal',
        icone: <Icone nome="hash" tamanho={18} />,
        faz: () => vai(`/w/${ws}/c/${c.id}`),
      })
    }
    for (const h of painel.habilidades) {
      if (t && !`${h.nome} ${h.titulo}`.toLowerCase().includes(t.replace(/^\//, ''))) continue
      r.push({
        chave: `h${h.id}`,
        rotulo: `/${h.nome}`,
        sub: `habilidade · ${h.titulo}`,
        icone: <Icone nome="raio" tamanho={18} />,
        faz: () => vai(`/w/${ws}/biblioteca/habilidades`),
      })
    }
    for (const p of wiki) {
      if (!t || !`${p.titulo} ${p.corpo}`.toLowerCase().includes(t)) continue
      r.push({
        chave: `w${p.id}`,
        rotulo: p.titulo,
        sub: 'wiki',
        icone: <Icone nome="biblioteca" tamanho={18} />,
        faz: () => vai(`/w/${ws}/biblioteca/wiki/${p.id}`),
      })
    }
    const paginas: [string, string, string][] = [
      ['Agentes', '/agentes', 'grade'],
      ['Trabalho', '/trabalho', 'trabalho'],
      ['Tarefas', '/trabalho/tarefas', 'trabalho'],
      ['Rotinas', '/trabalho/rotinas', 'relogio'],
      ['Biblioteca', '/biblioteca', 'biblioteca'],
      ['Habilidades', '/biblioteca/habilidades', 'raio'],
      ['Wiki do time', '/biblioteca/wiki', 'biblioteca'],
      ['Loja', '/loja', 'loja'],
      ['Uso e custo', '/ajustes/uso', 'ia'],
      ['Provedores de IA', '/ajustes/provedores', 'ia'],
      ['Configurações', '/ajustes', 'ajustes'],
    ]
    for (const [n, c, i] of paginas) {
      if (t && !n.toLowerCase().includes(t)) continue
      r.push({
        chave: c,
        rotulo: n,
        sub: 'página',
        icone: <Icone nome={i} tamanho={18} />,
        faz: () => vai(`/w/${ws}${c}`),
      })
    }
    return r.slice(0, 9)
  }, [painel, q, ws, wiki])

  const escolhe = async (i: number) => {
    const o = opcoes[i]
    if (!o) return
    await o.faz()
    fecha()
  }

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: clicar fora fecha; o teclado fecha com Esc
    <div className="fundo-modal" onMouseDown={(e) => e.target === e.currentTarget && fecha()}>
      <dialog open className="busca" aria-label="Buscar ou pedir">
        <div className="busca-campo">
          <Icone nome="busca" tamanho={17} />
          <input
            ref={ref}
            value={q}
            onChange={(e) => {
              setQ(e.target.value)
              setSel(0)
            }}
            placeholder="Ir para… ou “lia, resuma a semana”"
            aria-label="Buscar ou pedir"
            onKeyDown={(e) => {
              if (e.key === 'Escape') fecha()
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                setSel((s) => Math.min(opcoes.length - 1, s + 1))
              }
              if (e.key === 'ArrowUp') {
                e.preventDefault()
                setSel((s) => Math.max(0, s - 1))
              }
              if (e.key === 'Enter') {
                e.preventDefault()
                escolhe(sel)
              }
            }}
          />
          <kbd>esc</kbd>
        </div>
        <ul>
          {opcoes.map((o, i) => (
            <li key={o.chave}>
              <button
                type="button"
                className={i === sel ? 'sel' : ''}
                onMouseEnter={() => setSel(i)}
                onClick={() => escolhe(i)}
              >
                {o.icone}
                <span className="item-nome">{o.rotulo}</span>
                <span className="discreto">{o.sub}</span>
              </button>
            </li>
          ))}
          {opcoes.length === 0 && <li className="discreto busca-nada">Nada encontrado.</li>}
        </ul>
      </dialog>
    </div>
  )
}

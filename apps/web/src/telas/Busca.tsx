import type { PaginaWiki } from '@broto/tipos'
import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api'
import { vai } from '../rota'
import { useEstado } from '../store'
import { Broto } from '../ui/Broto'
import { Icone } from '../ui/Icone'

/** ⌘K: ir para algo ou pedir a um agente ("seiva, resuma…"). */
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
      grupo: string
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
        grupo: 'Pedir',
        rotulo: `Pedir a ${pedidoPara.nome}: “${texto}”`,
        sub: 'envia na conversa direta',
        icone: (
          <Broto
            cor={pedidoPara.cor}
            agenteId={pedidoPara.id}
            expressao={pedidoPara.expressao}
            tamanho={22}
          />
        ),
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
        grupo: 'Conversas',
        rotulo: a.nome,
        sub: `conversa · ${a.funcao}`,
        icone: <Broto cor={a.cor} agenteId={a.id} estado={a.estado} expressao={a.expressao} tamanho={22} />,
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
        grupo: 'Conversas',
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
        grupo: 'Biblioteca',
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
        grupo: 'Biblioteca',
        rotulo: p.titulo,
        sub: p.resumo || 'cérebro',
        icone: <Icone nome="biblioteca" tamanho={18} />,
        faz: () => vai(`/w/${ws}/biblioteca/wiki/${p.id}`),
      })
    }
    const paginas: [string, string, string, string][] = [
      ['Início e caixa de entrada', '', 'inicio', 'página'],
      ['Agentes', '/agentes', 'bot', 'página'],
      ['Tarefas', '/trabalho/tarefas', 'trabalho', 'página'],
      ['Rotinas', '/trabalho/rotinas', 'relogio', 'página'],
      ['Arquivos', '/biblioteca', 'arquivo', 'página'],
      ['Habilidades', '/biblioteca/habilidades', 'raio', 'página'],
      ['Cérebro do time', '/biblioteca/wiki', 'wiki', 'página'],
      ['Novo agente', '/novo', 'mais', 'ação'],
      ['Conectar um app', '/ajustes/apps', 'tomada', 'ação'],
      ['Convidar pessoas', '/ajustes/pessoas', 'pessoas', 'ação'],
      ['Configurações', '/ajustes', 'ajustes', 'configurações'],
      ['Sua conta', '/ajustes/conta', 'usuario', 'configurações'],
      ['Notificações', '/ajustes/notificacoes', 'sino', 'configurações'],
      ['Provedores de IA', '/ajustes/provedores', 'ia', 'configurações'],
      ['Apps conectados', '/ajustes/apps', 'tomada', 'configurações'],
      ['Máquinas', '/ajustes/maquinas', 'computador', 'configurações'],
      ['Cofre', '/ajustes/cofre', 'cadeado', 'configurações'],
      ['Uso e custo', '/ajustes/uso', 'grafico', 'configurações'],
      ['Pessoas do time', '/ajustes/pessoas', 'pessoas', 'configurações'],
      ['Auditoria', '/ajustes/auditoria', 'historico', 'configurações'],
      ['Workspace: exportar e apagar', '/ajustes/workspace', 'grade', 'configurações'],
    ]
    for (const [n, c, i, sub] of paginas) {
      if (t && !n.toLowerCase().includes(t)) continue
      r.push({
        chave: c || 'inicio',
        grupo: 'Ir para',
        rotulo: n,
        sub,
        icone: <Icone nome={i} tamanho={18} />,
        faz: () => vai(`/w/${ws}${c}`),
      })
    }
    // qualquer texto que não achou nada vira um pedido ao agente principal
    const principal =
      painel.agentes.find((a) => a.id === painel.workspace.ajustes.principalId) ?? painel.agentes[0]
    if (t && !pedidoPara && principal && t.length > 3) {
      r.push({
        chave: 'pedir-principal',
        grupo: 'Pedir',
        rotulo: `Pedir a ${principal.nome}: “${q.trim()}”`,
        sub: 'envia na conversa direta',
        icone: (
          <Broto cor={principal.cor} agenteId={principal.id} expressao={principal.expressao} tamanho={22} />
        ),
        faz: async () => {
          const c =
            painel.conversas.find((x) => x.agenteId === principal.id) ??
            (await api.conversaCom(ws, principal.id))
          await api.envia(ws, c.id, q.trim())
          vai(`/w/${ws}/c/${c.id}`)
        },
      })
    }
    // sem busca: as conversas e as páginas; com busca: o que achou, por grupo
    const limite: Record<string, number> = t
      ? { Pedir: 2, Conversas: 6, Biblioteca: 5, 'Ir para': 6 }
      : { Conversas: 6, 'Ir para': 7, Biblioteca: 0 }
    const ordem = ['Pedir', 'Conversas', 'Ir para', 'Biblioteca']
    return ordem.flatMap((g) => r.filter((x) => x.grupo === g).slice(0, limite[g] ?? 0))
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
            placeholder="Ir para… ou “seiva, resuma a semana”"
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
              {o.grupo !== opcoes[i - 1]?.grupo && <p className="busca-grupo">{o.grupo}</p>}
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

import type { Agente, Conversa } from '@broto/tipos'
import { useMemo, useState } from 'react'
import { api } from '../api'
import { useEstado } from '../store'
import { Broto } from './Broto'
import { Icone } from './Icone'

/** Data curta da lista: hora se for hoje, "ontem", dia da semana ou dia e mês. */
function dataCurta(t: number) {
  const d = new Date(t)
  const hoje = new Date()
  const dias = Math.floor(
    (new Date(hoje.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 864e5,
  )
  if (dias <= 0) return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  if (dias === 1) return 'ontem'
  if (dias < 7) return d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')
  return d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' }).replace('.', '')
}

interface Item {
  chave: string
  agente?: Agente
  conversa?: Conversa
  em: number
}

/**
 * A lista de conversas: um item por agente (a conversa direta com ele) e por canal, do mais
 * recente para o mais antigo, com quem precisa de você no topo. Recolhida, mostra só os Brotos.
 */
export function ListaLateral({
  compacta,
  conversaAberta,
  ir,
  buscar,
  novoAgente,
}: {
  compacta: boolean
  conversaAberta: string | null
  ir: (c: string) => void
  buscar: () => void
  novoAgente: () => void
}) {
  const painel = useEstado((e) => e.painel)
  const conta = useEstado((e) => e.conta)
  const execucoes = useEstado((e) => e.execucoes)
  const [filtro, setFiltro] = useState<'todas' | 'naoLidas'>('todas')
  const [busca, setBusca] = useState('')
  const [menu, setMenu] = useState(false)
  const [criaCanal, setCriaCanal] = useState(false)
  const [nomeCanal, setNomeCanal] = useState('')

  const dados = useMemo(() => {
    if (!painel) return null
    const pend = new Map<string, number>()
    for (const a of painel.aprovacoes) pend.set(a.agenteId, (pend.get(a.agenteId) ?? 0) + 1)
    const itens: Item[] = [
      ...painel.agentes.map((a) => {
        const c = painel.conversas.find((x) => x.tipo === 'direta' && x.agenteId === a.id)
        return { chave: a.id, agente: a, ...(c ? { conversa: c } : {}), em: c?.ultimaEm ?? a.criadoEm }
      }),
      ...painel.conversas
        .filter((c) => c.tipo === 'canal')
        .map((c) => ({ chave: c.id, conversa: c, em: c.ultimaEm ?? c.criadoEm })),
    ].sort((x, y) => y.em - x.em)
    return { pend, itens }
  }, [painel])
  if (!painel || !dados) return null
  const ws = painel.workspace.id
  const eu = conta?.pessoa?.id

  const t = busca.trim().toLowerCase()
  const visiveis = dados.itens.filter((i) => {
    if (filtro === 'naoLidas' && !(i.conversa?.naoLidas ?? 0) && !dados.pend.has(i.agente?.id ?? ''))
      return false
    if (!t) return true
    const nome = i.agente ? `${i.agente.nome} ${i.agente.funcao}` : (i.conversa?.nome ?? '')
    return nome.toLowerCase().includes(t)
  })
  const precisam = visiveis.filter((i) => i.agente && dados.pend.has(i.agente.id))
  const resto = visiveis.filter((i) => !(i.agente && dados.pend.has(i.agente.id)))

  const abre = async (i: Item) => {
    if (i.conversa) return ir(`/c/${i.conversa.id}`)
    if (!i.agente) return
    const c = await api.conversaCom(ws, i.agente.id)
    ir(`/c/${c.id}`)
  }

  const linha = (i: Item) => {
    const a = i.agente
    const c = i.conversa
    const sel = Boolean(c && c.id === conversaAberta)
    const nao = c?.naoLidas ?? 0
    const pede = a ? dados.pend.get(a.id) : 0
    const trabalho = a
      ? Object.values(execucoes).find(
          (e) => e.agenteId === a.id && (e.estado === 'rodando' || e.estado === 'na_fila'),
        )
      : undefined
    const previa = pede
      ? a?.atividade || 'Precisa do seu ok'
      : trabalho
        ? trabalho.passos.at(-1)?.texto.replace(/`/g, '') || 'Trabalhando…'
        : c?.previa
          ? `${c.previa.autorTipo === 'pessoa' && c.previa.autorId === eu ? 'Você: ' : ''}${c.previa.texto}`
          : a
            ? a.funcao || 'Comece uma conversa'
            : c?.descricao || 'Canal'
    const nome = a?.nome ?? `#${c?.nome}`
    if (compacta)
      return (
        <li key={i.chave}>
          <button
            type="button"
            className={`lista-avatar ${sel ? 'sel' : ''}`}
            onClick={() => abre(i)}
            aria-label={nome}
            title={nome}
          >
            {a ? (
              <Broto cor={a.cor} estado={a.estado} expressao={a.expressao} agenteId={a.id} tamanho={52} />
            ) : (
              <span className="canal-icone grande">
                <Icone nome="hash" tamanho={18} />
              </span>
            )}
            {pede ? (
              <span className="selo-atencao">{pede}</span>
            ) : nao ? (
              <span className="ponto-novo" />
            ) : null}
          </button>
        </li>
      )
    return (
      <li key={i.chave}>
        <button
          type="button"
          className={`lista-item ${sel ? 'sel' : ''} ${nao ? 'nao-lida' : ''}`}
          onClick={() => abre(i)}
        >
          <span className="lista-item-avatar">
            {a ? (
              <Broto cor={a.cor} estado={a.estado} expressao={a.expressao} agenteId={a.id} tamanho={52} />
            ) : (
              <span className="canal-icone grande">
                <Icone nome="hash" tamanho={18} />
              </span>
            )}
            {pede ? (
              <span className="selo-atencao" title="Precisa de você">
                <Icone nome="cadeado" tamanho={10} />
              </span>
            ) : null}
          </span>
          <span className="lista-item-textos">
            <span className="lista-item-linha">
              <span className="lista-item-nome">{nome}</span>
              {a?.funcao && <span className="lista-item-papel">{a.funcao}</span>}
              {painel.workspace.ajustes.principalId === a?.id && (
                <span className="estrela-principal" title="Agente principal">
                  <Icone nome="estrela" tamanho={11} />
                </span>
              )}
              <span className="espaco" />
              {c?.ultimaEm ? <span className="lista-item-data">{dataCurta(c.ultimaEm)}</span> : null}
            </span>
            <span className="lista-item-linha">
              <span className={`lista-item-previa ${pede ? 'atencao' : trabalho ? 'vivo' : ''}`}>
                {previa}
              </span>
              {nao > 0 && <span className="nao-lidas">{nao}</span>}
            </span>
          </span>
        </button>
      </li>
    )
  }

  return (
    <aside className={`lista-lateral ${compacta ? 'compacta' : ''}`} aria-label="Conversas">
      {compacta ? (
        <button type="button" className="topo-botao centro" aria-label="Buscar" onClick={buscar}>
          <Icone nome="busca" tamanho={16} />
        </button>
      ) : (
        <>
          <div className="lista-busca">
            <label className="campo-busca">
              <Icone nome="busca" tamanho={15} />
              <input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar"
                aria-label="Buscar nas conversas"
              />
            </label>
            <div className="menu-ancora">
              <button
                type="button"
                className="botao-redondo"
                aria-label="Novo"
                aria-expanded={menu}
                onClick={() => setMenu((v) => !v)}
              >
                <Icone nome="mais" tamanho={17} />
              </button>
              {menu && (
                <div className="menu">
                  <button
                    type="button"
                    onClick={() => {
                      setMenu(false)
                      novoAgente()
                    }}
                  >
                    <Icone nome="bot" tamanho={15} /> Novo agente <kbd className="menu-kbd">⇧⌘N</kbd>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenu(false)
                      setCriaCanal(true)
                    }}
                  >
                    <Icone nome="hash" tamanho={15} /> Novo canal
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenu(false)
                      ir('/loja')
                    }}
                  >
                    <Icone nome="loja" tamanho={15} /> Agentes prontos
                  </button>
                </div>
              )}
            </div>
          </div>
          <div className="lista-filtros" role="tablist" aria-label="Filtro">
            {(
              [
                ['todas', 'Todas'],
                ['naoLidas', 'Não lidas'],
              ] as const
            ).map(([k, rotulo]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={filtro === k}
                className={filtro === k ? 'sel' : ''}
                onClick={() => setFiltro(k)}
              >
                {rotulo}
              </button>
            ))}
          </div>
          {criaCanal && (
            <form
              className="form-canal"
              onSubmit={async (e) => {
                e.preventDefault()
                if (!nomeCanal.trim()) return
                const c = await api.criaCanal(ws, { nome: nomeCanal })
                setNomeCanal('')
                setCriaCanal(false)
                ir(`/c/${c.id}`)
              }}
            >
              <input
                autoFocus
                value={nomeCanal}
                onChange={(e) => setNomeCanal(e.target.value)}
                placeholder="nome-do-canal"
                aria-label="Nome do canal"
                onBlur={() => !nomeCanal && setCriaCanal(false)}
              />
            </form>
          )}
        </>
      )}
      <div className="lista-rolagem">
        {precisam.length > 0 && (
          <>
            {!compacta && (
              <p className="lista-secao">
                Precisa de você <span className="selo-numero">{painel.aprovacoes.length}</span>
              </p>
            )}
            <ul>{precisam.map(linha)}</ul>
            {!compacta && resto.length > 0 && <hr className="lista-divisa" />}
          </>
        )}
        <ul>{resto.map(linha)}</ul>
        {visiveis.length === 0 && !compacta && (
          <p className="discreto pequeno lista-nada">
            {filtro === 'naoLidas' ? 'Nada por ler.' : 'Nenhuma conversa com esse nome.'}
          </p>
        )}
      </div>
    </aside>
  )
}

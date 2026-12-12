import type { Agente, Conversa } from '@broto/tipos'
import { useMemo, useState } from 'react'
import { api } from '../api'
import { alternaConversa, recarrega, useEstado } from '../store'
import { useRascunhosDaLista } from '../telas/rascunhoNoAparelho'
import { Broto } from './Broto'
import { Icone } from './Icone'
import { Menu } from './Menu'
import { ItemComPonteiro } from './ponteiro'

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
 * recente para o mais antigo, com as fixadas no topo. Quem precisa de você ganha um cadeado no
 * Broto (o número mora no Início). Recolhida, mostra só os Brotos.
 */
const ocupadoAgente = (e?: string) => e === 'pensando' || e === 'trabalhando'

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
  const prefs = useEstado((e) => e.prefs)
  const rascunhosDaLista = useRascunhosDaLista(conta?.pessoa?.id, painel?.workspace.id)
  const [filtro, setFiltro] = useState<'todas' | 'naoLidas' | 'arquivadas'>('todas')
  const [menuItem, setMenuItem] = useState<string | null>(null)
  const [renomeia, setRenomeia] = useState<{ id: string; nome: string } | null>(null)
  const [apagar, setApagar] = useState<string | null>(null)
  const [busca, setBusca] = useState('')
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
  const fixadas = new Set(prefs?.conversas.fixadas ?? [])
  const silenciadas = new Set(prefs?.conversas.silenciadas ?? [])
  const arquivadas = new Set(prefs?.conversas.arquivadas ?? [])
  const visiveis = dados.itens.filter((i) => {
    const arq = arquivadas.has(i.chave)
    if (filtro === 'arquivadas' ? !arq : arq) return false
    if (
      filtro === 'naoLidas' &&
      (!(i.conversa?.naoLidas ?? 0) || silenciadas.has(i.chave)) &&
      !dados.pend.has(i.agente?.id ?? '')
    )
      return false
    if (!t) return true
    const nome = i.agente ? `${i.agente.nome} ${i.agente.funcao}` : (i.conversa?.nome ?? '')
    return nome.toLowerCase().includes(t)
  })
  // as fixadas no topo, na ordem em que foram fixadas; o resto pelo mais recente
  const precisam = visiveis
    .filter((i) => fixadas.has(i.chave))
    .sort((x, y) => [...fixadas].indexOf(x.chave) - [...fixadas].indexOf(y.chave))
  const resto = visiveis.filter((i) => !fixadas.has(i.chave))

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
    const mudo = silenciadas.has(i.chave)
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
    // o rascunho deste aparelho (#683): o pedido de ok ganha dele, e a conversa aberta não mostra o seu
    const rascunho = !pede && c && !sel ? rascunhosDaLista.get(c.id) : undefined
    const nome = a?.nome ?? `#${c?.nome}`
    if (compacta)
      return (
        <ItemComPonteiro
          key={i.chave}
          agenteId={a?.id}
          expressao={a?.expressao}
          ocupado={ocupadoAgente(a?.estado)}
        >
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
            ) : nao && !mudo ? (
              <span className="ponto-novo" />
            ) : null}
          </button>
        </ItemComPonteiro>
      )
    const aberto = menuItem === i.chave
    return (
      <ItemComPonteiro
        key={i.chave}
        agenteId={a?.id}
        expressao={a?.expressao}
        ocupado={ocupadoAgente(a?.estado)}
        className={`lista-li ${aberto ? 'com-menu' : ''}`}
      >
        <button
          type="button"
          className={`lista-item ${sel ? 'sel' : ''} ${nao && !mudo ? 'nao-lida' : ''}`}
          onClick={() => abre(i)}
          onContextMenu={(e) => {
            e.preventDefault()
            setMenuItem(i.chave)
          }}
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
              {a?.pausado && <span className="lista-item-pausado">pausado</span>}
              {fixadas.has(i.chave) && <Icone nome="fixar" tamanho={11} className="lista-item-marca" />}
              {mudo && <Icone nome="mudo" tamanho={12} className="lista-item-marca" />}
              <span className="espaco" />
              {c?.ultimaEm ? <span className="lista-item-data">{dataCurta(c.ultimaEm)}</span> : null}
            </span>
            <span className="lista-item-linha">
              {rascunho ? (
                <span className="lista-item-previa">
                  <span style={{ color: 'var(--texto)', fontWeight: 600 }}>Rascunho:</span> {rascunho}
                </span>
              ) : (
                <span className={`lista-item-previa ${pede ? 'atencao' : trabalho ? 'vivo' : ''}`}>
                  {previa}
                </span>
              )}
              {nao > 0 && <span className={`nao-lidas ${mudo ? 'mudo' : ''}`}>{nao}</span>}
            </span>
          </span>
        </button>
        <Menu
          rotulo={`Opções de ${nome}`}
          classeBase="lista-item-mais"
          aberto={aberto}
          aoMudar={(v) => setMenuItem(v ? i.chave : null)}
          itens={[
            {
              rotulo: fixadas.has(i.chave) ? 'Desafixar' : 'Fixar no topo',
              icone: 'fixar',
              faz: () => alternaConversa('fixadas', i.chave),
            },
            {
              rotulo: mudo ? 'Voltar a avisar' : 'Silenciar',
              icone: 'mudo',
              faz: () => alternaConversa('silenciadas', i.chave),
            },
            ...(c && nao > 0
              ? [
                  {
                    rotulo: 'Marcar como lida',
                    icone: 'ok',
                    faz: async () => {
                      await api.lida(ws, c.id).catch(() => {})
                      recarrega()
                    },
                  },
                ]
              : []),
            {
              rotulo: arquivadas.has(i.chave) ? 'Desarquivar' : 'Arquivar',
              icone: 'arquivo',
              faz: () => alternaConversa('arquivadas', i.chave),
            },
            ...(a ? [{ rotulo: 'Ver perfil', icone: 'bot', faz: () => ir(`/a/${a.id}`) }] : []),
            ...(c?.tipo === 'canal' && painel.cargo !== 'membro'
              ? [
                  {
                    rotulo: 'Renomear',
                    icone: 'lapis',
                    faz: () => setRenomeia({ id: c.id, nome: c.nome }),
                  },
                  { rotulo: 'Apagar canal', icone: 'lixo', perigo: true, faz: () => setApagar(c.id) },
                ]
              : []),
          ]}
        />
        {renomeia && renomeia.id === c?.id && c && (
          <form
            className="form-canal"
            onSubmit={async (e) => {
              e.preventDefault()
              if (!renomeia?.nome.trim()) return
              await api.mudaConversa(ws, c.id, { nome: renomeia.nome.trim().replace(/^#/, '') })
              setRenomeia(null)
              recarrega()
            }}
          >
            <input
              autoFocus
              value={renomeia.nome}
              onChange={(e) => setRenomeia({ id: c.id, nome: e.target.value })}
              onKeyDown={(e) => e.key === 'Escape' && setRenomeia(null)}
              onBlur={() => setRenomeia(null)}
              aria-label="Novo nome do canal"
            />
          </form>
        )}
        {apagar === c?.id && c && (
          <div
            className="confirma-lista"
            role="alertdialog"
            aria-label="Apagar o canal"
            onKeyDown={(e) => e.key === 'Escape' && setApagar(null)}
            ref={(el) => el?.querySelector<HTMLButtonElement>('button')?.focus()}
          >
            <p>
              Apagar <strong>#{c.nome}</strong> com todas as mensagens? Não dá para desfazer.
            </p>
            <div className="linha">
              <button type="button" className="botao botao-fantasma botao-p" onClick={() => setApagar(null)}>
                Cancelar
              </button>
              <button
                type="button"
                className="botao botao-perigo botao-p"
                onClick={async () => {
                  await api.apagaConversa(ws, c.id)
                  setApagar(null)
                  if (conversaAberta === c.id) ir('')
                  recarrega()
                }}
              >
                Apagar
              </button>
            </div>
          </div>
        )}
      </ItemComPonteiro>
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
            <Menu
              rotulo="Novo"
              icone="mais"
              classeBase="botao-redondo"
              itens={[
                { rotulo: 'Novo agente', icone: 'bot', atalho: '⇧⌘N', faz: novoAgente },
                { rotulo: 'Novo canal', icone: 'hash', faz: () => setCriaCanal(true) },
              ]}
            />
          </div>
          <div className="lista-filtros" role="tablist" aria-label="Filtro">
            {(
              [
                ['todas', 'Todas'],
                ['naoLidas', 'Não lidas'],
                ...(arquivadas.size ? ([['arquivadas', 'Arquivadas']] as const) : []),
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
            <ul>{precisam.map(linha)}</ul>
            {resto.length > 0 && <hr className="lista-divisa" />}
          </>
        )}
        <ul>{resto.map(linha)}</ul>
        {visiveis.length === 0 && !compacta && (
          <p className="discreto pequeno lista-nada">
            {filtro === 'naoLidas'
              ? 'Nada por ler.'
              : filtro === 'arquivadas'
                ? 'Nada arquivado.'
                : 'Nenhuma conversa com esse nome.'}
          </p>
        )}
      </div>
    </aside>
  )
}

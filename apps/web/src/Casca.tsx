import { useEffect, useState } from 'react'
import { api } from './api'
import { casa, vai } from './rota'
import { fechaWorkspace, muda, useEstado } from './store'
import { Agente } from './telas/Agente'
import { Agentes } from './telas/Agentes'
import { Ajustes } from './telas/Ajustes'
import { Aprovar } from './telas/Aprovar'
import { Atalhos } from './telas/Atalhos'
import { Biblioteca } from './telas/Biblioteca'
import { Busca } from './telas/Busca'
import { Caixa, naoVistos } from './telas/Caixa'
import { Conversa } from './telas/Conversa'
import { Inicio } from './telas/Inicio'
import { Loja } from './telas/Loja'
import { NovoAgente } from './telas/NovoAgente'
import { Trabalho } from './telas/Trabalho'
import { Broto } from './ui/Broto'
import { iniciais } from './ui/base'
import { Icone } from './ui/Icone'
import { ListaLateral } from './ui/Lista'
import { ModeloAgente } from './ui/Modelo'

/** Preferência guardada neste navegador (lista recolhida, painel aberto, abas). */
function usePreferencia<T>(chave: string, inicial: T): [T, (v: T | ((x: T) => T)) => void] {
  const [v, setV] = useState<T>(() => {
    try {
      const s = localStorage.getItem(`broto:${chave}`)
      return s === null ? inicial : (JSON.parse(s) as T)
    } catch {
      return inicial
    }
  })
  const muda = (x: T | ((y: T) => T)) =>
    setV((atual) => {
      const novo = typeof x === 'function' ? (x as (y: T) => T)(atual) : x
      try {
        localStorage.setItem(`broto:${chave}`, JSON.stringify(novo))
      } catch {}
      return novo
    })
  return [v, muda]
}

/**
 * A casca: moldura escura com a barra de abas em cima e o trilho de páginas à esquerda; dentro,
 * um cartão com a lista de conversas, o conteúdo e o painel do agente. Abaixo de 64rem vira uma
 * coluna com barra inferior.
 */
export function Casca({ caminho }: { caminho: string }) {
  const painel = useEstado((e) => e.painel)
  const conta = useEstado((e) => e.conta)
  const execucoes = useEstado((e) => e.execucoes)
  const caixaNova = naoVistos(useEstado((e) => e.caixa))
  const ws0 = painel?.workspace.id ?? ''
  const [compacta, setCompacta] = usePreferencia('lista-compacta', false)
  // o painel do agente fica aberto no computador e fechado no celular, cada um com sua escolha
  const [largo] = useState(() => typeof matchMedia !== 'function' || matchMedia('(min-width: 64rem)').matches)
  const [painelAberto, setPainelAberto] = usePreferencia(
    largo ? 'painel-agente' : 'painel-agente-celular',
    largo,
  )
  const [abas, setAbas] = usePreferencia<string[]>(`abas:${ws0}`, [])
  const [atalhos, setAtalhos] = useState(false)
  const [busca, setBusca] = useState(false)
  const [listaCelular, setListaCelular] = useState(false)
  const [menuConta, setMenuConta] = useState(false)

  const base = `/w/${ws0}`
  const rota = caminho.slice(base.length) || '/'
  const conversaAberta = (casa('/c/:id', rota) ?? casa('/c/:id/t/:thread', rota))?.id ?? null

  // cada conversa aberta vira uma aba (no máximo oito, a mais nova à direita)
  // biome-ignore lint/correctness/useExhaustiveDependencies: só quando muda a conversa
  useEffect(() => {
    if (conversaAberta && !abas.includes(conversaAberta)) setAbas((a) => [...a, conversaAberta].slice(-8))
  }, [conversaAberta])

  useEffect(() => {
    const atalho = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey
      const k = e.key.toLowerCase()
      if (mod && k === 'k') {
        e.preventDefault()
        setBusca(true)
      } else if (mod && k === '/') {
        e.preventDefault()
        setAtalhos((v) => !v)
      } else if (mod && e.shiftKey && k === 'a') {
        e.preventDefault()
        if (ws0) vai(`/w/${ws0}/agentes`)
      } else if (mod && e.shiftKey && k === 'n') {
        e.preventDefault()
        if (ws0) vai(`/w/${ws0}/novo`)
      } else if (mod && k === 'b') {
        e.preventDefault()
        setCompacta((v) => !v)
      } else if (mod && k === '.') {
        e.preventDefault()
        setPainelAberto((v) => !v)
      }
    }
    window.addEventListener('keydown', atalho)
    return () => window.removeEventListener('keydown', atalho)
  }, [ws0, setCompacta, setPainelAberto])

  if (!painel || !conta?.pessoa) return null
  const ws = painel.workspace.id
  const ir = (c: string) => {
    setListaCelular(false)
    vai(base + c)
  }
  const novoAgente = (modelo?: string) => ir(modelo ? `/novo/${modelo}` : '/novo')

  const tela = (() => {
    let p = casa('/c/:id', rota) ?? casa('/c/:id/t/:thread', rota)
    if (p) return <Conversa key={p.id} id={p.id as string} thread={p.thread ?? null} painel={painelAberto} />
    p = casa('/novo', rota) ?? casa('/novo/:modelo', rota)
    if (p) return <NovoAgente key={p.modelo ?? ''} modeloInicial={p.modelo} />
    p = casa('/a/:id', rota) ?? casa('/a/:id/:aba', rota)
    if (p) return <Agente key={p.id} id={p.id as string} aba={p.aba ?? 'visao'} />
    if (rota === '/agentes' || rota === '/trabalho/agentes')
      return <Agentes novoAgente={() => novoAgente()} />
    if (rota === '/trabalho/entregas') return <Biblioteca aba="arquivos" />
    p = casa('/biblioteca', rota) ?? casa('/biblioteca/:aba', rota) ?? casa('/biblioteca/:aba/:id', rota)
    if (p) return <Biblioteca aba={p.aba ?? 'arquivos'} id={p.id} />
    p = casa('/loja', rota) ?? casa('/loja/:aba', rota)
    if (p) return <Loja aba={p.aba ?? 'agentes'} novoAgente={(m) => novoAgente(m)} />
    p = casa('/trabalho', rota) ?? casa('/trabalho/:aba', rota)
    if (p) return <Trabalho aba={p.aba ?? 'agora'} />
    p = casa('/ajustes', rota) ?? casa('/ajustes/:secao', rota)
    if (p) return <Ajustes secao={p.secao ?? 'geral'} />
    if (rota === '/aprovar') return <Aprovar />
    if (rota === '/caixa') return <Caixa />
    return <Inicio novoAgente={() => novoAgente()} />
  })()

  const pagina = rota.startsWith('/c/')
    ? 'conversa'
    : rota.startsWith('/novo')
      ? 'novo'
      : rota.startsWith('/a/') || rota === '/agentes' || rota === '/trabalho/agentes'
        ? 'agentes'
        : rota.startsWith('/biblioteca') || rota === '/trabalho/entregas'
          ? 'biblioteca'
          : rota.startsWith('/loja')
            ? 'loja'
            : rota.startsWith('/trabalho')
              ? 'trabalho'
              : rota.startsWith('/ajustes/uso')
                ? 'uso'
                : rota.startsWith('/ajustes')
                  ? 'ajustes'
                  : rota === '/caixa' || rota === '/aprovar'
                    ? 'caixa'
                    : 'inicio'
  // a lista de conversas acompanha as telas de conversa; as outras páginas têm navegação própria
  const comLista = pagina === 'conversa' || pagina === 'inicio' || pagina === 'novo'

  // o Broto da moldura resume o time: esperando seu ok, trabalhando, ou dormindo de madrugada
  const pendentes = painel.aprovacoes.length
  const rodando = Object.values(execucoes).some((x) => x.estado === 'rodando' || x.estado === 'na_fila')
  const hora = new Date().getHours()
  const estadoTime = pendentes
    ? 'esperando'
    : rodando
      ? 'trabalhando'
      : hora >= 23 || hora < 6
        ? 'dormindo'
        : 'parado'

  const conversaAtual = conversaAberta ? painel.conversas.find((c) => c.id === conversaAberta) : undefined
  const agenteAtual = conversaAtual?.agenteId
    ? painel.agentes.find((a) => a.id === conversaAtual.agenteId)
    : undefined

  // a primeira página do trilho volta para a última conversa (ou a do agente principal)
  const abreConversas = async () => {
    const ultima = abas.at(-1)
    if (ultima && painel.conversas.some((c) => c.id === ultima)) return ir(`/c/${ultima}`)
    const principal =
      painel.agentes.find((a) => a.id === painel.workspace.ajustes.principalId) ?? painel.agentes[0]
    if (!principal) return novoAgente()
    const c =
      painel.conversas.find((x) => x.tipo === 'direta' && x.agenteId === principal.id) ??
      (await api.conversaCom(ws, principal.id))
    ir(`/c/${c.id}`)
  }

  const fechaAba = (id: string) => {
    const resto = abas.filter((x) => x !== id)
    setAbas(resto)
    if (id === conversaAberta) {
      const outra = resto.at(-1)
      ir(outra ? `/c/${outra}` : '')
    }
  }

  const TITULO_PAGINA: Record<string, [string, string]> = {
    inicio: ['Início', 'inicio'],
    novo: ['Novo agente', 'mais'],
    agentes: ['Agentes', 'grade'],
    biblioteca: ['Biblioteca', 'pilha'],
    loja: ['Loja', 'loja'],
    trabalho: ['Trabalho', 'tarefas'],
    uso: ['Uso e custo', 'grafico'],
    ajustes: ['Configurações', 'ajustes'],
    caixa: ['Caixa de entrada', 'caixa'],
  }

  return (
    <div className={`app ${comLista ? 'com-lista' : ''} ${listaCelular ? 'lista-celular' : ''}`}>
      <header className="app-topo">
        <button
          type="button"
          className="topo-botao so-largo"
          aria-label={compacta ? 'Mostrar a lista' : 'Recolher a lista'}
          title={`${compacta ? 'Mostrar' : 'Recolher'} a lista (⌘B)`}
          onClick={() => setCompacta((v) => !v)}
          disabled={!comLista}
        >
          <Icone nome="lateral" tamanho={17} />
        </button>
        <button
          type="button"
          className="topo-botao so-celular"
          aria-label="Conversas"
          onClick={() => setListaCelular((v) => !v)}
        >
          <Icone nome="menu" tamanho={18} />
        </button>
        <nav className="abas-topo" aria-label="Abas">
          {abas
            .map((id) => painel.conversas.find((c) => c.id === id))
            .filter((c) => c !== undefined)
            .map((c) => {
              const a = c.agenteId ? painel.agentes.find((x) => x.id === c.agenteId) : undefined
              const sel = c.id === conversaAberta
              return (
                <div key={c.id} className={`aba-topo ${sel ? 'sel' : ''}`}>
                  <button type="button" className="aba-topo-abre" onClick={() => ir(`/c/${c.id}`)}>
                    {a ? (
                      <Broto cor={a.cor} estado={a.estado} expressao={a.expressao} tamanho={18} />
                    ) : (
                      <Icone nome="hash" tamanho={14} />
                    )}
                    <span className="aba-topo-nome">{a?.nome ?? c.nome}</span>
                    {(a?.funcao || (!a && c.descricao)) && (
                      <span className="aba-topo-sub">· {a ? a.funcao : c.descricao}</span>
                    )}
                    {(c.naoLidas ?? 0) > 0 && !sel && <span className="ponto-novo" />}
                  </button>
                  <button
                    type="button"
                    className="aba-topo-fecha"
                    aria-label={`Fechar a aba ${a?.nome ?? c.nome}`}
                    onClick={() => fechaAba(c.id)}
                  >
                    <Icone nome="x" tamanho={12} />
                  </button>
                </div>
              )
            })}
          {pagina !== 'conversa' && (
            <div className="aba-topo sel aba-pagina">
              <span className="aba-topo-abre">
                <Icone nome={TITULO_PAGINA[pagina]?.[1] ?? 'grade'} tamanho={14} />
                <span className="aba-topo-nome">{TITULO_PAGINA[pagina]?.[0]}</span>
              </span>
            </div>
          )}
          <button
            type="button"
            className="topo-botao"
            aria-label="Abrir outra conversa"
            title="Abrir outra conversa (⌘K)"
            onClick={() => setBusca(true)}
          >
            <Icone nome="mais" tamanho={16} />
          </button>
        </nav>
        <span className="espaco" />
        {agenteAtual && <ModeloAgente agente={agenteAtual} />}
        {pagina === 'conversa' && (
          <button
            type="button"
            className={`topo-botao ${painelAberto ? 'ativo' : ''}`}
            aria-label={painelAberto ? 'Fechar o painel' : 'Abrir o painel'}
            aria-pressed={painelAberto}
            title={`${painelAberto ? 'Fechar' : 'Abrir'} o painel (⌘.)`}
            onClick={() => setPainelAberto((v) => !v)}
          >
            <Icone nome="painel" tamanho={17} />
          </button>
        )}
      </header>

      <nav className="app-trilho" aria-label="Páginas">
        <ItemTrilho icone="bot" rotulo="Conversas" ativo={pagina === 'conversa'} onClick={abreConversas} />
        <ItemTrilho icone="inicio" rotulo="Início" ativo={pagina === 'inicio'} onClick={() => ir('')} />
        <ItemTrilho
          icone="caixa"
          rotulo={largo ? 'Caixa de entrada' : 'Caixa'}
          ativo={pagina === 'caixa'}
          contador={caixaNova}
          onClick={() => ir('/caixa')}
        />
        <ItemTrilho
          icone="tarefas"
          rotulo="Trabalho"
          ativo={pagina === 'trabalho'}
          vivo={rodando}
          onClick={() => ir('/trabalho')}
        />
        <ItemTrilho
          icone="grade"
          rotulo="Agentes"
          ativo={pagina === 'agentes'}
          onClick={() => ir('/agentes')}
          so="largo"
        />
        <ItemTrilho
          icone="pilha"
          rotulo="Biblioteca"
          ativo={pagina === 'biblioteca'}
          onClick={() => ir('/biblioteca')}
        />
        <ItemTrilho
          icone="grafico"
          rotulo="Uso e custo"
          ativo={pagina === 'uso'}
          onClick={() => ir('/ajustes/uso')}
          so="largo"
        />
        <span className="trilho-espaco" />
        <ItemTrilho
          icone="loja"
          rotulo="Loja"
          ativo={pagina === 'loja'}
          onClick={() => ir('/loja')}
          so="largo"
        />
        <ItemTrilho
          icone="ajuda"
          rotulo="Atalhos (⌘/)"
          ativo={false}
          onClick={() => setAtalhos(true)}
          so="largo"
        />
        <ItemTrilho
          icone="ajustes"
          rotulo="Configurações"
          ativo={pagina === 'ajustes'}
          onClick={() => ir('/ajustes')}
          so="largo"
        />
        <div className="trilho-conta so-largo">
          <button
            type="button"
            className="trilho-time"
            aria-label={`${painel.workspace.nome} e sua conta`}
            title={painel.workspace.nome}
            onClick={() => setMenuConta((v) => !v)}
          >
            <Broto cor="ouro" estado={estadoTime} tamanho={30} interativo />
          </button>
          {menuConta && (
            <div className="menu menu-conta">
              <p className="menu-cabeca">
                <strong>{painel.workspace.nome}</strong>
                <span>
                  {conta.pessoa.nome} · {conta.pessoa.email}
                </span>
              </p>
              <button
                type="button"
                onClick={() => {
                  setMenuConta(false)
                  ir('/ajustes')
                }}
              >
                <Icone nome="ajustes" tamanho={15} /> Configurações
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuConta(false)
                  setAtalhos(true)
                }}
              >
                <Icone nome="teclado" tamanho={15} /> Atalhos <kbd className="menu-kbd">⌘/</kbd>
              </button>
              <button
                type="button"
                className="perigo"
                onClick={async () => {
                  await api.sair()
                  fechaWorkspace()
                  muda(() => ({ conta: { pessoa: null } }))
                  vai('/', true)
                }}
              >
                <Icone nome="sair" tamanho={15} /> Sair
              </button>
            </div>
          )}
        </div>
        <button
          type="button"
          className="trilho-item so-celular"
          aria-label="Sua conta"
          onClick={() => ir('/ajustes')}
        >
          <span className="avatar-pessoa pequeno">{iniciais(conta.pessoa.nome)}</span>
        </button>
      </nav>

      <div className="app-cartao">
        {comLista && (
          <ListaLateral
            compacta={compacta}
            conversaAberta={conversaAberta}
            ir={ir}
            buscar={() => setBusca(true)}
            novoAgente={() => novoAgente()}
          />
        )}
        <main className="app-conteudo">{tela}</main>
      </div>

      {busca && <Busca fecha={() => setBusca(false)} />}
      {atalhos && <Atalhos fecha={() => setAtalhos(false)} />}
    </div>
  )
}

function ItemTrilho({
  icone,
  rotulo,
  ativo,
  contador,
  vivo,
  onClick,
  so,
}: {
  icone: string
  rotulo: string
  ativo: boolean
  contador?: number
  vivo?: boolean
  onClick: () => void
  so?: 'largo'
}) {
  return (
    <button
      type="button"
      className={`trilho-item ${ativo ? 'ativo' : ''} ${so === 'largo' ? 'so-largo' : ''}`}
      aria-label={rotulo}
      aria-current={ativo ? 'page' : undefined}
      title={rotulo}
      onClick={onClick}
    >
      <Icone nome={icone} tamanho={19} />
      <span className="trilho-rotulo">{rotulo.replace(/ \(.*\)$/, '')}</span>
      {contador ? <span className="contador">{contador > 99 ? '99+' : contador}</span> : null}
      {vivo && !contador ? <span className="trilho-vivo" /> : null}
    </button>
  )
}

import { useEffect, useMemo, useState } from 'react'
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
import { ESTADO_INFO, iniciais } from './ui/base'
import { Icone } from './ui/Icone'

/** Trilho · lista · conteúdo. Abaixo de 64rem vira uma coluna com barra inferior. */
export function Casca({ caminho }: { caminho: string }) {
  const painel = useEstado((e) => e.painel)
  const conta = useEstado((e) => e.conta)
  const execucoes = useEstado((e) => e.execucoes)
  const caixaNova = naoVistos(useEstado((e) => e.caixa))
  // null: fechado; '' : modelo automático; outro: id do modelo
  const [novoAgente, setNovoAgente] = useState<string | null>(null)
  const [atalhos, setAtalhos] = useState(false)
  const [busca, setBusca] = useState(false)
  const [lista, setLista] = useState(false)
  const [menuConta, setMenuConta] = useState(false)
  const ws0 = painel?.workspace.id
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
        setNovoAgente('')
      }
    }
    window.addEventListener('keydown', atalho)
    return () => window.removeEventListener('keydown', atalho)
  }, [ws0])
  if (!painel || !conta?.pessoa) return null
  const ws = painel.workspace.id
  const base = `/w/${ws}`
  const rota = caminho.slice(base.length) || '/'

  const tela = (() => {
    let p = casa('/c/:id', rota) ?? casa('/c/:id/t/:thread', rota)
    if (p) return <Conversa key={p.id} id={p.id as string} thread={p.thread ?? null} />
    p = casa('/a/:id', rota) ?? casa('/a/:id/:aba', rota)
    if (p) return <Agente key={p.id} id={p.id as string} aba={p.aba ?? 'visao'} />
    if (rota === '/agentes' || rota === '/trabalho/agentes')
      return <Agentes novoAgente={() => setNovoAgente('')} />
    if (rota === '/trabalho/entregas') return <Biblioteca aba="arquivos" />
    p = casa('/biblioteca', rota) ?? casa('/biblioteca/:aba', rota) ?? casa('/biblioteca/:aba/:id', rota)
    if (p) return <Biblioteca aba={p.aba ?? 'arquivos'} id={p.id} />
    if (rota === '/loja') return <Loja novoAgente={(m) => setNovoAgente(m)} />
    p = casa('/trabalho', rota) ?? casa('/trabalho/:aba', rota)
    if (p) return <Trabalho aba={p.aba ?? 'agora'} />
    p = casa('/ajustes', rota) ?? casa('/ajustes/:secao', rota)
    if (p) return <Ajustes secao={p.secao ?? 'geral'} />
    if (rota === '/aprovar') return <Aprovar />
    if (rota === '/caixa') return <Caixa />
    return <Inicio novoAgente={() => setNovoAgente('')} />
  })()

  const trabalhando = Object.values(execucoes).filter((e) => e.estado === 'rodando').length
  const pendentes = painel.aprovacoes.length
  // o Broto do trilho resume o time: esperando seu ok, trabalhando, ou dormindo de madrugada
  const rodando = Object.values(execucoes).some((x) => x.estado === 'rodando' || x.estado === 'na_fila')
  const hora = new Date().getHours()
  const estadoTime = pendentes
    ? 'esperando'
    : rodando
      ? 'trabalhando'
      : hora >= 23 || hora < 6
        ? 'dormindo'
        : 'parado'
  const tituloTime = pendentes
    ? `${pendentes} ${pendentes === 1 ? 'pedido espera' : 'pedidos esperam'} seu ok`
    : rodando
      ? 'O time está trabalhando'
      : 'broto.chat'
  const ativo = rota.startsWith('/c/')
    ? 'conversa'
    : rota.startsWith('/a/') || rota === '/agentes' || rota === '/trabalho/agentes'
      ? 'agente'
      : rota.startsWith('/biblioteca') || rota === '/trabalho/entregas'
        ? 'biblioteca'
        : rota === '/loja'
          ? 'loja'
          : rota.startsWith('/trabalho')
            ? 'trabalho'
            : rota.startsWith('/ajustes')
              ? 'ajustes'
              : rota === '/aprovar'
                ? 'aprovar'
                : rota === '/caixa'
                  ? 'caixa'
                  : 'inicio'

  const ir = (c: string) => {
    setLista(false)
    vai(base + c)
  }

  return (
    <div className="casca">
      <nav className="trilho" aria-label="Principal">
        <a
          className="trilho-logo"
          href={base}
          onClick={(e) => {
            e.preventDefault()
            ir('')
          }}
          aria-label="broto.chat"
          title={tituloTime}
        >
          <Broto cor="ouro" estado={estadoTime} tamanho={30} interativo seguir />
        </a>
        <ItemTrilho icone="inicio" rotulo="Início" ativo={ativo === 'inicio'} onClick={() => ir('')} />
        <ItemTrilho
          icone="caixa"
          rotulo={caixaNova ? `Caixa de entrada · ${caixaNova} novos` : 'Caixa de entrada'}
          ativo={ativo === 'caixa'}
          contador={caixaNova}
          onClick={() => ir('/caixa')}
        />
        <ItemTrilho
          icone="conversa"
          rotulo="Conversas"
          ativo={ativo === 'conversa'}
          onClick={() => setLista((v) => !v)}
          so="celular"
        />
        <ItemTrilho
          icone="grade"
          rotulo="Agentes"
          ativo={ativo === 'agente'}
          onClick={() => ir('/agentes')}
        />
        <ItemTrilho
          icone="trabalho"
          rotulo="Trabalho"
          ativo={ativo === 'trabalho'}
          onClick={() => ir('/trabalho')}
        />
        <ItemTrilho
          icone="biblioteca"
          rotulo="Biblioteca"
          ativo={ativo === 'biblioteca'}
          onClick={() => ir('/biblioteca')}
        />
        <ItemTrilho icone="loja" rotulo="Loja" ativo={ativo === 'loja'} onClick={() => ir('/loja')} />
        <span className="trilho-espaco" />
        {trabalhando > 0 && (
          <button
            type="button"
            className="trilho-vivo"
            title={`${trabalhando} trabalhando agora`}
            onClick={() => ir('/trabalho')}
          >
            {trabalhando}
          </button>
        )}
        <ItemTrilho
          icone="ajustes"
          rotulo="Configurações"
          ativo={ativo === 'ajustes'}
          onClick={() => ir('/ajustes')}
        />
        <div className="trilho-conta">
          <button
            type="button"
            className="avatar-pessoa"
            aria-label="Sua conta"
            onClick={() => setMenuConta((v) => !v)}
          >
            {iniciais(conta.pessoa.nome)}
          </button>
          {menuConta && (
            <div className="menu menu-conta">
              <p className="menu-cabeca">
                <strong>{conta.pessoa.nome}</strong>
                <span>{conta.pessoa.email}</span>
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
      </nav>

      <Lista
        aberta={lista}
        ir={ir}
        rota={rota}
        novoAgente={() => setNovoAgente('')}
        buscar={() => setBusca(true)}
      />

      <main className="conteudo">{tela}</main>

      <nav className="barra-celular" aria-label="Principal">
        <ItemCelular icone="inicio" texto="Início" ativo={ativo === 'inicio'} onClick={() => ir('')} />
        <ItemCelular icone="conversa" texto="Conversas" ativo={lista} onClick={() => setLista((v) => !v)} />
        <ItemCelular
          icone="caixa"
          texto="Caixa"
          ativo={ativo === 'caixa' || ativo === 'aprovar'}
          contador={caixaNova}
          onClick={() => ir('/caixa')}
        />
        <ItemCelular
          icone="grade"
          texto="Agentes"
          ativo={ativo === 'agente'}
          onClick={() => ir('/agentes')}
        />
        <ItemCelular
          icone="trabalho"
          texto="Trabalho"
          ativo={ativo === 'trabalho'}
          onClick={() => ir('/trabalho')}
        />
      </nav>

      {novoAgente !== null && (
        <NovoAgente modeloInicial={novoAgente || undefined} fecha={() => setNovoAgente(null)} />
      )}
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
  onClick,
  so,
}: {
  icone: string
  rotulo: string
  ativo: boolean
  contador?: number
  onClick: () => void
  so?: 'celular'
}) {
  return (
    <button
      type="button"
      className={`trilho-item ${ativo ? 'ativo' : ''} ${so === 'celular' ? 'so-celular' : ''}`}
      aria-label={rotulo}
      title={rotulo}
      onClick={onClick}
    >
      <Icone nome={icone} tamanho={19} />
      {contador ? <span className="contador">{contador}</span> : null}
    </button>
  )
}

function ItemCelular({
  icone,
  texto,
  ativo,
  contador,
  onClick,
}: {
  icone: string
  texto: string
  ativo: boolean
  contador?: number
  onClick: () => void
}) {
  return (
    <button type="button" className={ativo ? 'ativo' : ''} onClick={onClick}>
      <Icone nome={icone} tamanho={20} />
      <span>{texto}</span>
      {contador ? <span className="contador">{contador}</span> : null}
    </button>
  )
}

function Lista({
  aberta,
  ir,
  rota,
  novoAgente,
  buscar,
}: {
  aberta: boolean
  ir: (c: string) => void
  rota: string
  novoAgente: () => void
  buscar: () => void
}) {
  const painel = useEstado((e) => e.painel)
  const execucoes = useEstado((e) => e.execucoes)
  const [criaCanal, setCriaCanal] = useState(false)
  const [nomeCanal, setNomeCanal] = useState('')
  const dados = useMemo(() => {
    if (!painel) return null
    const diretas = painel.conversas.filter((c) => c.tipo === 'direta')
    const canais = painel.conversas.filter((c) => c.tipo === 'canal')
    const conversaDo = new Map(diretas.map((c) => [c.agenteId, c]))
    const pendentesPorAgente = new Map<string, number>()
    for (const a of painel.aprovacoes)
      pendentesPorAgente.set(a.agenteId, (pendentesPorAgente.get(a.agenteId) ?? 0) + 1)
    const esperando = painel.agentes.filter((a) => pendentesPorAgente.has(a.id))
    const outros = painel.agentes.filter((a) => !pendentesPorAgente.has(a.id))
    return { canais, conversaDo, pendentesPorAgente, esperando, outros }
  }, [painel])
  if (!painel || !dados) return null
  const ws = painel.workspace

  const abreAgente = async (agenteId: string) => {
    const c = dados.conversaDo.get(agenteId) ?? (await api.conversaCom(ws.id, agenteId))
    ir(`/c/${c.id}`)
  }
  const trabalhoDe = (agenteId: string) =>
    Object.values(execucoes).find((e) => e.agenteId === agenteId && e.estado === 'rodando')

  const itemAgente = (a: (typeof painel.agentes)[number]) => {
    const c = dados.conversaDo.get(a.id)
    const sel = c && rota === `/c/${c.id}`
    const info = ESTADO_INFO[a.estado]
    const pend = dados.pendentesPorAgente.get(a.id)
    const sub = pend
      ? a.atividade || 'precisa do seu ok'
      : trabalhoDe(a.id)?.titulo || (a.estado === 'parado' ? a.funcao : info.texto)
    return (
      <li key={a.id}>
        <button type="button" className={`item-lista ${sel ? 'sel' : ''}`} onClick={() => abreAgente(a.id)}>
          <Broto cor={a.cor} estado={a.estado} expressao={a.expressao} agenteId={a.id} tamanho={32} />
          <span className="item-textos">
            <span className="item-nome">
              {a.nome}
              {painel.workspace.ajustes.principalId === a.id && (
                <span className="estrela-principal" title="Agente principal">
                  <Icone nome="estrela" tamanho={11} />
                </span>
              )}
            </span>
            <span className={`item-sub papel-texto-${pend ? 'atencao' : info.papel}`}>{sub}</span>
          </span>
          {c?.naoLidas ? <span className="nao-lidas">{c.naoLidas}</span> : null}
        </button>
      </li>
    )
  }

  return (
    <aside className={`lista ${aberta ? 'aberta' : ''}`} aria-label="Conversas">
      <div className="lista-topo">
        <span className="ws-nome">{ws.nome}</span>
      </div>
      <button type="button" className="busca-falsa" onClick={buscar}>
        <Icone nome="busca" tamanho={15} />
        <span>Buscar ou pedir</span>
        <kbd>⌘K</kbd>
      </button>
      <div className="lista-rolagem">
        {dados.esperando.length > 0 && (
          <section className="bloco-atencao" aria-label="Precisa de você">
            <p className="secao-titulo atencao">PRECISA DE VOCÊ · {painel.aprovacoes.length}</p>
            <ul>{dados.esperando.map(itemAgente)}</ul>
          </section>
        )}
        <p className="secao-titulo">AGENTES</p>
        <ul>{dados.outros.map(itemAgente)}</ul>
        <button type="button" className="item-acao" onClick={novoAgente}>
          <Icone nome="mais" tamanho={15} /> Novo agente
        </button>
        <p className="secao-titulo">CANAIS</p>
        <ul>
          {dados.canais.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                className={`item-canal ${rota === `/c/${c.id}` ? 'sel' : ''} ${c.naoLidas ? 'forte' : ''}`}
                onClick={() => ir(`/c/${c.id}`)}
              >
                <Icone nome="hash" tamanho={15} />
                <span>{c.nome}</span>
                {c.naoLidas ? <span className="nao-lidas">{c.naoLidas}</span> : null}
              </button>
            </li>
          ))}
        </ul>
        <button type="button" className="item-acao so-celular" onClick={() => ir('/biblioteca')}>
          <Icone nome="biblioteca" tamanho={15} /> Biblioteca
        </button>
        <button type="button" className="item-acao so-celular" onClick={() => ir('/loja')}>
          <Icone nome="loja" tamanho={15} /> Loja
        </button>
        <button type="button" className="item-acao so-celular" onClick={() => ir('/ajustes')}>
          <Icone nome="ajustes" tamanho={15} /> Configurações
        </button>
        {criaCanal ? (
          <form
            className="form-canal"
            onSubmit={async (e) => {
              e.preventDefault()
              if (!nomeCanal.trim()) return
              const c = await api.criaCanal(ws.id, { nome: nomeCanal })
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
        ) : (
          <button type="button" className="item-acao" onClick={() => setCriaCanal(true)}>
            <Icone nome="mais" tamanho={15} /> Novo canal
          </button>
        )}
      </div>
    </aside>
  )
}

import { useEffect, useState } from 'react'
import { api } from './api'
import { casa, vai } from './rota'
import { fechaWorkspace, muda, ouveAvisos, useEstado } from './store'
import { Agente } from './telas/Agente'
import { Ajustes } from './telas/Ajustes'
import { Atalhos } from './telas/Atalhos'
import { Biblioteca } from './telas/Biblioteca'
import { Busca } from './telas/Busca'
import { entregasNovas, Inicio, naoVistos, pedeVoce } from './telas/Caixa'
import { Conversa } from './telas/Conversa'
import { Equipe } from './telas/Equipe'
import { NovoAgente } from './telas/NovoAgente'
import { Trabalho } from './telas/Trabalho'
import { Broto, reage } from './ui/Broto'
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

/** Acompanha uma media query (largura da janela). */
function useMidia(q: string) {
  const [v, setV] = useState(() => typeof matchMedia === 'function' && matchMedia(q).matches)
  useEffect(() => {
    if (typeof matchMedia !== 'function') return
    const m = matchMedia(q)
    const f = () => setV(m.matches)
    m.addEventListener('change', f)
    return () => m.removeEventListener('change', f)
  }, [q])
  return v
}

/**
 * A casca: moldura escura com a barra de abas em cima e o trilho de páginas à esquerda; dentro,
 * um cartão com a lista de conversas, o conteúdo e o painel do agente. Abaixo de 64rem vira uma
 * coluna com barra inferior.
 */
/** O app de computador (Mac), quando a página roda dentro dele. */
const appDoComputador = () => (window as unknown as { brotoApp?: { marca(n: number): void } }).brotoApp

export function Casca({ caminho }: { caminho: string }) {
  const painel = useEstado((e) => e.painel)
  const conta = useEstado((e) => e.conta)
  const execucoes = useEstado((e) => e.execucoes)
  const caixa = useEstado((e) => e.caixa)
  const aprovacoesPendentes = useEstado((e) => e.painel?.aprovacoes.length ?? 0)
  // um número só em todo o app: o que pede você (aprovações e revisões); o resto é só um ponto
  const pede = pedeVoce(caixa, aprovacoesPendentes)
  const caixaNova = naoVistos(caixa) > pede
  const bibliotecaNova = entregasNovas(caixa)
  const ws0 = painel?.workspace.id ?? ''
  const [compacta, setCompacta] = usePreferencia('lista-compacta', false)
  // o painel do agente fica aberto no computador e fechado no celular, cada um com sua escolha
  const [largo] = useState(() => typeof matchMedia !== 'function' || matchMedia('(min-width: 64rem)').matches)
  const [painelAberto, setPainelAberto] = usePreferencia(
    largo ? 'painel-agente' : 'painel-agente-celular',
    largo,
  )
  const [abas, setAbas] = usePreferencia<string[]>(`abas:${ws0}`, [])
  // no app de Mac: o número do Dock é o mesmo "pede você" da tela, e o menu leva aos ajustes
  useEffect(() => {
    appDoComputador()?.marca(pede)
  }, [pede])
  useEffect(() => {
    if (!ws0) return
    const ir = (e: Event) => vai(`/w/${ws0}/${(e as CustomEvent<string>).detail}`)
    window.addEventListener('broto:ir', ir)
    return () => window.removeEventListener('broto:ir', ir)
  }, [ws0])
  const [atalhos, setAtalhos] = useState(false)
  const [busca, setBusca] = useState(false)
  const [listaCelular, setListaCelular] = useState(false)
  const [menuConta, setMenuConta] = useState(false)
  const [maisAberto, setMaisAberto] = useState(false)
  // em telas médias, com o painel do agente aberto, a lista encolhe para os Brotos e a conversa respira
  const media = useMidia('(min-width: 64rem) and (max-width: 1340px)')

  const base = `/w/${ws0}`
  const rota = caminho.slice(base.length) || '/'
  const conversaAberta = (casa('/c/:id', rota) ?? casa('/c/:id/t/:thread', rota))?.id ?? null

  // cada conversa aberta vira uma aba (no máximo oito, a mais nova à direita)
  // biome-ignore lint/correctness/useExhaustiveDependencies: só quando muda a conversa
  useEffect(() => {
    if (conversaAberta && !abas.includes(conversaAberta)) setAbas((a) => [...a, conversaAberta].slice(-8))
  }, [conversaAberta])

  // os Brotos comemoram quando terminam um trabalho ou quando você deixa seguir
  useEffect(
    () =>
      ouveAvisos((a) => {
        if (a.tipo === 'execucao' && a.execucao.estado === 'pronta') reage(a.execucao.agenteId, 'heureux')
        if (a.tipo === 'aprovacao' && a.aprovacao.estado === 'aprovada')
          reage(a.aprovacao.agenteId, 'heureux')
      }),
    [],
  )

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
        if (ws0) vai(`/w/${ws0}/equipe`)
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
      return <Equipe vista="lista" novoAgente={() => novoAgente()} />
    p = casa('/equipe', rota) ?? casa('/equipe/:vista', rota)
    if (p) return <Equipe vista={p.vista ?? 'lista'} novoAgente={() => novoAgente()} />
    if (rota === '/trabalho/entregas') return <Biblioteca aba="arquivos" />
    p = casa('/biblioteca', rota) ?? casa('/biblioteca/:aba', rota) ?? casa('/biblioteca/:aba/:id', rota)
    if (p) return <Biblioteca aba={p.aba ?? 'arquivos'} id={p.id} />
    // a antiga Loja: cada catálogo mora agora onde se usa
    p = casa('/loja', rota) ?? casa('/loja/:aba', rota)
    if (p) {
      const destino =
        p.aba === 'habilidades' ? '/biblioteca/habilidades' : p.aba === 'apps' ? '/ajustes/apps' : '/novo'
      setTimeout(() => vai(base + destino, true))
      return null
    }
    p = casa('/trabalho', rota) ?? casa('/trabalho/:aba', rota)
    if (p) return <Trabalho aba={p.aba === 'rotinas' ? 'rotinas' : 'tarefas'} />
    if (rota === '/uso') return <Ajustes secao="uso" />
    p = casa('/ajustes', rota) ?? casa('/ajustes/:secao', rota)
    if (p) return <Ajustes secao={p.secao ?? 'geral'} raiz={!p.secao} />
    return <Inicio />
  })()

  const pagina = rota.startsWith('/c/')
    ? 'conversa'
    : rota.startsWith('/novo')
      ? 'novo'
      : rota.startsWith('/equipe') || rota === '/agentes' || rota === '/trabalho/agentes'
        ? 'equipe'
        : rota.startsWith('/a/')
          ? 'agentes'
          : rota.startsWith('/biblioteca') || rota === '/trabalho/entregas'
            ? 'biblioteca'
            : rota.startsWith('/trabalho')
              ? 'trabalho'
              : rota.startsWith('/ajustes') || rota === '/uso'
                ? 'ajustes'
                : 'inicio'
  // a lista de conversas fica sempre ao lado, como num app de mensagens; só as Configurações têm
  // navegação própria no lugar dela
  const comLista = pagina !== 'ajustes' && pagina !== 'equipe'

  // o Broto da moldura resume o time: esperando seu ok, trabalhando, ou dormindo de madrugada
  const pendentes = pede
  const rodando = Object.values(execucoes).some((x) => x.estado === 'rodando' || x.estado === 'na_fila')
  const hora = new Date().getHours()
  const estadoTime = pendentes
    ? 'esperando'
    : rodando
      ? 'trabalhando'
      : hora >= 23 || hora < 6
        ? 'dormindo'
        : 'parado'

  // no trilho, um anel em quem está trabalhando ou esperando você agora
  const pedeOk = new Set(painel.aprovacoes.map((x) => x.agenteId))
  const ocupados = painel.agentes
    .filter(
      (a) =>
        pedeOk.has(a.id) || a.estado === 'trabalhando' || a.estado === 'pensando' || a.estado === 'esperando',
    )
    .slice(0, 5)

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

  return (
    <div
      className={`app pagina-${pagina} ${comLista ? 'com-lista' : ''} ${listaCelular ? 'lista-celular' : ''}`}
    >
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
          className="topo-botao so-largo"
          aria-label="Voltar"
          title="Voltar"
          onClick={() => history.back()}
        >
          <Icone nome="esquerda" tamanho={16} />
        </button>
        <button
          type="button"
          className="topo-botao so-largo"
          aria-label="Avançar"
          title="Avançar"
          onClick={() => history.forward()}
        >
          <Icone nome="direita" tamanho={16} />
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
                      <Broto
                        cor={a.cor}
                        agenteId={a.id}
                        estado={a.estado}
                        expressao={a.expressao}
                        tamanho={18}
                      />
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
        {pagina !== 'conversa' && (
          <button type="button" className="busca-topo so-largo" onClick={() => setBusca(true)}>
            <Icone nome="busca" tamanho={14} />
            Buscar ou pedir
            <kbd>⌘K</kbd>
          </button>
        )}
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
        <ItemTrilho
          icone="conversa"
          rotulo="Conversas"
          ativo={pagina === 'conversa' || listaCelular}
          onClick={() => {
            // no celular, Conversas abre a lista; no computador, volta para a última conversa
            if (!largoAgora()) {
              setMaisAberto(false)
              setListaCelular((v) => !v)
            } else abreConversas()
          }}
        />
        <ItemTrilho
          icone="inicio"
          rotulo="Início"
          titulo="Início e caixa de entrada"
          ativo={pagina === 'inicio' && !listaCelular}
          contador={pede}
          vivo={caixaNova}
          onClick={() => ir('')}
        />
        <ItemTrilho
          icone="tarefas"
          rotulo="Trabalho"
          titulo="Tarefas e rotinas"
          ativo={pagina === 'trabalho' && !listaCelular}
          vivo={rodando}
          onClick={() => ir('/trabalho')}
        />
        <ItemTrilho
          icone="pessoas"
          rotulo="Equipe"
          titulo="Equipe: agentes, pessoas, setores e governança"
          ativo={(pagina === 'agentes' || pagina === 'equipe') && !listaCelular}
          onClick={() => ir('/equipe')}
        />
        <ItemTrilho
          icone="biblioteca"
          rotulo="Biblioteca"
          titulo="Arquivos, habilidades e cérebro"
          ativo={pagina === 'biblioteca'}
          vivo={bibliotecaNova}
          onClick={() => ir('/biblioteca')}
          so="largo"
        />
        {ocupados.length > 0 && (
          <div className="trilho-agentes so-largo">
            {ocupados.map((a) => (
              <button
                key={a.id}
                type="button"
                className={`trilho-agente trilho-item-sem-fundo ${pedeOk.has(a.id) ? 'esperando' : ''}`}
                aria-label={`${a.nome}: ${pedeOk.has(a.id) ? 'esperando você' : a.atividade || 'trabalhando'}`}
                data-dica={`${a.nome} · ${pedeOk.has(a.id) ? 'esperando você' : a.atividade || 'trabalhando'}`}
                onClick={async () => {
                  const c =
                    painel.conversas.find((x) => x.tipo === 'direta' && x.agenteId === a.id) ??
                    (await api.conversaCom(ws, a.id))
                  ir(`/c/${c.id}`)
                }}
              >
                <Broto cor={a.cor} agenteId={a.id} estado={a.estado} expressao={a.expressao} tamanho={26} />
              </button>
            ))}
          </div>
        )}
        <span className="trilho-espaco" />
        <ItemTrilho
          icone="ajustes"
          rotulo="Ajustes"
          titulo="Configurações"
          ativo={pagina === 'ajustes'}
          onClick={() => ir('/ajustes')}
          so="largo"
        />
        <div className="trilho-conta so-largo">
          <button
            type="button"
            className="trilho-time"
            aria-label={`${painel.workspace.nome} e sua conta`}
            aria-expanded={menuConta}
            data-dica={painel.workspace.nome}
            onClick={() => setMenuConta((v) => !v)}
          >
            <Broto cor="ouro" estado={estadoTime} tamanho={30} interativo />
          </button>
          {menuConta && (
            <MenuConta
              fecha={() => setMenuConta(false)}
              ir={ir}
              estado={estadoTime}
              resumo={
                pede
                  ? `${pede} ${pede === 1 ? 'coisa espera' : 'coisas esperam'} você`
                  : rodando
                    ? 'O time está trabalhando'
                    : 'Tudo em dia'
              }
              atalhos={() => setAtalhos(true)}
            />
          )}
        </div>
        <button
          type="button"
          className={`trilho-item so-celular ${maisAberto ? 'ativo' : ''}`}
          aria-label="Mais páginas"
          aria-expanded={maisAberto}
          onClick={() => setMaisAberto((v) => !v)}
        >
          <Icone nome="pontos" tamanho={19} />
          <span className="trilho-rotulo">Mais</span>
          {bibliotecaNova && <span className="trilho-vivo" />}
        </button>
      </nav>
      {maisAberto && (
        // biome-ignore lint/a11y/noStaticElementInteractions: tocar fora fecha; Esc também
        <div
          className="fundo-transparente"
          onClick={() => setMaisAberto(false)}
          onKeyDown={(e) => e.key === 'Escape' && setMaisAberto(false)}
        >
          <nav className="menu-mais" aria-label="Mais páginas">
            {(
              [
                ['biblioteca', 'Biblioteca', '/biblioteca'],
                ['ajustes', 'Ajustes', '/ajustes'],
                ['pessoas', 'Sua conta', '/ajustes/conta'],
              ] as const
            ).map(([icone, rotulo, rota]) => (
              <button
                key={rota}
                type="button"
                onClick={() => {
                  setMaisAberto(false)
                  ir(rota)
                }}
              >
                {rota === '/ajustes/conta' ? (
                  <span className="avatar-pessoa pequeno">{iniciais(conta.pessoa?.nome ?? '')}</span>
                ) : (
                  <Icone nome={icone} tamanho={20} />
                )}
                {rotulo}
              </button>
            ))}
          </nav>
        </div>
      )}

      <div className="app-cartao">
        {comLista && (
          <ListaLateral
            compacta={compacta || (media && pagina === 'conversa' && painelAberto)}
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

const largoAgora = () => typeof matchMedia !== 'function' || matchMedia('(min-width: 64rem)').matches

/** O menu do Broto do time: workspaces, sua conta, ajuda e sair. */
function MenuConta({
  fecha,
  ir,
  estado,
  resumo,
  atalhos,
}: {
  fecha: () => void
  ir: (c: string) => void
  estado: 'esperando' | 'trabalhando' | 'dormindo' | 'parado'
  resumo: string
  atalhos: () => void
}) {
  const painel = useEstado((e) => e.painel)
  const conta = useEstado((e) => e.conta)
  if (!painel || !conta?.pessoa) return null
  const outros = (conta.workspaces ?? []).filter((w) => w.id !== painel.workspace.id)
  const item = (icone: string, rotulo: string, f: () => void, classe = '') => (
    <button
      type="button"
      className={classe}
      onClick={() => {
        fecha()
        f()
      }}
    >
      <Icone nome={icone} tamanho={15} /> {rotulo}
    </button>
  )
  return (
    <>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: clicar fora fecha; Esc também */}
      <div className="fundo-transparente" onClick={fecha} onKeyDown={(e) => e.key === 'Escape' && fecha()} />
      <div className="menu menu-conta">
        <p className="menu-cabeca">
          <strong>{painel.workspace.nome}</strong>
          <span>
            {conta.pessoa.nome} · {conta.pessoa.email}
          </span>
        </p>
        <p className="menu-estado">
          <Broto cor="ouro" estado={estado} tamanho={22} />
          {resumo}
        </p>
        {outros.map((w) => item('grade', w.nome, () => vai(`/w/${w.id}`)))}
        {item('mais', 'Novo workspace', () => ir('/ajustes/workspace?novo=1'))}
        <hr />
        {item('pessoas', 'Sua conta', () => ir('/ajustes/conta'))}
        {item('ajuda', 'Atalhos e ajuda', atalhos)}
        {item(
          'sair',
          'Sair',
          async () => {
            await api.sair()
            fechaWorkspace()
            muda(() => ({ conta: { pessoa: null } }))
            vai('/', true)
          },
          'perigo',
        )}
      </div>
    </>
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
  titulo,
}: {
  icone: string
  rotulo: string
  titulo?: string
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
      aria-label={titulo ?? rotulo}
      aria-current={ativo ? 'page' : undefined}
      data-dica={titulo ?? rotulo}
      onClick={onClick}
    >
      <Icone nome={icone} tamanho={19} />
      <span className="trilho-rotulo">{rotulo}</span>
      {contador ? <span className="contador">{contador > 99 ? '99+' : contador}</span> : null}
      {vivo && !contador ? <span className="trilho-vivo" /> : null}
    </button>
  )
}

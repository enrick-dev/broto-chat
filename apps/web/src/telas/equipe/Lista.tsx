import { type Agente, PROVEDORES } from '@broto/tipos'
import { corAgente } from '@broto/tokens'
import { useEffect, useMemo, useState } from 'react'
import { api, type MapaEquipe, type Membro, type UsoEquipe } from '../../api'
import { vai } from '../../rota'
import { ouveAvisos, useEstado } from '../../store'
import { avisa, avisaErro } from '../../ui/Avisos'
import { Broto } from '../../ui/Broto'
import { Escolha } from '../../ui/Escolha'
import { AvatarPessoa, dinheiro, MarcaSetor, NOME_CARGO } from '../../ui/Gente'
import { Icone } from '../../ui/Icone'
import { type ItemMenu, Menu } from '../../ui/Menu'
import { Modal } from '../../ui/Modal'
import { nomeDoModelo } from '../../ui/Modelo'
import { CartaoComPonteiro } from '../CartaoComPonteiro'
import { conversaCom, estaTrabalhando, gerencio, juntaNomes, mudaEmLote, nomePessoa } from './comum'

type Filtro = 'meus' | 'trabalhando' | 'esperando' | 'semDono'
type Agrupa = 'setor' | 'responsavel' | 'nada'

/** Os canais de cada agente, do mapa (o painel não traz quem está em cada canal). */
export function useCanaisDosAgentes() {
  const ws = useEstado((e) => e.ws) as string
  const [mapa, setMapa] = useState<MapaEquipe | null>(null)
  useEffect(() => {
    const carrega = () =>
      api
        .mapa(ws)
        .then(setMapa)
        .catch(() => {})
    carrega()
    return ouveAvisos((a) => {
      if (a.tipo === 'conversa') carrega()
    })
  }, [ws])
  return mapa
}

export function Lista({ novoAgente }: { novoAgente: () => void }) {
  const painel = useEstado((e) => e.painel)
  const [aba, setAba] = useState<'agentes' | 'pessoas'>('agentes')
  if (!painel) return null
  return (
    <section className="equipe-lista">
      <nav className="abas-lista" aria-label="Agentes ou pessoas">
        <button type="button" className={aba === 'agentes' ? 'sel' : ''} onClick={() => setAba('agentes')}>
          Agentes <span className="discreto">{painel.agentes.length}</span>
        </button>
        <button type="button" className={aba === 'pessoas' ? 'sel' : ''} onClick={() => setAba('pessoas')}>
          Pessoas <span className="discreto">{painel.membros.length}</span>
        </button>
      </nav>
      {aba === 'agentes' ? <ListaAgentes novoAgente={novoAgente} /> : <ListaPessoas />}
    </section>
  )
}

function ListaAgentes({ novoAgente }: { novoAgente: () => void }) {
  const painel = useEstado((e) => e.painel)
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const execucoes = useEstado((e) => e.execucoes)
  const mapa = useCanaisDosAgentes()
  const [busca, setBusca] = useState('')
  const [filtros, setFiltros] = useState<Set<Filtro>>(new Set())
  const [agrupa, setAgrupa] = useState<Agrupa>(() => (painel?.setores.length ? 'setor' : 'nada'))
  const [ordem, setOrdem] = useState<'nome' | 'agora'>('nome')
  const [sel, setSel] = useState<Set<string>>(new Set())
  const pendentes = useMemo(() => new Set(painel?.aprovacoes.map((a) => a.agenteId)), [painel?.aprovacoes])
  if (!painel) return null

  const canaisDe = (id: string) => mapa?.canais.filter((c) => c.agentes.includes(id)) ?? []
  const testes: Record<Filtro, (a: Agente) => boolean> = {
    meus: (a) => a.responsavelId === eu,
    trabalhando: estaTrabalhando,
    esperando: (a) => pendentes.has(a.id),
    semDono: (a) => !a.responsavelId,
  }
  const termo = busca.trim().toLowerCase()
  const peso = (a: Agente) => (pendentes.has(a.id) ? 0 : estaTrabalhando(a) ? 1 : a.pausado ? 3 : 2)
  const lista = painel.agentes
    .filter((a) => [...filtros].every((f) => testes[f](a)))
    .filter(
      (a) =>
        !termo ||
        a.nome.toLowerCase().includes(termo) ||
        a.funcao.toLowerCase().includes(termo) ||
        (nomePessoa(painel, a.responsavelId) ?? '').toLowerCase().includes(termo),
    )
    .sort((a, b) => (ordem === 'agora' ? peso(a) - peso(b) : 0) || a.nome.localeCompare(b.nome))

  const grupos: { chave: string; titulo: string; marca?: React.ReactNode; agentes: Agente[] }[] =
    agrupa === 'setor'
      ? [
          ...painel.setores.map((s) => ({
            chave: s.id,
            titulo: s.nome,
            marca: <MarcaSetor setor={s} />,
            agentes: lista.filter((a) => a.setorId === s.id),
          })),
          {
            chave: 'sem',
            titulo: 'Sem setor',
            agentes: lista.filter((a) => !painel.setores.some((s) => s.id === a.setorId)),
          },
        ]
      : agrupa === 'responsavel'
        ? [
            ...painel.membros.map((m) => ({
              chave: m.id,
              titulo: m.id === eu ? `${m.nome} (você)` : m.nome,
              marca: <AvatarPessoa nome={m.nome} tamanho={16} />,
              agentes: lista.filter((a) => a.responsavelId === m.id),
            })),
            {
              chave: 'sem',
              titulo: 'Com os administradores',
              agentes: lista.filter((a) => !a.responsavelId),
            },
          ]
        : [{ chave: 'todos', titulo: '', agentes: lista }]

  const escolhidos = painel.agentes.filter((a) => sel.has(a.id))
  const alterna = (id: string) =>
    setSel((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  const todosVisiveis = lista.length > 0 && lista.every((a) => sel.has(a.id))

  const contaFiltro = (f: Filtro) => painel.agentes.filter(testes[f]).length
  const PILULAS: [Filtro, string][] = [
    ['meus', 'Meus'],
    ['trabalhando', 'Trabalhando agora'],
    ['esperando', 'Esperando você'],
    ['semDono', 'Com os administradores'],
  ]

  return (
    <>
      <div className="equipe-filtros">
        <label className="busca-campo">
          <Icone nome="busca" tamanho={14} />
          <input
            type="search"
            placeholder="Buscar no time"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            aria-label="Buscar agentes"
          />
        </label>
        <span className="espaco" />
        <div className="filtros-pilulas">
          {PILULAS.map(([f, t]) => (
            <button
              key={f}
              type="button"
              aria-pressed={filtros.has(f)}
              className={`pilula ${filtros.has(f) ? 'sel' : ''}`}
              onClick={() =>
                setFiltros((s) => {
                  const n = new Set(s)
                  if (n.has(f)) n.delete(f)
                  else n.add(f)
                  return n
                })
              }
            >
              {t} <span className="pilula-n">{contaFiltro(f)}</span>
            </button>
          ))}
        </div>
        <Escolha<Agrupa>
          rotulo="Agrupar por"
          tamanho="p"
          valor={agrupa}
          muda={setAgrupa}
          opcoes={[
            { valor: 'setor', rotulo: 'Agrupar por: setor' },
            { valor: 'responsavel', rotulo: 'Agrupar por: responsável' },
            { valor: 'nada', rotulo: 'Sem agrupar' },
          ]}
        />
      </div>

      <div className="tabela-equipe tabela-agentes">
        <div className="te-cabeca">
          <span className="te-marca">
            <input
              type="checkbox"
              className="caixinha"
              aria-label="Selecionar todos os agentes"
              checked={todosVisiveis}
              ref={(el) => {
                if (el) el.indeterminate = !todosVisiveis && lista.some((a) => sel.has(a.id))
              }}
              onChange={() => setSel(todosVisiveis ? new Set() : new Set(lista.map((a) => a.id)))}
            />
          </span>
          <button
            type="button"
            className="te-ordena"
            onClick={() => setOrdem('nome')}
            aria-pressed={ordem === 'nome'}
          >
            Agente {ordem === 'nome' && <Icone nome="baixo" tamanho={11} />}
          </button>
          <span>Função</span>
          <span>Responsável</span>
          <span className="te-so-largo">Onde está</span>
          <button
            type="button"
            className="te-ordena"
            onClick={() => setOrdem('agora')}
            aria-pressed={ordem === 'agora'}
          >
            Agora {ordem === 'agora' && <Icone nome="baixo" tamanho={11} />}
          </button>
          <span className="te-acoes" />
        </div>
        {lista.length === 0 && (
          <p className="te-vazio">
            {painel.agentes.length ? (
              'Nenhum agente encontrado com esses filtros.'
            ) : (
              <>
                Ninguém no time ainda.{' '}
                <button type="button" className="link-botao" onClick={novoAgente}>
                  Criar o primeiro agente
                </button>
              </>
            )}
          </p>
        )}
        {grupos.map(
          (g) =>
            (g.agentes.length > 0 ||
              (agrupa === 'setor' && g.chave !== 'sem' && !termo && !filtros.size)) && (
              <div key={g.chave} className="te-bloco">
                {g.titulo && (
                  <div className="te-grupo">
                    <span>
                      {agrupa === 'setor' && <span className="te-grupo-tipo">Setor</span>}
                      {g.marca}
                      <strong>{g.titulo}</strong>
                      <span className="discreto">{g.agentes.length}</span>
                    </span>
                  </div>
                )}
                {g.agentes.length === 0 && (
                  <p className="te-vazio-grupo discreto pequeno">Nenhum agente neste setor ainda.</p>
                )}
                {g.agentes.map((a) => (
                  <LinhaAgente
                    key={a.id}
                    agente={a}
                    marcado={sel.has(a.id)}
                    alterna={() => alterna(a.id)}
                    canais={canaisDe(a.id)}
                    esperando={pendentes.has(a.id)}
                    titulo={
                      Object.values(execucoes).find((e) => e.agenteId === a.id && e.estado === 'rodando')
                        ?.titulo
                    }
                  />
                ))}
              </div>
            ),
        )}
      </div>

      {escolhidos.length > 0 && <BarraLote agentes={escolhidos} limpa={() => setSel(new Set())} />}
    </>
  )
}

function LinhaAgente({
  agente: a,
  marcado,
  alterna,
  canais,
  esperando,
  titulo,
}: {
  agente: Agente
  marcado: boolean
  alterna: () => void
  canais: { id: string; nome: string }[]
  esperando: boolean
  titulo: string | undefined
}) {
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  if (!painel) return null
  const resp = painel.membros.find((m) => m.id === a.responsavelId)
  const posso = gerencio(painel, eu, a)
  const agora = a.pausado
    ? { classe: 'neutro', texto: 'Pausado' }
    : esperando
      ? { classe: 'atencao', texto: 'Esperando você' }
      : estaTrabalhando(a)
        ? { classe: 'ao-vivo', texto: titulo ? `Trabalhando: ${titulo}` : 'Trabalhando agora' }
        : a.estado === 'falhou'
          ? { classe: 'erro', texto: 'Algo falhou' }
          : a.estado === 'dormindo'
            ? { classe: 'neutro', texto: 'Dormindo' }
            : { classe: 'pronto', texto: 'Disponível' }
  const acoes: ItemMenu[] = [
    { rotulo: 'Conversar', icone: 'conversa', faz: () => conversaCom(a) },
    { rotulo: 'Ver perfil', icone: 'usuario', faz: () => vai(`/w/${ws}/a/${a.id}`) },
    {
      rotulo: a.pausado ? 'Voltar a ligar' : 'Pausar',
      icone: a.pausado ? 'play' : 'pausa',
      desativado: !posso,
      faz: () =>
        mudaEmLote(
          [a],
          { pausado: !a.pausado },
          (n) => `${n} ${a.pausado ? 'voltou a trabalhar' : 'foi pausado'}.`,
        ),
    },
    { rotulo: marcado ? 'Tirar da seleção' : 'Selecionar', icone: 'feito', separa: true, faz: alterna },
  ]
  return (
    <CartaoComPonteiro
      agente={a}
      rapido={false}
      className={`te-linha ${marcado ? 'marcada' : ''} ${a.pausado ? 'pausada' : ''}`}
    >
      <span className="te-marca">
        <input
          type="checkbox"
          className="caixinha"
          checked={marcado}
          onChange={alterna}
          aria-label={`Selecionar ${a.nome}`}
        />
      </span>
      <span className="te-agente">
        <button type="button" className="te-abre" onClick={() => vai(`/w/${ws}/a/${a.id}`)}>
          <Broto
            cor={a.cor}
            agenteId={a.id}
            estado={a.pausado ? 'dormindo' : a.estado}
            expressao={a.expressao}
            tamanho={30}
          />
          <span className="te-nomes">
            <strong>
              {a.nome}
              {painel.workspace.ajustes.principalId === a.id && (
                <span className="estrela-principal" data-dica="Agente principal">
                  <Icone nome="estrela" tamanho={11} />
                </span>
              )}
            </strong>
            <span className="discreto pequeno">@{a.nome.toLowerCase()}</span>
          </span>
        </button>
      </span>
      <span className="te-funcao">{a.funcao || <span className="discreto">—</span>}</span>
      <span className="te-resp">
        {resp ? (
          <>
            <AvatarPessoa nome={resp.nome} tamanho={20} />
            <span>{resp.id === eu ? 'Você' : resp.nome}</span>
          </>
        ) : (
          <span className="discreto">Administradores</span>
        )}
      </span>
      <span className="te-canais te-so-largo">
        {canais.length === 0 ? (
          <span className="discreto">Em nenhum canal</span>
        ) : (
          <>
            {canais.slice(0, 1).map((c) => (
              <button
                key={c.id}
                type="button"
                className="chip-canal"
                onClick={() => vai(`/w/${ws}/c/${c.id}`)}
              >
                # {c.nome}
              </button>
            ))}
            {canais.length > 1 && (
              <span
                className="chip-mais"
                data-dica={canais
                  .slice(1)
                  .map((c) => `#${c.nome}`)
                  .join(', ')}
              >
                +{canais.length - 1}
              </span>
            )}
          </>
        )}
      </span>
      <span className={`te-agora papel-texto-${agora.classe}`}>
        <span className={`ponto-estado ponto-${agora.classe}`} />
        <span className="te-agora-texto">{agora.texto}</span>
      </span>
      <span className="te-acoes">
        <Menu itens={acoes} rotulo={`Opções de ${a.nome}`} />
      </span>
    </CartaoComPonteiro>
  )
}

/** A barra que aparece com agentes marcados: muda setor, responsável, IA ou pausa de uma vez. */
function BarraLote({ agentes, limpa }: { agentes: Agente[]; limpa: () => void }) {
  const painel = useEstado((e) => e.painel)
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const [novoSetor, setNovoSetor] = useState(false)
  if (!painel) return null
  const n = agentes.length
  const todosPausados = agentes.every((a) => a.pausado)
  const setores: ItemMenu[] = [
    ...painel.setores.map((s) => ({
      rotulo: s.nome,
      icone: 'pilha',
      faz: () =>
        mudaEmLote(agentes, { setorId: s.id }, (x) => `${x} ${n === 1 ? 'foi' : 'foram'} para ${s.nome}.`),
    })),
    {
      rotulo: 'Sem setor',
      icone: 'x',
      separa: painel.setores.length > 0,
      faz: () =>
        mudaEmLote(agentes, { setorId: null }, (x) => `${x} ${n === 1 ? 'ficou' : 'ficaram'} sem setor.`),
    },
    ...(painel.permissoes.includes('equipe.organizar')
      ? [{ rotulo: 'Novo setor com eles…', icone: 'mais', faz: () => setNovoSetor(true) }]
      : []),
  ]
  const pessoas: ItemMenu[] = [
    ...painel.membros.map((m) => ({
      rotulo: m.id === eu ? `${m.nome} (você)` : m.nome,
      icone: 'usuario',
      faz: () =>
        mudaEmLote(
          agentes,
          { responsavelId: m.id },
          (x) => `${m.id === eu ? 'Você' : m.nome} agora cuida de ${x}.`,
        ),
    })),
    {
      rotulo: 'Os administradores',
      icone: 'escudo',
      separa: true,
      faz: () =>
        mudaEmLote(agentes, { responsavelId: null }, (x) => `Os administradores agora cuidam de ${x}.`),
    },
  ]
  const cerebros: ItemMenu[] = PROVEDORES.filter((p) => p.id !== 'demo').flatMap((p) =>
    p.modelos.map((m) => ({
      rotulo: `${nomeDoModelo(p.id, m)} · ${p.nome}`,
      icone: p.local ? 'computador' : 'ia',
      faz: () =>
        mudaEmLote(
          agentes,
          { provedor: p.id, modelo: m },
          (x) => `${x} ${n === 1 ? 'pensa' : 'pensam'} com ${nomeDoModelo(p.id, m)}.`,
        ),
    })),
  )
  return (
    <div className="barra-lote" role="toolbar" aria-label="Agentes selecionados">
      <strong>
        {n} {n === 1 ? 'agente' : 'agentes'}
      </strong>
      <Menu
        rotulo="Mudar IA"
        itens={cerebros}
        gatilho={
          <>
            <Icone nome="ia" tamanho={14} /> Mudar IA
          </>
        }
      />
      <Menu
        rotulo="Mudar setor"
        itens={setores}
        gatilho={
          <>
            <Icone nome="pilha" tamanho={14} /> Mudar setor
          </>
        }
      />
      <Menu
        rotulo="Mudar responsável"
        itens={pessoas}
        gatilho={
          <>
            <Icone nome="usuario" tamanho={14} /> Mudar responsável
          </>
        }
      />
      <button
        type="button"
        className="botao botao-fantasma botao-p"
        onClick={() =>
          mudaEmLote(agentes, { pausado: !todosPausados }, (x) =>
            todosPausados
              ? `${x} ${n === 1 ? 'voltou' : 'voltaram'} a trabalhar.`
              : `${x} ${n === 1 ? 'foi pausado' : 'foram pausados'}.`,
          )
        }
      >
        <Icone nome={todosPausados ? 'play' : 'pausa'} tamanho={14} />{' '}
        {todosPausados ? 'Voltar a ligar' : 'Pausar'}
      </button>
      <button type="button" className="botao botao-fantasma botao-p" onClick={limpa}>
        <Icone nome="x" tamanho={14} /> Limpar seleção
      </button>
      {novoSetor && <NovoSetor agentes={agentes} fecha={() => setNovoSetor(false)} />}
    </div>
  )
}

/** Novo setor: nome, cor, quem cuida e, opcionalmente, os agentes que já entram nele. */
export function NovoSetor({ agentes: iniciais = [], fecha }: { agentes?: Agente[]; fecha: () => void }) {
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const [nome, setNome] = useState('')
  const [cor, setCor] = useState('violet')
  const [resp, setResp] = useState(eu)
  const [sel, setSel] = useState<Set<string>>(new Set(iniciais.map((a) => a.id)))
  const [erro, setErro] = useState('')
  if (!painel) return null
  const cria = async () => {
    if (!nome.trim()) {
      setErro('Dê um nome ao setor.')
      return
    }
    try {
      const s = await api.criaSetor(ws, {
        nome: nome.trim(),
        cor,
        responsavelId: resp || null,
        agentes: [...sel],
      })
      avisa(
        sel.size
          ? `Setor ${s.nome} criado com ${juntaNomes(painel.agentes.filter((a) => sel.has(a.id)).map((a) => a.nome))}.`
          : `Setor ${s.nome} criado.`,
        { desfazer: () => api.apagaSetor(ws, s.id).then(() => {}) },
      )
      fecha()
    } catch (e) {
      setErro((e as Error).message)
    }
  }
  return (
    <Modal
      titulo="Novo setor"
      texto="Uma área do time (Vendas, Suporte…) com quem cuida dela e os agentes que trabalham ali."
      fecha={fecha}
      rodape={
        <>
          {erro && <span className="erro-texto pequeno">{erro}</span>}
          <span className="espaco" />
          <button type="button" className="botao botao-fantasma" onClick={fecha}>
            Cancelar
          </button>
          <button type="button" className="botao botao-principal" onClick={cria}>
            Criar setor
          </button>
        </>
      }
    >
      <form
        className="form-setor"
        onSubmit={(e) => {
          e.preventDefault()
          cria()
        }}
      >
        <label className="campo">
          <span className="campo-rotulo">Nome</span>
          <input
            value={nome}
            maxLength={40}
            placeholder="Ex.: Vendas"
            onChange={(e) => setNome(e.target.value)}
            required
          />
        </label>
        <div className="campo">
          <span className="campo-rotulo">Cor</span>
          <EscolheCor cor={cor} muda={setCor} />
        </div>
        <div className="campo">
          <span className="campo-rotulo">Quem cuida</span>
          <Escolha
            rotulo="Responsável pelo setor"
            valor={resp}
            muda={setResp}
            cheia
            opcoes={[
              { valor: '', rotulo: 'Ninguém por enquanto' },
              ...painel.membros.map((m) => ({
                valor: m.id,
                rotulo: m.id === eu ? `${m.nome} (você)` : m.nome,
                sub: NOME_CARGO[m.cargo],
                marca: <AvatarPessoa nome={m.nome} tamanho={18} />,
              })),
            ]}
          />
        </div>
        {painel.agentes.length > 0 && (
          <fieldset className="campo">
            <legend className="campo-rotulo">Agentes</legend>
            <div className="escolhe-agentes">
              {painel.agentes.map((a) => {
                const atual = painel.setores.find((s) => s.id === a.setorId)
                return (
                  <label key={a.id} className={`escolhe-agente ${sel.has(a.id) ? 'sel' : ''}`}>
                    <input
                      type="checkbox"
                      className="caixinha"
                      checked={sel.has(a.id)}
                      onChange={() =>
                        setSel((s) => {
                          const n = new Set(s)
                          if (n.has(a.id)) n.delete(a.id)
                          else n.add(a.id)
                          return n
                        })
                      }
                    />
                    <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={22} />
                    <span className="escolhe-agente-nomes">
                      <strong>{a.nome}</strong>
                      <span className="discreto pequeno">
                        {atual ? `hoje em ${atual.nome}` : a.funcao || 'sem setor'}
                      </span>
                    </span>
                  </label>
                )
              })}
            </div>
          </fieldset>
        )}
      </form>
    </Modal>
  )
}

const CORES = ['violet', 'bleu', 'turquoise', 'vert', 'ouro', 'ambre', 'orange', 'rose']
export function EscolheCor({ cor, muda }: { cor: string; muda: (c: string) => void }) {
  return (
    <div className="escolhe-cor" role="radiogroup" aria-label="Cor">
      {CORES.map((c) => (
        // biome-ignore lint/a11y/useSemanticElements: bolinhas de cor com teclado de rádio
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={cor === c}
          aria-label={c}
          className={`bolinha-cor ${cor === c ? 'sel' : ''}`}
          onClick={() => muda(c)}
        >
          <MarcaSetor setor={{ cor: c }} tamanho={18} />
        </button>
      ))}
    </div>
  )
}

// ---- pessoas

function ListaPessoas() {
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const [uso, setUso] = useState<UsoEquipe | null>(null)
  const [editando, setEditando] = useState<Membro | null>(null)
  useEffect(() => {
    api
      .usoEquipe(ws)
      .then(setUso)
      .catch(() => {})
  }, [ws])
  if (!painel) return null
  const gerencia = painel.permissoes.includes('pessoas.gerenciar')
  return (
    <>
      <div className="tabela-equipe tabela-pessoas">
        <div className="te-cabeca">
          <span>Pessoa</span>
          <span>Cargos</span>
          <span className="te-so-largo">Lidera</span>
          <span>Cuida de</span>
          <span>Uso do mês</span>
          <span className="te-acoes" />
        </div>
        {painel.membros.map((m) => {
          const u = uso?.pessoas.find((x) => x.pessoaId === m.id)
          const cuida = painel.agentes.filter((a) => a.responsavelId === m.id)
          const lidera = painel.setores.filter((s) => s.responsavelId === m.id || s.substitutoId === m.id)
          return (
            <div key={m.id} className="te-linha">
              <span className="te-agente">
                <AvatarPessoa nome={m.nome} tamanho={30} voce={m.id === eu} />
                <span className="te-nomes">
                  <strong>{m.id === eu ? `${m.nome} (você)` : m.nome}</strong>
                  <span className="discreto pequeno">{m.email}</span>
                </span>
              </span>
              <span className="te-cargos">
                <span className={`chip-cargo cargo-${m.cargo}`}>{NOME_CARGO[m.cargo]}</span>
                {m.cargos.map((id) => {
                  const c = painel.cargosTime.find((x) => x.id === id)
                  return c ? (
                    <span key={id} className="chip-cargo" style={{ '--cor-chip': corAgente[c.cor] } as never}>
                      <MarcaSetor setor={c} tamanho={7} /> {c.nome}
                    </span>
                  ) : null
                })}
              </span>
              <span className="te-so-largo">
                {lidera.length ? (
                  lidera.map((s) => (
                    <span key={s.id} className="chip-setor">
                      <MarcaSetor setor={s} tamanho={8} /> {s.nome}
                      {s.substitutoId === m.id && s.responsavelId !== m.id && (
                        <span className="discreto"> · substituto</span>
                      )}
                    </span>
                  ))
                ) : (
                  <span className="discreto">—</span>
                )}
              </span>
              <span className="te-brotos">
                {cuida.length ? (
                  <span className="pilha-brotos" data-dica={cuida.map((a) => a.nome).join(', ')}>
                    {cuida.slice(0, 5).map((a) => (
                      <Broto
                        key={a.id}
                        cor={a.cor}
                        agenteId={a.id}
                        expressao={a.expressao}
                        estado={a.estado}
                        tamanho={22}
                      />
                    ))}
                    {cuida.length > 5 && <span className="chip-mais">+{cuida.length - 5}</span>}
                  </span>
                ) : (
                  <span className="discreto">—</span>
                )}
              </span>
              <span>
                {u ? <BarraUso gasto={u.gastoMes} limite={u.limite} /> : <span className="discreto">—</span>}
              </span>
              <span className="te-acoes">
                <Menu
                  rotulo={`Opções de ${m.nome}`}
                  itens={[
                    ...(gerencia
                      ? [{ rotulo: 'Mudar cargos', icone: 'escudo', faz: () => setEditando(m) }]
                      : []),
                    { rotulo: 'Ver uso', icone: 'grafico', faz: () => vai(`/w/${ws}/equipe/governanca`) },
                    ...(cuida.length
                      ? [
                          {
                            rotulo: `Organograma de ${m.nome.split(' ')[0]}`,
                            icone: 'grade',
                            faz: () => vai(`/w/${ws}/equipe/organograma`),
                          },
                        ]
                      : []),
                  ]}
                />
              </span>
            </div>
          )
        })}
      </div>
      {editando && <CargosDaPessoa membro={editando} fecha={() => setEditando(null)} />}
    </>
  )
}

/** Barra do gasto do mês contra o limite: verde, amarela aos 80%, vermelha no limite. */
export function BarraUso({ gasto, limite }: { gasto: number; limite: number | null }) {
  const pct = limite ? Math.min(1, gasto / limite) : 0
  const nivel = !limite ? 'livre' : pct >= 1 ? 'no-limite' : pct >= 0.8 ? 'perto' : 'ok'
  return (
    <span className={`uso-pessoa nivel-${nivel}`}>
      <span className="uso-pessoa-textos">
        <strong>≈ {dinheiro(gasto)}</strong>
        <span className="discreto">{limite ? ` de ${dinheiro(limite)}` : ' · sem limite'}</span>
      </span>
      {limite !== null && (
        // biome-ignore lint/a11y/useSemanticElements: barra própria; o <meter> do navegador não se pinta igual em todos
        <span
          className="uso-pessoa-trilho"
          role="meter"
          aria-valuemin={0}
          aria-valuemax={limite}
          aria-valuenow={Math.round(gasto * 100) / 100}
          aria-label="Uso do limite do mês"
        >
          <span style={{ width: `${Math.max(2, pct * 100)}%` }} />
        </span>
      )}
    </span>
  )
}

/** Os cargos do time de uma pessoa, marcando e desmarcando. */
export function CargosDaPessoa({ membro, fecha }: { membro: Membro; fecha: () => void }) {
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const [sel, setSel] = useState(new Set(membro.cargos))
  if (!painel) return null
  const meus = new Set(painel.permissoes)
  const salva = async () => {
    try {
      const antes = membro.cargos
      await api.mudaCargosDe(ws, membro.id, [...sel])
      avisa(`Cargos de ${membro.nome} atualizados.`, {
        desfazer: () => api.mudaCargosDe(ws, membro.id, antes).then(() => {}),
      })
      fecha()
    } catch (e) {
      avisaErro(e)
    }
  }
  return (
    <Modal
      titulo={`Cargos de ${membro.nome}`}
      texto={`${NOME_CARGO[membro.cargo]} no workspace. Cada cargo soma permissões ao que todo o time já pode.`}
      fecha={fecha}
      rodape={
        <>
          <span className="espaco" />
          <button type="button" className="botao botao-fantasma" onClick={fecha}>
            Cancelar
          </button>
          <button type="button" className="botao botao-principal" onClick={salva}>
            Salvar
          </button>
        </>
      }
    >
      {painel.cargosTime.length === 0 ? (
        <p className="discreto">
          Ainda não há cargos do time. Crie em{' '}
          <button type="button" className="link-botao" onClick={() => vai(`/w/${ws}/ajustes/cargos`)}>
            Configurações › Cargos
          </button>
          .
        </p>
      ) : (
        <div className="lista-marcavel">
          {painel.cargosTime.map((c) => {
            const naoPosso = c.permissoes.some((p) => !meus.has(p)) && !membro.cargos.includes(c.id)
            return (
              <label key={c.id} className={`linha-marcavel ${naoPosso ? 'desativada' : ''}`}>
                <input
                  type="checkbox"
                  className="caixinha"
                  disabled={naoPosso}
                  checked={sel.has(c.id)}
                  onChange={() =>
                    setSel((s) => {
                      const n = new Set(s)
                      if (n.has(c.id)) n.delete(c.id)
                      else n.add(c.id)
                      return n
                    })
                  }
                />
                <MarcaSetor setor={c} />
                <span className="linha-marcavel-textos">
                  <strong>{c.nome}</strong>
                  <span className="discreto pequeno">
                    {naoPosso
                      ? 'Dá coisas que você não pode dar'
                      : c.descricao ||
                        `${c.permissoes.length} ${c.permissoes.length === 1 ? 'permissão' : 'permissões'}`}
                  </span>
                </span>
              </label>
            )
          })}
        </div>
      )}
    </Modal>
  )
}

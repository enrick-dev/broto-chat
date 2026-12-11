import { type Entrega, HABILIDADES_PRONTAS, type Habilidade, paraSkillMd } from '@broto/tipos'
import { type FormEvent, useEffect, useMemo, useState } from 'react'
import { api } from '../api'
import { vai } from '../rota'
import { ouveAvisos, useEstado } from '../store'
import { Broto } from '../ui/Broto'
import { baixa } from '../ui/baixar'
import { Botao, Campo, quando, Vazio } from '../ui/base'
import { Escolha } from '../ui/Escolha'
import { Icone } from '../ui/Icone'
import { opcaoAgente, opcoesAgentes } from '../ui/opcoes'
import { PaginaComAbas } from '../ui/Pagina'
import { Cerebro } from './Cerebro'

const ABAS: [string, string][] = [
  ['arquivos', 'Arquivos'],
  ['habilidades', 'Habilidades'],
  ['wiki', 'Cérebro'],
]

/** Tudo o que o time produziu, sabe fazer e sabe: entregas, habilidades e o cérebro. */
export function Biblioteca({ aba, id }: { aba: string; id?: string | undefined }) {
  const ws = useEstado((e) => e.ws) as string
  const titulo: Record<string, [string, string]> = {
    arquivos: ['Arquivos', 'O que os agentes entregaram. Fixe no topo o que o time usa sempre.'],
    habilidades: ['Habilidades', 'Jeitos de fazer que o time salvou. Chame com /nome em qualquer conversa.'],
    wiki: [
      'Cérebro',
      'O que o time sabe e decidiu. Os agentes buscam aqui antes de perguntar e registram o que aprendem.',
    ],
  }
  const [, texto] = titulo[aba] ?? titulo.arquivos ?? ['', '']
  return (
    <PaginaComAbas
      titulo="Biblioteca"
      texto={texto}
      atual={aba}
      ir={(k) => vai(`/w/${ws}/biblioteca/${k}`)}
      largura={aba === 'wiki' ? 'larga' : 'media'}
      abas={ABAS.map(([k, r]) => ({
        chave: k,
        rotulo: r,
        icone: k === 'arquivos' ? 'arquivo' : k === 'habilidades' ? 'raio' : 'wiki',
      }))}
    >
      {aba === 'habilidades' ? <Habilidades /> : aba === 'wiki' ? <Cerebro id={id} /> : <Arquivos />}
    </PaginaComAbas>
  )
}

function Arquivos() {
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const [lista, setLista] = useState<Entrega[] | null>(null)
  const [busca, setBusca] = useState('')
  const [agente, setAgente] = useState('')
  const [tipo, setTipo] = useState('todos')
  useEffect(() => {
    const carrega = () =>
      api
        .entregas(ws)
        .then(setLista)
        .catch(() => setLista([]))
    carrega()
    return ouveAvisos((a) => {
      if (a.tipo === 'entrega') carrega()
    })
  }, [ws])
  const filtrada = useMemo(
    () =>
      (lista ?? []).filter(
        (e) =>
          (!agente || e.agenteId === agente) &&
          (tipo === 'todos' || tipoDoFormato(e.formato) === tipo) &&
          (!busca || `${e.titulo} ${e.caminho}`.toLowerCase().includes(busca.toLowerCase())),
      ),
    [lista, busca, agente, tipo],
  )
  if (lista === null) return null
  if (lista.length === 0)
    return (
      <Vazio
        titulo="Nenhum arquivo ainda"
        texto="Peça um documento, relatório ou planilha a um agente: o que ele entregar aparece aqui."
        estado="parado"
      />
    )
  const fixa = async (e: Entrega) => {
    const nova = await api.fixaEntrega(ws, e.id, !e.fixada)
    setLista((l) =>
      (l ?? [])
        .map((x) => (x.id === nova.id ? nova : x))
        .sort((a, b) => Number(b.fixada) - Number(a.fixada) || b.criadoEm - a.criadoEm),
    )
  }
  const fixadas = filtrada.filter((e) => e.fixada)
  const outras = filtrada.filter((e) => !e.fixada)
  const linha = (e: Entrega) => {
    const a = agentes.find((x) => x.id === e.agenteId)
    return (
      <li key={e.id} className="linha-acoes-ao-passar">
        <a className="linha-abre" href={api.urlEntrega(ws, e.id)} target="_blank" rel="noreferrer">
          <span className={`arquivo-formato formato-${e.formato}`}>
            {e.formato.slice(0, 4).toUpperCase()}
          </span>
          <span className="item-textos">
            <span className="item-nome">{e.titulo}</span>
            <span className="item-sub">
              {a ? (
                <>
                  <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={18} /> {a.nome}
                </>
              ) : (
                '—'
              )}{' '}
              · {quando(e.criadoEm)} · {tamanhoLegivel(e.tamanho)}
            </span>
          </span>
        </a>
        <button
          type="button"
          className={`botao-icone acao-ao-passar ${e.fixada ? 'fixa' : ''}`}
          aria-label={e.fixada ? `Desafixar ${e.titulo}` : `Fixar ${e.titulo} no topo`}
          aria-pressed={e.fixada}
          title={e.fixada ? 'Tirar do topo' : 'Fixar no topo'}
          onClick={() => fixa(e)}
        >
          <Icone nome="fixar" tamanho={15} />
        </button>
        <a
          className="botao-icone acao-ao-passar"
          href={api.urlEntrega(ws, e.id)}
          download
          aria-label={`Baixar ${e.titulo}`}
          title="Baixar"
        >
          <Icone nome="download" tamanho={15} />
        </a>
      </li>
    )
  }
  return (
    <section>
      <div className="linha margem-baixo filtros-linha">
        <input
          type="search"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar nos arquivos"
          aria-label="Buscar nos arquivos"
        />
        <Escolha
          rotulo="Filtrar por agente"
          valor={agente}
          opcoes={opcoesAgentes(agentes, [{ valor: '', rotulo: 'Todos os agentes' }])}
          muda={setAgente}
        />
      </div>
      <div className="filtros margem-baixo">
        {TIPOS_ARQUIVO.map(([k, rotulo]) => {
          const n = (lista ?? []).filter((e) => k === 'todos' || tipoDoFormato(e.formato) === k).length
          if (!n && k !== 'todos') return null
          return (
            <button
              key={k}
              type="button"
              className={`pilula ${tipo === k ? 'sel' : ''}`}
              aria-pressed={tipo === k}
              onClick={() => setTipo(k)}
            >
              {rotulo} <span className="discreto">{n}</span>
            </button>
          )
        })}
      </div>
      {fixadas.length > 0 && (
        <>
          <p className="secao-titulo">FIXADOS</p>
          <ul className="lista-entregas grande">{fixadas.map(linha)}</ul>
        </>
      )}
      {outras.length > 0 && (
        <>
          {fixadas.length > 0 && <p className="secao-titulo">TODOS</p>}
          <ul className="lista-entregas grande">{outras.map(linha)}</ul>
        </>
      )}
      {filtrada.length === 0 && <p className="discreto">Nada com esse filtro.</p>}
    </section>
  )
}

const TIPOS_ARQUIVO: [string, string][] = [
  ['todos', 'Todos'],
  ['documento', 'Documentos'],
  ['planilha', 'Planilhas'],
  ['codigo', 'Código'],
  ['imagem', 'Imagens'],
  ['outro', 'Outros'],
]
const tipoDoFormato = (f: string) =>
  ['md', 'txt', 'pdf', 'docx', 'doc', 'html'].includes(f)
    ? 'documento'
    : ['csv', 'xlsx', 'xls', 'tsv'].includes(f)
      ? 'planilha'
      : ['ts', 'tsx', 'js', 'py', 'json', 'sh', 'sql', 'css'].includes(f)
        ? 'codigo'
        : ['png', 'jpg', 'jpeg', 'svg', 'gif', 'webp'].includes(f)
          ? 'imagem'
          : 'outro'

const tamanhoLegivel = (b: number) =>
  b < 1024 ? `${b} B` : b < 1024 * 1024 ? `${(b / 1024).toFixed(1)} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`

function Habilidades() {
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const [editando, setEditando] = useState<Habilidade | 'nova' | null>(null)
  const [aviso, setAviso] = useState('')
  const [apagar, setApagar] = useState<string | null>(null)
  const [catalogo, setCatalogo] = useState(false)
  if (!painel) return null
  const habilidades = painel.habilidades
  const principal =
    painel.agentes.find((a) => a.id === painel.workspace.ajustes.principalId) ?? painel.agentes[0]

  const usa = async (h: Habilidade) => {
    const a = painel.agentes.find((x) => x.id === h.agenteId) ?? principal
    if (!a) return
    const c =
      painel.conversas.find((x) => x.tipo === 'direta' && x.agenteId === a.id) ??
      (await api.conversaCom(ws, a.id))
    await api.envia(ws, c.id, `/${h.nome}`)
    vai(`/w/${ws}/c/${c.id}`)
  }

  return (
    <section>
      <div className="linha margem-baixo">
        <span className="espaco" />
        <Botao
          tipo="fantasma"
          pequeno
          icone={catalogo ? 'x' : 'pilha'}
          aria-expanded={catalogo}
          onClick={() => setCatalogo((v) => !v)}
        >
          {catalogo ? 'Fechar o catálogo' : 'Do catálogo'}
        </Botao>
        <label
          className="botao botao-fantasma botao-p importar-agente importar-skill"
          title="Arquivo SKILL.md, do Claude Code ou de outro agente"
        >
          <Icone nome="download" tamanho={14} /> Importar SKILL.md
          <input
            type="file"
            accept=".md,text/markdown"
            onChange={async (ev) => {
              const f = ev.currentTarget.files?.[0]
              ev.currentTarget.value = ''
              if (!f) return
              try {
                const h = await api.importaSkill(ws, await f.text())
                setAviso(`Habilidade /${h.nome} importada.`)
              } catch (x) {
                setAviso((x as Error).message)
              }
            }}
          />
        </label>
        <Botao tipo="principal" pequeno icone="mais" onClick={() => setEditando('nova')}>
          Nova habilidade
        </Botao>
      </div>
      {catalogo && <CatalogoHabilidades />}
      {aviso && <p className="papel-texto-pronto margem-baixo">{aviso}</p>}
      {editando && (
        <section className="cartao margem-baixo">
          <EditorHabilidade
            habilidade={editando === 'nova' ? null : editando}
            fecha={(msg) => {
              setEditando(null)
              if (msg) setAviso(msg)
            }}
          />
        </section>
      )}
      {habilidades.length === 0 && !editando ? (
        <Vazio
          titulo="Nenhuma habilidade ainda"
          texto="Ensine um jeito de fazer uma vez; depois é só chamar /nome."
          estado="parado"
        >
          <Botao tipo="principal" icone="mais" onClick={() => setEditando('nova')}>
            Nova habilidade
          </Botao>
        </Vazio>
      ) : (
        <ul className="grade-habilidades">
          {habilidades.map((h) => {
            const dono = painel.agentes.find((a) => a.id === h.agenteId)
            return (
              <li key={h.id} className="cartao-habilidade">
                <div className="linha">
                  <span className="habilidade-icone">
                    <Icone nome="raio" tamanho={16} />
                  </span>
                  <span className="item-textos">
                    <strong>{h.titulo}</strong>
                    <span className="discreto pequeno">
                      <code className="habilidade-nome">/{h.nome}</code> · {h.usos}{' '}
                      {h.usos === 1 ? 'uso' : 'usos'}
                    </span>
                  </span>
                </div>
                {h.descricao && <span className="discreto">{h.descricao}</span>}
                <span className="discreto pequeno">
                  {dono ? (
                    <>
                      <Broto cor={dono.cor} agenteId={dono.id} expressao={dono.expressao} tamanho={14} /> só{' '}
                      {dono.nome}
                    </>
                  ) : (
                    'qualquer agente'
                  )}
                </span>
                <div className="linha habilidade-acoes acao-ao-passar">
                  <Botao pequeno tipo="secundario" icone="play" onClick={() => usa(h)}>
                    Usar
                  </Botao>
                  <Botao pequeno tipo="fantasma" onClick={() => setEditando(h)}>
                    Editar
                  </Botao>
                  <Botao
                    pequeno
                    tipo="fantasma"
                    title="Baixar como SKILL.md, para usar em outros agentes"
                    onClick={() => baixa(`${h.nome}.SKILL.md`, paraSkillMd(h))}
                  >
                    SKILL.md
                  </Botao>
                  <span className="espaco" />
                  <button
                    type="button"
                    className={`botao-icone ${apagar === h.id ? 'perigo' : ''}`}
                    aria-label={apagar === h.id ? `Confirmar: apagar /${h.nome}` : `Apagar /${h.nome}`}
                    title={apagar === h.id ? 'Clique de novo para apagar' : 'Apagar'}
                    onClick={() => {
                      if (apagar !== h.id) {
                        setApagar(h.id)
                        setTimeout(() => setApagar((x) => (x === h.id ? null : x)), 3000)
                        return
                      }
                      api.apagaHabilidade(ws, h.id)
                    }}
                  >
                    <Icone nome="lixo" tamanho={15} />
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

/** As habilidades prontas do broto.chat que o time ainda não tem, para adicionar com um clique. */
function CatalogoHabilidades() {
  const ws = useEstado((e) => e.ws) as string
  const habilidades = useEstado((e) => e.painel?.habilidades)
  const nomes = new Set((habilidades ?? []).map((h) => h.nome))
  const [erro, setErro] = useState('')
  const faltam = HABILIDADES_PRONTAS.filter((h) => !nomes.has(h.nome))
  return (
    <section className="cartao margem-baixo catalogo-habilidades">
      <h2>Prontas para adicionar</h2>
      {erro && <p className="erro-texto">{erro}</p>}
      {faltam.length === 0 ? (
        <p className="discreto">O time já tem todas as habilidades prontas.</p>
      ) : (
        <ul className="loja-lista">
          {faltam.map((h) => (
            <li key={h.nome} className="loja-linha">
              <span className="habilidade-icone">
                <Icone nome="raio" tamanho={16} />
              </span>
              <span className="loja-linha-textos">
                <span>
                  <strong>{h.titulo}</strong> <code className="discreto">/{h.nome}</code>
                </span>
                <span className="discreto">{h.descricao}</span>
              </span>
              <button
                type="button"
                className="botao botao-secundario botao-p"
                onClick={async () => {
                  setErro('')
                  try {
                    await api.criaHabilidade(ws, { ...h, agenteId: null })
                  } catch (x) {
                    setErro((x as Error).message)
                  }
                }}
              >
                <Icone nome="mais" tamanho={14} /> Adicionar
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export function EditorHabilidade({
  habilidade,
  fecha,
}: {
  habilidade: Habilidade | null
  fecha: (mensagem?: string) => void
}) {
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const [nome, setNome] = useState(habilidade?.nome ?? '')
  const [titulo, setTitulo] = useState(habilidade?.titulo ?? '')
  const [descricao, setDescricao] = useState(habilidade?.descricao ?? '')
  const [instrucao, setInstrucao] = useState(habilidade?.instrucao ?? '')
  const [agenteId, setAgenteId] = useState(habilidade?.agenteId ?? '')
  const [erro, setErro] = useState('')
  const salva = async (e: FormEvent) => {
    e.preventDefault()
    setErro('')
    const d = { nome, titulo, descricao, instrucao, agenteId: agenteId || null }
    try {
      const h = habilidade ? await api.mudaHabilidade(ws, habilidade.id, d) : await api.criaHabilidade(ws, d)
      fecha(`Habilidade /${h.nome} salva.`)
    } catch (x) {
      setErro((x as Error).message)
    }
  }
  return (
    <form className="nova-rotina" onSubmit={salva}>
      <div className="grade-2">
        <Campo rotulo="Título">
          <input
            value={titulo}
            onChange={(e) => {
              setTitulo(e.target.value)
              if (!habilidade && (!nome || nome === nomeDe(titulo))) setNome(nomeDe(e.target.value))
            }}
            required
            placeholder="Resumo de vendas"
          />
        </Campo>
        <Campo rotulo="Atalho" dica="Vira /atalho nas conversas.">
          <span className="campo-barra">
            <span aria-hidden="true">/</span>
            <input value={nome} onChange={(e) => setNome(e.target.value)} required className="mono" />
          </span>
        </Campo>
      </div>
      <Campo rotulo="Para que serve">
        <input value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Uma linha" />
      </Campo>
      <Campo rotulo="Passo a passo" dica="Escreva como explicaria a um colega novo.">
        <textarea
          value={instrucao}
          onChange={(e) => setInstrucao(e.target.value)}
          required
          rows={6}
          placeholder={
            '1. Leia as vendas da semana.\n2. Compare com a semana passada.\n3. Escreva 5 linhas e entregue.'
          }
        />
      </Campo>
      <Campo rotulo="Quem pode usar">
        <Escolha
          rotulo="Quem pode usar"
          cheia
          valor={agenteId}
          opcoes={[
            { valor: '', rotulo: 'Qualquer agente' },
            ...agentes.map((a) => ({ ...opcaoAgente(a), rotulo: `Só ${a.nome}` })),
          ]}
          muda={setAgenteId}
        />
      </Campo>
      {erro && <p className="erro-texto">{erro}</p>}
      <div className="linha">
        <span className="espaco" />
        <Botao tipo="fantasma" onClick={() => fecha()}>
          Cancelar
        </Botao>
        <Botao tipo="principal" type="submit" icone="ok">
          Salvar
        </Botao>
      </div>
    </form>
  )
}

const nomeDe = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40)

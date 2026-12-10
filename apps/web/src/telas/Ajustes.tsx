import { type AjustesWorkspace, custo, type Evento, type Provedor } from '@broto/tipos'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, type Provedores, type UsoDia } from '../api'
import { vai } from '../rota'
import { recarrega, useEstado } from '../store'
import { Broto } from '../ui/Broto'
import { Botao, Etiqueta, Interruptor, iniciais, quando, Segmentado } from '../ui/base'
import { Icone } from '../ui/Icone'
import { nomeDoModelo } from '../ui/Modelo'
import { PaginaComNav } from '../ui/Pagina'
import { AppsSecao } from './Apps'
import { CofreSecao, MaquinasSecao } from './Maquinas'

const SECOES: [string, string, string][] = [
  ['geral', 'Geral', 'ajustes'],
  ['provedores', 'Provedores de IA', 'ia'],
  ['apps', 'Apps conectados', 'tomada'],
  ['maquinas', 'Máquinas', 'computador'],
  ['cofre', 'Cofre', 'cadeado'],
  ['pessoas', 'Pessoas', 'pessoas'],
  ['auditoria', 'Auditoria', 'historico'],
]

export type Tema = 'sistema' | 'escuro' | 'claro'
export function aplicaTema(t: Tema) {
  if (t === 'sistema') document.documentElement.removeAttribute('data-tema')
  else document.documentElement.setAttribute('data-tema', t)
}
export const temaSalvo = (): Tema => {
  try {
    return (localStorage.getItem('broto-tema') as Tema | null) ?? 'escuro'
  } catch {
    return 'escuro'
  }
}

export function Ajustes({ secao }: { secao: string }) {
  const ws = useEstado((e) => e.ws) as string
  return (
    <PaginaComNav
      titulo="Configurações"
      atual={secao}
      ir={(k) => vai(`/w/${ws}/ajustes/${k}`)}
      grupos={[
        { itens: SECOES.slice(0, 5).map(([k, t, i]) => ({ chave: k, rotulo: t, icone: i })) },
        { titulo: 'Time', itens: SECOES.slice(5).map(([k, t, i]) => ({ chave: k, rotulo: t, icone: i })) },
      ]}
    >
      <div className="ajustes-conteudo">
        {secao === 'geral' && <Geral />}
        {secao === 'provedores' && <ProvedoresSecao />}
        {secao === 'apps' && <AppsSecao />}
        {secao === 'maquinas' && <MaquinasSecao />}
        {secao === 'cofre' && <CofreSecao />}
        {secao === 'pessoas' && <Pessoas />}
        {secao === 'auditoria' && <Auditoria />}
      </div>
    </PaginaComNav>
  )
}

const NOME_FUSO: Record<string, string> = {
  'America/Sao_Paulo': 'São Paulo, Brasília',
  'America/Maceio': 'Maceió',
  'America/Manaus': 'Manaus',
  'America/Fortaleza': 'Fortaleza',
  'America/Belem': 'Belém',
  'America/Cuiaba': 'Cuiabá',
  'America/Rio_Branco': 'Rio Branco',
  'America/Noronha': 'Fernando de Noronha',
  'Europe/Lisbon': 'Lisboa',
  UTC: 'UTC',
}

function Linha({ titulo, texto, children }: { titulo: string; texto: string; children: React.ReactNode }) {
  return (
    <div className="linha-ajuste">
      <div className="item-textos">
        <span className="item-nome">{titulo}</span>
        <span className="item-sub">{texto}</span>
      </div>
      {children}
    </div>
  )
}

function Geral() {
  const painel = useEstado((e) => e.painel)
  const [nome, setNome] = useState(painel?.workspace.nome ?? '')
  const [tema, setTema] = useState<Tema>(temaSalvo())
  const [erro, setErro] = useState('')
  if (!painel) return null
  const ws = painel.workspace
  const pode = painel.cargo !== 'membro'
  const ajusta = async (d: { nome?: string; ajustes?: Partial<AjustesWorkspace> }) => {
    setErro('')
    try {
      await api.ajusta(ws.id, d)
      await recarrega()
    } catch (e) {
      setErro((e as Error).message)
    }
  }
  return (
    <>
      <header className="ajustes-topo">
        <h2>Geral</h2>
        <p className="discreto">Vale para todo o {ws.nome}.</p>
      </header>
      {erro && <p className="erro-texto">{erro}</p>}
      <section className="grupo-ajustes">
        <h3>Identidade</h3>
        <div className="cartao lista-ajustes">
          <Linha titulo="Nome do workspace" texto="Aparece no topo da lista.">
            <form
              className="linha"
              onSubmit={(e) => {
                e.preventDefault()
                ajusta({ nome })
              }}
            >
              <input
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                disabled={!pode}
                aria-label="Nome do workspace"
              />
              {nome !== ws.nome && (
                <Botao pequeno type="submit">
                  Salvar
                </Botao>
              )}
            </form>
          </Linha>
          <Linha titulo="Tema" texto="Escuro é o padrão do app. Fica salvo neste navegador.">
            <Segmentado<Tema>
              rotulo="Tema"
              valor={tema}
              opcoes={[
                { valor: 'sistema', texto: 'Sistema' },
                { valor: 'escuro', texto: 'Escuro' },
                { valor: 'claro', texto: 'Claro' },
              ]}
              muda={(t) => {
                setTema(t)
                aplicaTema(t)
                try {
                  localStorage.setItem('broto-tema', t)
                } catch {
                  // sem armazenamento: o tema vale até recarregar
                }
              }}
            />
          </Linha>
          <Linha titulo="Fuso horário" texto="Usado pelas rotinas.">
            <select
              value={ws.ajustes.fuso}
              disabled={!pode}
              onChange={(e) => ajusta({ ajustes: { fuso: e.target.value } })}
              aria-label="Fuso horário"
            >
              {[
                'America/Sao_Paulo',
                'America/Maceio',
                'America/Manaus',
                'America/Fortaleza',
                'America/Belem',
                'America/Cuiaba',
                'America/Rio_Branco',
                'America/Noronha',
                'Europe/Lisbon',
                'UTC',
              ].map((f) => (
                <option key={f} value={f}>
                  {NOME_FUSO[f] ?? f}
                </option>
              ))}
            </select>
          </Linha>
        </div>
      </section>
      <section className="grupo-ajustes">
        <h3>Agentes</h3>
        <div className="cartao lista-ajustes">
          <Linha titulo="Aprovações" texto="O que pede o seu ok antes de acontecer.">
            <select
              value={ws.ajustes.aprovacoes}
              disabled={!pode}
              onChange={(e) =>
                ajusta({ ajustes: { aprovacoes: e.target.value as AjustesWorkspace['aprovacoes'] } })
              }
              aria-label="Aprovações"
            >
              <option value="arriscado">Só o arriscado</option>
              <option value="escrita">Tudo o que escreve</option>
              <option value="nada">Nada</option>
            </select>
          </Linha>
          <Linha
            titulo="Como os agentes falam com você"
            texto="Simples evita termos técnicos; técnico mostra comandos e caminhos."
          >
            <Segmentado
              rotulo="Linguagem"
              valor={ws.ajustes.linguagem}
              opcoes={[
                { valor: 'simples', texto: 'Simples' },
                { valor: 'tecnica', texto: 'Técnico' },
              ]}
              muda={(v) => pode && ajusta({ ajustes: { linguagem: v } })}
            />
          </Linha>
          <Linha titulo="Mostrar “Como fiz” aberto" texto="Por padrão, os passos do agente ficam recolhidos.">
            <Interruptor
              rotulo="Como fiz aberto"
              ligado={ws.ajustes.comoFizAberto}
              muda={(v) => pode && ajusta({ ajustes: { comoFizAberto: v } })}
            />
          </Linha>
        </div>
      </section>
    </>
  )
}

const NOMES: Record<string, [string, string]> = {
  ANTHROPIC_API_KEY: ['Anthropic', 'Chave da API (sk-ant-…) para os modelos Claude.'],
  OPENAI_API_KEY: ['OpenAI', 'Chave da API para modelos GPT ou serviços compatíveis.'],
  OPENAI_BASE_URL: ['Endereço compatível com OpenAI', 'Opcional: OpenRouter, Groq, LM Studio…'],
  OLLAMA_URL: ['Endereço do Ollama', 'Padrão: http://localhost:11434'],
}

/** O cérebro que todo agente novo já traz (dá para trocar em cada um depois). */
function CerebroPadrao({ provedores: p }: { provedores: Provedores | null }) {
  const painel = useEstado((e) => e.painel)
  const [erro, setErro] = useState('')
  if (!painel) return null
  const atual = painel.workspace.ajustes.cerebroPadrao
  const pode = painel.cargo !== 'membro'
  const modelosDe = (id: string) =>
    id === 'ollama'
      ? p?.ollama.modelos.length
        ? p.ollama.modelos
        : ['llama3.2']
      : (painel.provedores.find((x) => x.id === id)?.modelos ?? [])
  const muda = async (provedor: string, modelo: string) => {
    setErro('')
    try {
      await api.ajusta(painel.workspace.id, {
        ajustes: {
          cerebroPadrao: provedor ? { provedor: provedor as Provedor, modelo } : null,
        },
      })
      await recarrega()
    } catch (e) {
      setErro((e as Error).message)
    }
  }
  return (
    <section className="grupo-ajustes">
      <h3>Para agentes novos</h3>
      <div className="cartao lista-ajustes">
        <Linha titulo="Cérebro padrão" texto="O que um agente novo já traz. Cada um pode trocar depois.">
          <span className="linha">
            <select
              value={atual?.provedor ?? ''}
              disabled={!pode}
              aria-label="Provedor padrão"
              onChange={(e) => muda(e.target.value, modelosDe(e.target.value)[0] ?? '')}
            >
              <option value="">O melhor disponível</option>
              {painel.provedores
                .filter((x) => x.id !== 'demo')
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.nome}
                  </option>
                ))}
            </select>
            {atual && modelosDe(atual.provedor).length > 1 && (
              <select
                value={atual.modelo}
                disabled={!pode}
                aria-label="Modelo padrão"
                onChange={(e) => muda(atual.provedor, e.target.value)}
              >
                {modelosDe(atual.provedor).map((m) => (
                  <option key={m} value={m}>
                    {nomeDoModelo(atual.provedor, m)}
                  </option>
                ))}
              </select>
            )}
          </span>
        </Linha>
      </div>
      {erro && <p className="erro-texto">{erro}</p>}
    </section>
  )
}

function ProvedoresSecao() {
  const ws = useEstado((e) => e.ws) as string
  const cargo = useEstado((e) => e.painel?.cargo)
  const [p, setP] = useState<Provedores | null>(null)
  const [editando, setEditando] = useState<string | null>(null)
  const [valor, setValor] = useState('')
  const [erro, setErro] = useState('')
  const carrega = useCallback(
    () =>
      api
        .provedores(ws)
        .then(setP)
        .catch(() => {}),
    [ws],
  )
  useEffect(() => {
    carrega()
  }, [carrega])
  const salva = async (nome: string) => {
    setErro('')
    try {
      await api.salvaSegredo(ws, nome, valor)
      setEditando(null)
      setValor('')
      carrega()
    } catch (e) {
      setErro((e as Error).message)
    }
  }
  return (
    <>
      <header className="ajustes-topo">
        <h2>Provedores de IA</h2>
        <p className="discreto">Quem pensa pelos agentes. Os locais rodam na sua máquina, sem nuvem.</p>
      </header>
      <CerebroPadrao provedores={p} />
      <section className="grupo-ajustes">
        <h3>Na sua máquina</h3>
        <div className="cartao lista-ajustes">
          <Linha
            titulo="Ollama"
            texto={
              p?.ollama.ligado
                ? `Ligado em ${p.ollama.url} · ${p.ollama.modelos.join(', ') || 'nenhum modelo baixado'}`
                : `Não encontrei em ${p?.ollama.url ?? '…'}. Instale em ollama.com e rode “ollama pull llama3.2”.`
            }
          >
            <Etiqueta papel={p?.ollama.ligado ? 'pronto' : 'neutro'}>
              {p?.ollama.ligado ? 'ligado' : 'desligado'}
            </Etiqueta>
          </Linha>
          <Linha
            titulo="Claude Code"
            texto={
              p?.claudeCode.instalado
                ? 'O CLI está instalado: agentes podem rodar com ele, na pasta de cada um.'
                : 'Instale o Claude Code CLI para usar sua assinatura nos agentes.'
            }
          >
            <Etiqueta papel={p?.claudeCode.instalado ? 'pronto' : 'neutro'}>
              {p?.claudeCode.instalado ? 'instalado' : 'não instalado'}
            </Etiqueta>
          </Linha>
        </div>
      </section>
      <section className="grupo-ajustes">
        <h3>Chaves</h3>
        {erro && <p className="erro-texto">{erro}</p>}
        <div className="cartao lista-ajustes">
          {p?.segredos.map((s) => {
            const [nome, texto] = NOMES[s.nome] ?? [s.nome, '']
            return (
              <Linha key={s.nome} titulo={nome} texto={texto}>
                {editando === s.nome ? (
                  <form
                    className="linha"
                    onSubmit={(e) => {
                      e.preventDefault()
                      salva(s.nome)
                    }}
                  >
                    <input
                      type={s.nome.endsWith('KEY') ? 'password' : 'text'}
                      value={valor}
                      onChange={(e) => setValor(e.target.value)}
                      autoFocus
                      aria-label={nome}
                      autoComplete="off"
                    />
                    <Botao pequeno tipo="principal" type="submit" disabled={!valor.trim()}>
                      Salvar
                    </Botao>
                    <Botao pequeno tipo="fantasma" onClick={() => setEditando(null)}>
                      Cancelar
                    </Botao>
                  </form>
                ) : (
                  <div className="linha">
                    {s.guardado ? (
                      <Etiqueta papel="pronto" icone="cadeado">
                        guardada
                      </Etiqueta>
                    ) : s.noAmbiente ? (
                      <Etiqueta papel="neutro">do ambiente</Etiqueta>
                    ) : null}
                    {cargo !== 'membro' && (
                      <Botao
                        pequeno
                        onClick={() => {
                          setEditando(s.nome)
                          setValor('')
                        }}
                      >
                        {s.guardado ? 'Trocar' : 'Adicionar'}
                      </Botao>
                    )}
                    {s.guardado && cargo !== 'membro' && (
                      <button
                        type="button"
                        className="botao-icone"
                        aria-label={`Apagar ${nome}`}
                        onClick={async () => {
                          await api.apagaSegredo(ws, s.nome)
                          carrega()
                        }}
                      >
                        <Icone nome="lixo" tamanho={15} />
                      </button>
                    )}
                  </div>
                )}
              </Linha>
            )
          })}
        </div>
        <p className="discreto pequeno">
          As chaves ficam cifradas (AES-256-GCM) no banco, na sua pasta de dados.
        </p>
      </section>
    </>
  )
}

function Pessoas() {
  const painel = useEstado((e) => e.painel)
  if (!painel) return null
  return (
    <>
      <header className="ajustes-topo">
        <h2>Pessoas</h2>
        <p className="discreto">Quem faz parte do {painel.workspace.nome}.</p>
      </header>
      <div className="cartao lista-ajustes">
        {painel.membros.map((m) => (
          <div key={m.id} className="linha-ajuste linha-pessoa">
            <span className="avatar-pessoa">{iniciais(m.nome)}</span>
            <div className="item-textos">
              <span className="item-nome">{m.nome}</span>
              <span className="item-sub">{m.email}</span>
            </div>
            <Etiqueta papel={m.cargo === 'dono' ? 'ia' : 'neutro'}>{m.cargo}</Etiqueta>
          </div>
        ))}
      </div>
      <p className="discreto pequeno">
        Convites por e-mail chegam numa próxima versão. Por enquanto, cada pessoa cria a conta e o dono
        adiciona.
      </p>
    </>
  )
}

export function Uso() {
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const [dias, setDias] = useState(7)
  const [uso, setUso] = useState<Awaited<ReturnType<typeof api.uso>>>([])
  const [diario, setDiario] = useState<UsoDia[]>([])
  useEffect(() => {
    api
      .uso(ws, dias)
      .then(setUso)
      .catch(() => {})
    api
      .usoDiario(ws, dias)
      .then(setDiario)
      .catch(() => {})
  }, [ws, dias])
  const agenteDe = (id: string) => agentes.find((x) => x.id === id)
  // custo estimado com o cérebro atual de cada agente; null quando o modelo não tem preço
  const custoDe = (agenteId: string, entrada: number, saida: number) => {
    const a = agenteDe(agenteId)
    return a ? custo(a.provedor, a.modelo, entrada, saida) : null
  }
  const total = uso.reduce((s, u) => s + u.entrada + u.saida, 0)
  const execucoes = uso.reduce((s, u) => s + u.execucoes, 0)
  const custos = uso.map((u) => custoDe(u.agenteId, u.entrada, u.saida))
  const custoTotal = custos.reduce<number>((s, c) => s + (c ?? 0), 0)
  const semPreco = custos.some((c) => c === null)
  const locais = uso
    .filter((u) => {
      const a = agenteDe(u.agenteId)
      return a && (a.provedor === 'ollama' || a.provedor === 'demo')
    })
    .reduce((s, u) => s + u.execucoes, 0)

  // um ponto por dia do período, com zero nos dias sem uso
  const pontos = useMemo(() => {
    const porDia = new Map<string, number>()
    for (const d of diario) porDia.set(d.dia, (porDia.get(d.dia) ?? 0) + d.entrada + d.saida)
    const lista: { dia: string; valor: number }[] = []
    const hoje = new Date()
    for (let i = Math.max(dias, 1) - 1; i >= 0; i--) {
      const d = new Date(hoje)
      d.setDate(hoje.getDate() - i)
      const chave = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      lista.push({ dia: chave, valor: porDia.get(chave) ?? 0 })
    }
    return lista
  }, [diario, dias])
  const maior = Math.max(1, ...pontos.map((p) => p.valor))
  const dinheiro = (v: number) =>
    v.toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })

  return (
    <>
      <header className="ajustes-topo">
        <h2>Uso e custo</h2>
        <Segmentado
          rotulo="Período"
          valor={String(dias)}
          opcoes={[
            { valor: '1', texto: 'Hoje' },
            { valor: '7', texto: '7 dias' },
            { valor: '30', texto: '30 dias' },
          ]}
          muda={(v) => setDias(Number(v))}
        />
      </header>
      <div className="grade-numeros tres">
        <div className="cartao">
          <p className="numero-grande">{dinheiro(custoTotal)}</p>
          <p className="discreto">custo estimado{semPreco ? ' (fora os modelos sem preço conhecido)' : ''}</p>
        </div>
        <div className="cartao">
          <p className="numero-grande">{execucoes}</p>
          <p className="discreto">execuções{locais ? ` · ${locais} de graça, no seu computador` : ''}</p>
        </div>
        <div className="cartao">
          <p className="numero-grande">{total.toLocaleString('pt-BR')}</p>
          <p className="discreto">tokens</p>
        </div>
      </div>
      {dias > 1 && (
        <section className="cartao grafico-uso" aria-label="Tokens por dia">
          <h3 className="pequeno discreto">Tokens por dia</h3>
          <div className="barras" style={{ gridTemplateColumns: `repeat(${pontos.length}, minmax(0, 1fr))` }}>
            {pontos.map((p) => (
              <div
                key={p.dia}
                className="barra-dia"
                title={`${p.dia}: ${p.valor.toLocaleString('pt-BR')} tokens`}
              >
                {pontos.length <= 14 && p.valor > 0 && <em className="barra-valor">{curto(p.valor)}</em>}
                <span style={{ height: `${Math.max(p.valor ? 4 : 0, (p.valor / maior) * 100)}%` }} />
              </div>
            ))}
          </div>
          <div
            className="barras-eixo discreto pequeno"
            style={{ gridTemplateColumns: `repeat(${pontos.length}, minmax(0, 1fr))` }}
          >
            {pontos.map((p, i) => (
              <span key={p.dia}>
                {i === pontos.length - 1
                  ? 'hoje'
                  : pontos.length <= 14 || i % 5 === 0
                    ? rotuloDia(p.dia)
                    : ''}
              </span>
            ))}
          </div>
        </section>
      )}
      <div className="cartao lista-ajustes">
        {uso.length === 0 && <p className="discreto">Nenhum uso no período.</p>}
        {[...uso]
          .sort((a, b) => b.entrada + b.saida - (a.entrada + a.saida))
          .map((u) => {
            const a = agenteDe(u.agenteId)
            const parte = total ? ((u.entrada + u.saida) / total) * 100 : 0
            const c = custoDe(u.agenteId, u.entrada, u.saida)
            return (
              <div key={u.agenteId} className="linha-ajuste">
                <div className="linha">
                  {a && <Broto cor={a.cor} estado={a.estado} expressao={a.expressao} tamanho={36} />}
                  <span className="item-textos">
                    <span className="item-nome">{a?.nome ?? 'Arquivado'}</span>
                    <span className="item-sub">{a ? nomeDoModelo(a.provedor, a.modelo) : ''}</span>
                  </span>
                </div>
                <div className="barra-uso" aria-hidden="true">
                  <span style={{ width: `${parte}%` }} />
                </div>
                <span className="discreto uso-numeros">
                  {u.execucoes} execuções · {(u.entrada + u.saida).toLocaleString('pt-BR')} tokens ·{' '}
                  <strong>
                    {c === null ? 'preço desconhecido' : c === 0 ? 'grátis, local' : dinheiro(c)}
                  </strong>
                </span>
              </div>
            )
          })}
      </div>
      <p className="discreto pequeno">
        Estimativa pelo preço de tabela por milhão de tokens e pelo cérebro atual de cada agente. Ollama e a
        demonstração rodam no seu computador e custam zero. A conta real é a do seu provedor.
      </p>
    </>
  )
}

/** 98.400 → "98 mil"; 1.250.000 → "1,3 mi" */
const curto = (n: number) =>
  n >= 1_000_000
    ? `${(n / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi`
    : n >= 1000
      ? `${Math.round(n / 1000)} mil`
      : String(n)

const rotuloDia = (d?: string) => {
  if (!d) return ''
  const [a, m, dia] = d.split('-').map(Number)
  return new Date(a ?? 0, (m ?? 1) - 1, dia ?? 1)
    .toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' })
    .replace(' de ', ' ')
    .replace('.', '')
}

const GRUPOS_AUDITORIA: { chave: string; rotulo: string; icone: string; prefixos: string[] }[] = [
  { chave: 'tudo', rotulo: 'Tudo', icone: 'historico', prefixos: [] },
  { chave: 'aprovacoes', rotulo: 'Aprovações', icone: 'cadeado', prefixos: ['aprovacao.'] },
  { chave: 'agentes', rotulo: 'Agentes', icone: 'bot', prefixos: ['agente.', 'memoria.', 'habilidade.'] },
  { chave: 'trabalho', rotulo: 'Trabalho', icone: 'tarefas', prefixos: ['tarefa.', 'rotina.', 'entrega.'] },
  {
    chave: 'seguranca',
    rotulo: 'Acesso e segredos',
    icone: 'escudo',
    prefixos: ['segredo.', 'cofre.', 'pessoa.', 'conexao.', 'maquina.'],
  },
]

/** O ícone de um tipo de evento, para a linha se ler sem o código. */
const iconeDoEvento = (tipo: string) =>
  GRUPOS_AUDITORIA.find((g) => g.prefixos.some((p) => tipo.startsWith(p)))?.icone ?? 'historico'

function Auditoria() {
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const [eventos, setEventos] = useState<Evento[]>([])
  const [grupo, setGrupo] = useState('tudo')
  useEffect(() => {
    api
      .auditoria(ws)
      .then(setEventos)
      .catch(() => {})
  }, [ws])
  const g = GRUPOS_AUDITORIA.find((x) => x.chave === grupo)
  const lista = eventos.filter((e) => !g?.prefixos.length || g.prefixos.some((p) => e.tipo.startsWith(p)))
  const autor = (e: Evento) => {
    if (e.atorTipo === 'agente') {
      const a = painel?.agentes.find((x) => x.id === e.atorId)
      return a ? (
        <Broto cor={a.cor} estado={a.estado} expressao={a.expressao} tamanho={28} />
      ) : (
        <span className="avatar-pessoa pequeno">?</span>
      )
    }
    const m = painel?.membros.find((x) => x.id === e.atorId)
    return <span className="avatar-pessoa pequeno">{m ? iniciais(m.nome) : '·'}</span>
  }
  const nome = (e: Evento) =>
    e.atorTipo === 'agente'
      ? painel?.agentes.find((a) => a.id === e.atorId)?.nome
      : painel?.membros.find((m) => m.id === e.atorId)?.nome
  return (
    <>
      <header className="ajustes-topo">
        <h2>Auditoria</h2>
        <p>O que mudou no workspace e quem mudou.</p>
      </header>
      <div className="filtros">
        {GRUPOS_AUDITORIA.map((x) => (
          <button
            key={x.chave}
            type="button"
            className={`pilula ${grupo === x.chave ? 'sel' : ''}`}
            onClick={() => setGrupo(x.chave)}
          >
            {x.rotulo}
          </button>
        ))}
      </div>
      <div className="cartao lista-ajustes">
        {lista.length === 0 && <p className="discreto">Nada registrado aqui.</p>}
        {lista.map((e) => (
          <div key={e.id} className="linha-ajuste linha-auditoria">
            {autor(e)}
            <div className="item-textos">
              <span className="item-nome">{e.resumo}</span>
              <span className="item-sub">
                {nome(e) ?? 'Sistema'} · {quando(e.criadoEm)}
              </span>
            </div>
            <span className="auditoria-tipo" title={e.tipo}>
              <Icone nome={iconeDoEvento(e.tipo)} tamanho={15} />
            </span>
          </div>
        ))}
      </div>
    </>
  )
}

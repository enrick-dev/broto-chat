import {
  type AjustesWorkspace,
  custo,
  type Evento,
  nomeModo,
  type Permissao,
  type Provedor,
  temPreco,
} from '@broto/tipos'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, type Provedores, type UsoDia } from '../api'
import { vai } from '../rota'
import { recarrega, useEstado } from '../store'
import { Broto } from '../ui/Broto'
import { Botao, Etiqueta, Interruptor, quando, Segmentado } from '../ui/base'
import { Escolha } from '../ui/Escolha'
import { Icone } from '../ui/Icone'
import { nomeDoModelo } from '../ui/Modelo'
import { opcaoAgente } from '../ui/opcoes'
import { PaginaComNav } from '../ui/Pagina'
import { AppsSecao } from './Apps'
import { AutonomiaSecao } from './AutonomiaSecao'
import { ClaudeSecao } from './ClaudeSecao'
import { ComputadorSecao, ponteDoApp } from './Computador'
import { AvatarPessoa, ContaSecao, Linha, NotificacoesSecao, PessoasSecao, WorkspaceSecao } from './Conta'
import { ContasIaSecao } from './ContasIaSecao'
import { CargosSecao } from './equipe/Cargos'
import { HistoricoSecao } from './HistoricoSecao'
import { MaquinasSecao } from './Maquinas'
import { CofreSecao } from './maquinas/Cofre'
import { SsoSecao } from './SsoSecao'

const GRUPOS: { titulo?: string; itens: [string, string, string][] }[] = [
  {
    titulo: 'Você',
    itens: [
      ['conta', 'Sua conta', 'usuario'],
      ['notificacoes', 'Notificações', 'sino'],
      ['claude', 'Conectar ao Claude', 'ia'],
    ],
  },
  {
    titulo: 'Agentes',
    itens: [
      ['geral', 'Geral', 'ajustes'],
      ['autonomia', 'Autonomia', 'escudo'],
      ['provedores', 'Provedores de IA', 'ia'],
      ['contas', 'Contas de IA', 'usuario'],
      ['apps', 'Apps conectados', 'tomada'],
      ['maquinas', 'Máquinas', 'computador'],
      ['cofre', 'Cofre', 'cadeado'],
      ['uso', 'Uso e custo', 'grafico'],
    ],
  },
  {
    titulo: 'Time',
    itens: [
      ['pessoas', 'Pessoas', 'pessoas'],
      ['cargos', 'Cargos', 'escudo'],
      ['sso', 'Login e SSO', 'cadeado'],
      ['historico', 'Histórico de mudanças', 'desfazer'],
      ['auditoria', 'Auditoria', 'historico'],
      ['workspace', 'Workspace', 'grade'],
    ],
  },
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

/** Seções que pedem uma permissão para aparecer. */
const PRECISA: Record<string, Permissao> = {
  uso: 'custos.ver',
  auditoria: 'auditoria.ver',
  contas: 'chaves.ia',
}

export function Ajustes({ secao, raiz = false }: { secao: string; raiz?: boolean }) {
  const ws = useEstado((e) => e.ws) as string
  const perms = useEstado((e) => e.painel?.permissoes) ?? []
  const pode = (k: string) => !PRECISA[k] || perms.includes(PRECISA[k] as Permissao)
  return (
    <PaginaComNav
      titulo="Configurações"
      atual={secao}
      raiz={raiz}
      ir={(k) => vai(`/w/${ws}/ajustes/${k}`)}
      voltar={() => vai(`/w/${ws}/ajustes`)}
      grupos={[
        // no app de computador: a seção do próprio computador
        ...GRUPOS,
        ...(ponteDoApp()
          ? [
              {
                titulo: 'Este computador',
                itens: [['computador', 'Este computador', 'computador']] as [string, string, string][],
              },
            ]
          : []),
      ].map((g) => ({
        ...(g.titulo ? { titulo: g.titulo } : {}),
        itens: g.itens.filter(([k]) => pode(k)).map(([k, t, i]) => ({ chave: k, rotulo: t, icone: i })),
      }))}
    >
      <div className="ajustes-conteudo">
        {secao === 'conta' && <ContaSecao />}
        {secao === 'notificacoes' && <NotificacoesSecao />}
        {secao === 'claude' && <ClaudeSecao />}
        {secao === 'geral' && <Geral />}
        {secao === 'autonomia' && <AutonomiaSecao />}
        {secao === 'provedores' && <ProvedoresSecao />}
        {secao === 'contas' && pode('contas') && <ContasIaSecao />}
        {secao === 'apps' && <AppsSecao />}
        {secao === 'maquinas' && <MaquinasSecao />}
        {secao === 'cofre' && <CofreSecao />}
        {secao === 'uso' && pode('uso') && <Uso />}
        {secao === 'pessoas' && <PessoasSecao />}
        {secao === 'cargos' && <CargosSecao />}
        {secao === 'sso' && <SsoSecao />}
        {secao === 'historico' && <HistoricoSecao />}
        {secao === 'auditoria' && pode('auditoria') && <Auditoria />}
        {secao === 'workspace' && <WorkspaceSecao />}
        {secao === 'computador' && <ComputadorSecao />}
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
      </header>
      {erro && <p className="erro-texto">{erro}</p>}
      <section className="grupo-ajustes">
        <h3>Identidade</h3>
        <div className="lista-ajustes">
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
            <Escolha
              rotulo="Fuso horário"
              desativado={!pode}
              valor={ws.ajustes.fuso}
              opcoes={[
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
              ].map((f) => ({ valor: f, rotulo: NOME_FUSO[f] ?? f }))}
              muda={(f) => ajusta({ ajustes: { fuso: f } })}
            />
          </Linha>
        </div>
      </section>
      <section className="grupo-ajustes">
        <h3>Agentes</h3>
        <div className="lista-ajustes">
          <Linha titulo="Autonomia" texto="Quanto os agentes fazem sozinhos e o que pede o seu ok.">
            <button type="button" className="link-botao" onClick={() => vai(`/w/${ws.id}/ajustes/autonomia`)}>
              {nomeModo(ws.ajustes.autonomia.modo)} · {ws.ajustes.autonomia.regras.length} regras
              <Icone nome="direita" tamanho={13} />
            </button>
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
      <div className="lista-ajustes">
        <Linha titulo="Cérebro padrão" texto="O que um agente novo já traz. Cada um pode trocar depois.">
          <span className="linha">
            <Escolha
              rotulo="Provedor padrão"
              desativado={!pode}
              valor={atual?.provedor ?? ''}
              opcoes={[
                { valor: '', rotulo: 'O melhor disponível' },
                ...painel.provedores
                  .filter((x) => x.id !== 'demo')
                  .map((x) => ({ valor: x.id, rotulo: x.nome })),
              ]}
              muda={(v) => muda(v, modelosDe(v)[0] ?? '')}
            />
            {atual && modelosDe(atual.provedor).length > 1 && (
              <Escolha
                rotulo="Modelo padrão"
                desativado={!pode}
                valor={atual.modelo}
                opcoes={modelosDe(atual.provedor).map((m) => ({
                  valor: m,
                  rotulo: nomeDoModelo(atual.provedor, m),
                }))}
                muda={(m) => muda(atual.provedor, m)}
              />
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
      </header>
      <p className="discreto pequeno margem-baixo">
        Quem pensa pelos agentes. Os locais rodam na sua máquina, sem nuvem.
      </p>
      <CerebroPadrao provedores={p} />
      <section className="grupo-ajustes">
        <h3>Na sua máquina</h3>
        <div className="lista-ajustes">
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
        <div className="lista-ajustes">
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

export function Uso() {
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const precos = painel?.workspace.ajustes.precos ?? {}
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
    return a ? custo(a.provedor, a.modelo, entrada, saida, precos) : null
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
        <span className="linha">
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
          <Botao
            pequeno
            tipo="fantasma"
            icone="download"
            disabled={!diario.length}
            onClick={() =>
              baixaCsv(`uso-${dias}-dias.csv`, [
                ['dia', 'agente', 'execucoes', 'tokens_entrada', 'tokens_saida', 'custo_usd'],
                ...diario.map((d) => {
                  const c = custoDe(d.agenteId, d.entrada, d.saida)
                  return [
                    d.dia,
                    agenteDe(d.agenteId)?.nome ?? d.agenteId,
                    d.execucoes,
                    d.entrada,
                    d.saida,
                    c === null ? '' : c.toFixed(4),
                  ]
                }),
              ])
            }
          >
            CSV
          </Botao>
        </span>
      </header>
      <TetoDoMes />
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
      <div className="lista-ajustes">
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
                  {a && (
                    <Broto
                      cor={a.cor}
                      agenteId={a.id}
                      estado={a.estado}
                      expressao={a.expressao}
                      tamanho={36}
                    />
                  )}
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
      <PrecosProprios />
      <p className="discreto pequeno">
        Estimativa pelo preço de tabela por milhão de tokens e pelo cérebro atual de cada agente. Ollama e a
        demonstração rodam no seu computador e custam zero. A conta real é a do seu provedor.
      </p>
    </>
  )
}

/** Baixa linhas como CSV (separado por vírgula, com aspas quando precisa). */
export function baixaCsv(nome: string, linhas: (string | number)[][]) {
  const txt = linhas
    .map((l) =>
      l.map((v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v))).join(','),
    )
    .join('\n')
  const url = URL.createObjectURL(new Blob([`\ufeff${txt}`], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = nome
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** O teto do mês do time: passou, os agentes param até alguém aumentar. */
function TetoDoMes() {
  const painel = useEstado((e) => e.painel)
  const [valor, setValor] = useState(
    painel?.workspace.ajustes.tetoMensal ? String(painel.workspace.ajustes.tetoMensal) : '',
  )
  const [gasto, setGasto] = useState<number | null>(null)
  const ws = painel?.workspace
  useEffect(() => {
    if (!ws) return
    const inicio = new Date()
    inicio.setDate(1)
    const dias = Math.max(1, Math.ceil((Date.now() - inicio.setHours(0, 0, 0, 0)) / 86_400_000))
    api
      .uso(ws.id, dias)
      .then((u) =>
        setGasto(
          u.reduce((s, x) => {
            const a = painel?.agentes.find((y) => y.id === x.agenteId)
            return s + (a ? (custo(a.provedor, a.modelo, x.entrada, x.saida, ws.ajustes.precos) ?? 0) : 0)
          }, 0),
        ),
      )
      .catch(() => {})
  }, [ws, painel?.agentes])
  if (!painel || !ws) return null
  const teto = ws.ajustes.tetoMensal
  const pode = painel.cargo !== 'membro'
  const n = Number(valor.replace(',', '.'))
  const valido = valor === '' || (Number.isFinite(n) && n > 0)
  const mudou = valor === '' ? teto !== null : n !== teto
  const parte = teto && gasto !== null ? Math.min(100, (gasto / teto) * 100) : 0
  return (
    <section className="cartao teto-mes">
      <div className="linha">
        <span className="item-textos">
          <span className="item-nome">Teto do mês</span>
          <span className="item-sub">
            {gasto === null ? '…' : `US$ ${gasto.toFixed(2)} gastos neste mês`}
            {teto ? ` de US$ ${teto.toFixed(2)}` : ' · sem teto'}
          </span>
        </span>
        <span className="espaco" />
        <form
          className="linha"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!valido) return
            await api.ajusta(ws.id, { ajustes: { tetoMensal: valor === '' ? null : n } })
            await recarrega()
          }}
        >
          <span className="prefixo-campo">US$</span>
          <input
            inputMode="decimal"
            value={valor}
            disabled={!pode}
            onChange={(e) => setValor(e.target.value)}
            placeholder="sem teto"
            aria-label="Teto do mês em dólares"
            aria-invalid={!valido}
            className="campo-curto"
          />
          {mudou && pode && (
            <Botao pequeno type="submit" disabled={!valido}>
              Salvar
            </Botao>
          )}
        </form>
      </div>
      {teto ? (
        <div className={`barra-uso ${parte >= 90 ? 'quase' : ''}`} aria-hidden="true">
          <span style={{ width: `${parte}%` }} />
        </div>
      ) : null}
      <p className="discreto pequeno">
        Ao chegar no teto, os agentes param e avisam. Cada agente pode ter o próprio limite no perfil.
      </p>
    </section>
  )
}

/** Preço por milhão de tokens dos modelos que o broto.chat não conhece. */
function PrecosProprios() {
  const painel = useEstado((e) => e.painel)
  const [edita, setEdita] = useState<Record<string, { entrada: string; saida: string }>>({})
  if (!painel) return null
  const ws = painel.workspace
  const precos = ws.ajustes.precos
  const modelos = [
    ...new Set(painel.agentes.filter((a) => !temPreco(a.provedor, a.modelo)).map((a) => a.modelo)),
  ]
  if (!modelos.length) return null
  const pode = painel.cargo !== 'membro'
  return (
    <section className="grupo-ajustes">
      <h3>Preço dos modelos sem tabela</h3>
      <div className="lista-ajustes">
        {modelos.map((m) => {
          const atual = precos[m]
          const e = edita[m] ?? {
            entrada: atual ? String(atual.entrada) : '',
            saida: atual ? String(atual.saida) : '',
          }
          const num = (v: string) => Number(v.replace(',', '.'))
          const ok = e.entrada !== '' && e.saida !== '' && num(e.entrada) >= 0 && num(e.saida) >= 0
          return (
            <form
              key={m}
              className="linha-ajuste"
              onSubmit={async (ev) => {
                ev.preventDefault()
                if (!ok) return
                await api.ajusta(ws.id, {
                  ajustes: { precos: { ...precos, [m]: { entrada: num(e.entrada), saida: num(e.saida) } } },
                })
                await recarrega()
                setEdita(({ [m]: _, ...resto }) => resto)
              }}
            >
              <div className="item-textos">
                <span className="item-nome">{m}</span>
                <span className="item-sub">US$ por milhão de tokens (entrada / saída)</span>
              </div>
              <input
                inputMode="decimal"
                className="campo-curto"
                value={e.entrada}
                disabled={!pode}
                placeholder="entrada"
                aria-label={`Preço de entrada de ${m}`}
                onChange={(x) => setEdita((d) => ({ ...d, [m]: { ...e, entrada: x.target.value } }))}
              />
              <input
                inputMode="decimal"
                className="campo-curto"
                value={e.saida}
                disabled={!pode}
                placeholder="saída"
                aria-label={`Preço de saída de ${m}`}
                onChange={(x) => setEdita((d) => ({ ...d, [m]: { ...e, saida: x.target.value } }))}
              />
              {edita[m] && pode && (
                <Botao pequeno type="submit" disabled={!ok}>
                  Salvar
                </Botao>
              )}
            </form>
          )
        })}
      </div>
    </section>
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
  const [periodo, setPeriodo] = useState('30')
  const [ator, setAtor] = useState('')
  useEffect(() => {
    const desde = periodo === 'tudo' ? undefined : Date.now() - Number(periodo) * 86_400_000
    api
      .auditoria(ws, { ...(desde ? { desde } : {}), ...(ator ? { ator } : {}) })
      .then(setEventos)
      .catch(() => {})
  }, [ws, periodo, ator])
  const g = GRUPOS_AUDITORIA.find((x) => x.chave === grupo)
  const lista = eventos.filter((e) => !g?.prefixos.length || g.prefixos.some((p) => e.tipo.startsWith(p)))
  const autor = (e: Evento) => {
    if (e.atorTipo === 'agente') {
      const a = painel?.agentes.find((x) => x.id === e.atorId)
      return a ? (
        <Broto cor={a.cor} agenteId={a.id} estado={a.estado} expressao={a.expressao} tamanho={28} />
      ) : (
        <span className="avatar-pessoa pequeno">?</span>
      )
    }
    const m = painel?.membros.find((x) => x.id === e.atorId)
    return m ? <AvatarPessoa nome={m.nome} tamanho={28} /> : <span className="avatar-pessoa pequeno">·</span>
  }
  const nome = (e: Evento) =>
    e.atorTipo === 'agente'
      ? painel?.agentes.find((a) => a.id === e.atorId)?.nome
      : painel?.membros.find((m) => m.id === e.atorId)?.nome
  return (
    <>
      <header className="ajustes-topo">
        <h2>Auditoria</h2>
        <Botao
          pequeno
          tipo="fantasma"
          icone="download"
          disabled={!lista.length}
          onClick={() =>
            baixaCsv('auditoria.csv', [
              ['quando', 'quem', 'tipo', 'o_que'],
              ...lista.map((e) => [
                new Date(e.criadoEm).toISOString(),
                nome(e) ?? 'Sistema',
                e.tipo,
                e.resumo,
              ]),
            ])
          }
        >
          CSV
        </Botao>
      </header>
      <div className="linha filtros-linha margem-baixo">
        <Escolha
          rotulo="Período"
          tamanho="p"
          valor={periodo}
          opcoes={[
            { valor: '1', rotulo: 'Últimas 24 horas' },
            { valor: '7', rotulo: 'Últimos 7 dias' },
            { valor: '30', rotulo: 'Últimos 30 dias' },
            { valor: '90', rotulo: 'Últimos 90 dias' },
            { valor: 'tudo', rotulo: 'Desde o começo' },
          ]}
          muda={setPeriodo}
        />
        <Escolha
          rotulo="Quem"
          tamanho="p"
          valor={ator}
          opcoes={[
            { valor: '', rotulo: 'Todo mundo' },
            ...(painel?.membros ?? []).map((m) => ({
              valor: m.id,
              rotulo: m.nome,
              grupo: 'Pessoas',
              marca: <AvatarPessoa nome={m.nome} tamanho={20} />,
            })),
            ...(painel?.agentes ?? []).map((a) => ({ ...opcaoAgente(a), grupo: 'Agentes' })),
          ]}
          muda={setAtor}
        />
      </div>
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
      <div className="lista-ajustes">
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

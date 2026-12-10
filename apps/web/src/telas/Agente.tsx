import {
  type Acesso,
  type Agente as Ag,
  acessoEfetivo,
  CORES_BROTO,
  type Execucao,
  type Memoria,
  nomeModo,
  type Provedor,
} from '@broto/tipos'
import { useEffect, useState } from 'react'
import { type Arquivo, api, type Provedores, type RotinaD } from '../api'
import { vai } from '../rota'
import { ouveAvisos, recarrega, useEstado } from '../store'
import { camadasDoAgente, Efeito, EscolheModo, heranca, Regras, Temporario } from '../ui/Autonomia'
import { Broto, EscolheExpressao, reage } from '../ui/Broto'
import { baixa } from '../ui/baixar'
import { Botao, Campo, duracao, ESTADO_INFO, Etiqueta, quando, Segmentado, Vazio } from '../ui/base'
import { DetalheExecucao } from '../ui/DetalheExecucao'
import { Escolha } from '../ui/Escolha'
import { Icone } from '../ui/Icone'
import { nomeDoModelo } from '../ui/Modelo'
import { Texto } from '../ui/Texto'
import { IconeApp } from './Apps'
import { ComQuem } from './equipe/ComQuem'
import { gerencio } from './equipe/comum'
import { NovaRotina } from './Trabalho'

const ABAS: [string, string][] = [
  ['visao', 'Visão geral'],
  ['instrucoes', 'Instruções'],
  ['memoria', 'Memória'],
  ['acesso', 'Acesso'],
  ['cerebro', 'Cérebro'],
  ['computador', 'Computador'],
  ['rotinas', 'Rotinas'],
]

const ESTADO_EXEC: Record<
  Execucao['estado'],
  { papel: 'ao-vivo' | 'atencao' | 'pronto' | 'erro' | 'neutro'; texto: string }
> = {
  na_fila: { papel: 'neutro', texto: 'na fila' },
  rodando: { papel: 'ao-vivo', texto: 'trabalhando' },
  esperando: { papel: 'atencao', texto: 'esperando você' },
  pronta: { papel: 'neutro', texto: 'pronta' },
  falhou: { papel: 'erro', texto: 'falhou' },
  parada: { papel: 'neutro', texto: 'parada' },
}

export function Agente({ id, aba }: { id: string; aba: string }) {
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const agente = painel?.agentes.find((a) => a.id === id)
  const [execucoes, setExecucoes] = useState<Execucao[]>([])
  const [rotinas, setRotinas] = useState<RotinaD[]>([])
  const [uso, setUso] = useState({ execucoes: 0, entrada: 0, saida: 0 })
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const [menu, setMenu] = useState(false)
  const [confirmaArquivo, setConfirmaArquivo] = useState(false)

  useEffect(() => {
    const carrega = () =>
      api.agente(ws, id).then((d) => {
        setExecucoes(d.execucoes)
        setRotinas(d.rotinas)
        setUso(d.uso)
      })
    carrega().catch(() => {})
    return ouveAvisos((a) => {
      if (
        (a.tipo === 'execucao' && a.execucao.agenteId === id) ||
        (a.tipo === 'rotina' && a.rotina.agenteId === id)
      )
        carrega().catch(() => {})
    })
  }, [ws, id])

  if (!painel) return null
  if (!agente)
    return (
      <div className="pagina">
        <Vazio titulo="Agente não encontrado" texto="Ele pode ter sido arquivado." />
      </div>
    )

  const conversar = async () => {
    const c = painel.conversas.find((x) => x.agenteId === agente.id) ?? (await api.conversaCom(ws, agente.id))
    vai(`/w/${ws}/c/${c.id}`)
  }
  const info = ESTADO_INFO[agente.estado]

  return (
    <div className="pagina perfil">
      <header className="perfil-topo">
        <Broto
          cor={agente.cor}
          estado={agente.estado}
          expressao={agente.expressao}
          agenteId={agente.id}
          tamanho={112}
          seguir
          interativo
        />
        <div className="perfil-textos">
          <h1>{agente.nome}</h1>
          <p>
            {agente.funcao || 'Agente'} ·{' '}
            {agente.pausado ? (
              <span className="discreto">pausado</span>
            ) : (
              <span className={`papel-texto-${info.papel}`}>{info.texto}</span>
            )}
            {!agente.pausado && agente.estado !== 'parado' && agente.estado !== 'dormindo' && (
              <span className="discreto"> há {duracao(agente.estadoDesde)}</span>
            )}
          </p>
        </div>
        <span className="espaco" />
        <Botao icone="conversa" pequeno onClick={conversar}>
          Conversar
        </Botao>
        <div className="menu-ancora">
          <button
            type="button"
            className="botao-icone botao-icone-borda"
            aria-label="Mais ações"
            onClick={() => {
              setMenu((v) => !v)
              setConfirmaArquivo(false)
            }}
          >
            <Icone nome="pontos" tamanho={17} />
          </button>
          {menu && (
            <div className="menu">
              <button
                type="button"
                onClick={async () => {
                  setMenu(false)
                  await api.mudaAgente(ws, agente.id, { pausado: !agente.pausado })
                }}
              >
                <Icone nome={agente.pausado ? 'play' : 'pausa'} tamanho={15} />{' '}
                {agente.pausado ? `Voltar a ligar ${agente.nome}` : `Pausar ${agente.nome}`}
              </button>
              <button
                type="button"
                onClick={async () => {
                  setMenu(false)
                  const d = await api.duplica(ws, agente.id)
                  vai(`/w/${ws}/a/${d.agente.id}`)
                }}
              >
                <Icone nome="duplicar" tamanho={15} /> Duplicar
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenu(false)
                  exportaAgente(agente)
                }}
              >
                <Icone nome="download" tamanho={15} /> Exportar (.json)
              </button>
              {gerencio(painel, eu, agente) && (
                <button
                  type="button"
                  className="perigo"
                  onClick={async () => {
                    // dois cliques: o primeiro pede confirmação no próprio menu
                    if (!confirmaArquivo) {
                      setConfirmaArquivo(true)
                      return
                    }
                    setMenu(false)
                    await api.arquiva(ws, agente.id)
                    vai(`/w/${ws}`)
                  }}
                >
                  <Icone nome="lixo" tamanho={15} />{' '}
                  {confirmaArquivo ? `Sim, arquivar (ele para de trabalhar)` : `Arquivar ${agente.nome}`}
                </button>
              )}
            </div>
          )}
        </div>
      </header>
      <nav className="abas-pagina" aria-label="Seções do agente">
        {ABAS.map(([k, t]) => (
          <button
            key={k}
            type="button"
            className={aba === k ? 'sel' : ''}
            aria-current={aba === k ? 'page' : undefined}
            onClick={() => vai(`/w/${ws}/a/${id}/${k}`)}
          >
            {t}
          </button>
        ))}
      </nav>
      {agente.pausado && (
        <p className="aviso-faixa">
          <Icone nome="pausa" tamanho={15} /> {agente.nome} está pausado: não responde nem roda rotinas.
          <button
            type="button"
            className="link-botao"
            onClick={() => api.mudaAgente(ws, agente.id, { pausado: false })}
          >
            Voltar a ligar
          </button>
        </p>
      )}
      {aba === 'visao' && <Visao agente={agente} execucoes={execucoes} uso={uso} />}
      {aba === 'instrucoes' && <Instrucoes agente={agente} />}
      {aba === 'memoria' && <MemoriaAba agente={agente} />}
      {aba === 'acesso' && <AcessoAba agente={agente} />}
      {aba === 'cerebro' && <Cerebro agente={agente} />}
      {aba === 'computador' && <Computador agente={agente} />}
      {aba === 'rotinas' && <RotinasDoAgente agente={agente} rotinas={rotinas} />}
    </div>
  )
}

function Visao({
  agente,
  execucoes,
  uso,
}: {
  agente: Ag
  execucoes: Execucao[]
  uso: { execucoes: number; entrada: number; saida: number }
}) {
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const [detalhe, setDetalhe] = useState<string | null>(null)
  if (!painel) return null
  return (
    <div className="perfil-grade">
      {detalhe && <DetalheExecucao id={detalhe} fecha={() => setDetalhe(null)} />}
      <div className="coluna">
        <section className="cartao">
          <div className="cartao-topo">
            <h2>O que {agente.nome} faz</h2>
            <button
              type="button"
              className="link-botao pequeno"
              onClick={() => vai(`/w/${ws}/a/${agente.id}/instrucoes`)}
            >
              Editar
            </button>
          </div>
          {agente.instrucoes ? (
            <Texto texto={agente.instrucoes.slice(0, 600)} />
          ) : (
            <p className="discreto">Sem instruções ainda.</p>
          )}
        </section>
        <section className="cartao">
          <h2>Trabalho recente</h2>
          {execucoes.length === 0 ? (
            <p className="discreto">Nada ainda.</p>
          ) : (
            <ul className="lista-execucoes">
              {execucoes.map((e) => (
                <li key={e.id}>
                  <Etiqueta papel={ESTADO_EXEC[e.estado].papel}>{ESTADO_EXEC[e.estado].texto}</Etiqueta>
                  <span className="item-textos">
                    <span className="item-nome">{e.titulo}</span>
                    <span className="item-sub">
                      {quando(e.criadoEm)}
                      {e.passos.length
                        ? ` · ${e.passos.length} ${e.passos.length === 1 ? 'passo' : 'passos'}`
                        : ''}
                      {e.erro ? ` · ${e.erro}` : ''}
                    </span>
                  </span>
                  <button type="button" className="link-botao pequeno" onClick={() => setDetalhe(e.id)}>
                    Detalhes
                  </button>
                  {e.conversaId && (
                    <button
                      type="button"
                      className="link-botao pequeno"
                      onClick={() => vai(`/w/${ws}/c/${e.conversaId}`)}
                    >
                      Ver
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <div className="coluna">
        <section className="cartao">
          <div className="cartao-topo">
            <h2>Com quem</h2>
            <button
              type="button"
              className="link-botao pequeno"
              onClick={() => vai(`/w/${ws}/equipe/organograma`)}
            >
              Ver no organograma
            </button>
          </div>
          <ComQuem agente={agente} />
        </section>
        <section className="cartao">
          <h2>Esta semana</h2>
          <p className="numero-grande">{uso.execucoes}</p>
          <p className="discreto">execuções · {(uso.entrada + uso.saida).toLocaleString('pt-BR')} tokens</p>
        </section>
        <section className="cartao">
          <h2>Acesso</h2>
          <p className="discreto">
            {
              painel.grupos.filter(
                (g) => acessoEfetivo(agente, g.id, painel.workspace.ajustes.principalId) !== 'nenhum',
              ).length
            }{' '}
            de {painel.grupos.length} ferramentas
            {(() => {
              const n = Object.entries(agente.acessos).filter(
                ([k, v]) => k.startsWith('app:') && v !== 'nenhum',
              ).length
              return n ? ` · ${n} ${n === 1 ? 'app' : 'apps'}` : ''
            })()}
            {agente.sitesLiberados ? ` · ${agente.sitesLiberados.length} sites liberados` : ''}
          </p>
          <button
            type="button"
            className="link-botao pequeno"
            onClick={() => vai(`/w/${ws}/a/${agente.id}/acesso`)}
          >
            Ver e mudar
          </button>
        </section>
      </div>
    </div>
  )
}

/** Baixa o agente como JSON (para importar em outro workspace, em Novo agente). */
export function exportaAgente(a: Ag) {
  const dados = {
    formato: 'broto.chat/agente/1',
    nome: a.nome,
    funcao: a.funcao,
    cor: a.cor,
    expressao: a.expressao,
    instrucoes: a.instrucoes,
    provedor: a.provedor,
    modelo: a.modelo,
    esforco: a.esforco,
    reserva: a.reserva,
    acessos: Object.fromEntries(Object.entries(a.acessos).filter(([k]) => !k.startsWith('app:'))),
    sitesLiberados: a.sitesLiberados,
    limiteMensal: a.limiteMensal,
  }
  baixa(`${a.nome.toLowerCase().replace(/[^\p{L}\d]+/gu, '-')}.broto.json`, JSON.stringify(dados, null, 2))
}

function Salvar({ salvando, salvo, erro }: { salvando: boolean; salvo: boolean; erro: string }) {
  if (erro) return <span className="erro-texto">{erro}</span>
  if (salvando) return <span className="discreto">Salvando…</span>
  if (salvo) return <span className="papel-texto-pronto">Salvo</span>
  return null
}

function useSalva(agente: Ag) {
  const ws = useEstado((e) => e.ws) as string
  const [salvando, setSalvando] = useState(false)
  const [salvo, setSalvo] = useState(false)
  const [erro, setErro] = useState('')
  const salva = async (d: Partial<Ag>) => {
    setSalvando(true)
    setErro('')
    setSalvo(false)
    try {
      await api.mudaAgente(ws, agente.id, d)
      setSalvo(true)
      setTimeout(() => setSalvo(false), 2000)
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setSalvando(false)
    }
  }
  return { salva, estado: { salvando, salvo, erro } }
}

export function Instrucoes({ agente }: { agente: Ag }) {
  const [texto, setTexto] = useState(agente.instrucoes)
  const [nome, setNome] = useState(agente.nome)
  const [funcao, setFuncao] = useState(agente.funcao)
  const [cor, setCor] = useState(agente.cor)
  const [expressao, setExpressao] = useState(agente.expressao)
  const { salva, estado } = useSalva(agente)
  const mudou =
    texto !== agente.instrucoes ||
    nome !== agente.nome ||
    funcao !== agente.funcao ||
    cor !== agente.cor ||
    expressao !== agente.expressao
  const atalhos = [
    ['O que fazer', '\n\nO QUE FAZER\n- '],
    ['O que evitar', '\n\nO QUE EVITAR\n- '],
    ['A quem pedir ajuda', '\n\nQUANDO TRAVAR\n- Pergunte a '],
  ]
  return (
    <div className="perfil-grade">
      <section className="cartao coluna-larga">
        <h2>Como {agente.nome} trabalha</h2>
        <textarea
          className="instrucoes"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          rows={16}
          aria-label="Instruções"
        />
        <div className="linha">
          <span className="discreto">{texto.length.toLocaleString('pt-BR')} caracteres</span>
          <span className="espaco" />
          <Salvar {...estado} />
          <Botao
            tipo="principal"
            pequeno
            disabled={!mudou || estado.salvando}
            onClick={() => salva({ instrucoes: texto, nome, funcao, cor, expressao })}
          >
            Salvar
          </Botao>
        </div>
      </section>
      <div className="coluna">
        <section className="cartao">
          <h2>Acrescentar</h2>
          {atalhos.map(([t, s]) => (
            <button key={t} type="button" className="linha-config" onClick={() => setTexto((x) => x + s)}>
              <Icone nome="mais" tamanho={15} />
              <span>{t}</span>
            </button>
          ))}
        </section>
        <Versoes agente={agente} usa={setTexto} />
        <section className="cartao">
          <h2>Identidade</h2>
          <Campo rotulo="Nome">
            <input value={nome} onChange={(e) => setNome(e.target.value)} />
          </Campo>
          <Campo rotulo="Função">
            <input value={funcao} onChange={(e) => setFuncao(e.target.value)} />
          </Campo>
          <fieldset className="cores" aria-label="Cor do Broto">
            {CORES_BROTO.map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={cor === c}
                aria-label={c}
                className={cor === c ? 'sel' : ''}
                onClick={() => {
                  setCor(c)
                  reage(agente.id, 'swirl')
                }}
              >
                <Broto cor={c} tamanho={26} />
              </button>
            ))}
          </fieldset>
          <p className="campo-rotulo">Personalidade</p>
          <EscolheExpressao
            cor={cor}
            valor={expressao}
            muda={(e) => {
              setExpressao(e)
              reage(agente.id, e)
            }}
          />
        </section>
      </div>
    </div>
  )
}

export function AcessoAba({ agente }: { agente: Ag }) {
  const grupos = useEstado((e) => e.painel?.grupos)
  const principalId = useEstado((e) => e.painel?.workspace.ajustes.principalId ?? null)
  const conexoes = useEstado((e) => e.painel?.conexoes) ?? []
  const { salva, estado } = useSalva(agente)
  return (
    <div className="perfil-grade">
      <section className="cartao coluna-larga">
        <div className="cartao-topo">
          <h2>Ferramentas</h2>
          <Salvar {...estado} />
        </div>
        <ul className="lista-acessos">
          {grupos?.map((g) => (
            <li key={g.id}>
              <span className="item-textos">
                <span className="item-nome">{g.nome}</span>
                <span className="item-sub">{g.descricao}</span>
                {g.id === 'comandos' &&
                  agente.acessos.comandos === 'escrever' &&
                  !agente.sempreAprovado.includes('rodar_comando') && (
                    <span className="papel-texto-risco item-sub">
                      <Icone nome="cadeado" tamanho={12} className="inline" /> Cada comando pede aprovação
                    </span>
                  )}
              </span>
              <Segmentado<Acesso>
                rotulo={`Acesso a ${g.nome}`}
                valor={acessoEfetivo(agente, g.id, principalId)}
                opcoes={[
                  { valor: 'nenhum', texto: 'Sem acesso' },
                  { valor: 'ler', texto: 'Ler' },
                  { valor: 'escrever', texto: 'Ler e escrever' },
                ]}
                muda={(v) => salva({ acessos: { ...agente.acessos, [g.id]: v } })}
              />
            </li>
          ))}
        </ul>
        <div className="cartao-topo">
          <h2>Apps</h2>
          <button
            type="button"
            className="link-botao pequeno"
            onClick={() => vai(`/w/${agente.workspaceId}/ajustes/apps`)}
          >
            Conectar app
          </button>
        </div>
        {conexoes.length === 0 ? (
          <p className="discreto">
            Nenhum app conectado ainda. Conecte GitHub, Slack, Notion e outros em Configurações › Apps.
          </p>
        ) : (
          <ul className="lista-acessos">
            {conexoes.map((c) => (
              <li key={c.id}>
                <IconeApp app={c.app} nome={c.nome} tamanho={30} />
                <span className="item-textos">
                  <span className="item-nome">{c.nome}</span>
                  <span className="item-sub">
                    {c.ferramentas.filter((f) => f.soLeitura).length} de leitura ·{' '}
                    {c.ferramentas.filter((f) => !f.soLeitura).length} que mudam algo (pedem ok)
                    {c.estado !== 'ligada'
                      ? ` · ${c.estado === 'desligada' ? 'desligado' : 'precisa de atenção'}`
                      : ''}
                  </span>
                </span>
                <Segmentado<Acesso>
                  rotulo={`Acesso ao ${c.nome}`}
                  valor={agente.acessos[`app:${c.id}`] ?? 'nenhum'}
                  opcoes={[
                    { valor: 'nenhum', texto: 'Sem acesso' },
                    { valor: 'ler', texto: 'Ler' },
                    { valor: 'escrever', texto: 'Ler e mudar' },
                  ]}
                  muda={(v) => salva({ acessos: { ...agente.acessos, [`app:${c.id}`]: v } })}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
      <AutonomiaAgente agente={agente} />
      <div className="coluna">
        <SitesLiberados agente={agente} />
        <section className="cartao">
          <h2>Aprovado sempre</h2>
          {agente.sempreAprovado.length === 0 ? (
            <p className="discreto">Nada. Use “Aprovar sempre” num cartão de aprovação.</p>
          ) : (
            <ul className="lista-simples">
              {agente.sempreAprovado.map((f) => (
                <li key={f}>
                  <Icone nome="ok" tamanho={15} className="papel-texto-pronto" />
                  <code>{f}</code>
                  <span className="espaco" />
                  <button
                    type="button"
                    className="botao-icone"
                    aria-label={`Voltar a pedir aprovação para ${f}`}
                    onClick={() => salva({ sempreAprovado: agente.sempreAprovado.filter((x) => x !== f) })}
                  >
                    <Icone nome="x" tamanho={15} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}

export function Cerebro({ agente }: { agente: Ag }) {
  const ws = useEstado((e) => e.ws) as string
  const provedores = useEstado((e) => e.painel?.provedores)
  const [prov, setProv] = useState<Provedores | null>(null)
  const { salva, estado } = useSalva(agente)
  useEffect(() => {
    api
      .provedores(ws)
      .then(setProv)
      .catch(() => {})
  }, [ws])
  const status = (p: Provedor) => {
    if (!prov) return ''
    if (p === 'ollama')
      return prov.ollama.ligado
        ? `ligado · ${prov.ollama.modelos.length} modelos`
        : 'não encontrado nesta máquina'
    if (p === 'claude-code') return prov.claudeCode.instalado ? 'instalado' : 'não instalado'
    if (p === 'anthropic')
      return prov.segredos.some((s) => s.nome === 'ANTHROPIC_API_KEY' && (s.guardado || s.noAmbiente))
        ? 'chave cadastrada'
        : 'falta a chave'
    if (p === 'openai')
      return prov.segredos.some((s) => s.nome === 'OPENAI_API_KEY' && (s.guardado || s.noAmbiente))
        ? 'chave cadastrada'
        : 'falta a chave'
    return 'responde por palavras-chave, sem IA'
  }
  const modelos = (p: Provedor) =>
    p === 'ollama' && prov?.ollama.modelos.length
      ? prov.ollama.modelos
      : (provedores?.find((x) => x.id === p)?.modelos ?? [])
  return (
    <div className="perfil-grade">
      <section className="cartao coluna-larga">
        <div className="cartao-topo">
          <h2>Quem pensa por {agente.nome}</h2>
          <Salvar {...estado} />
        </div>
        <ul className="lista-provedores">
          {provedores?.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                aria-pressed={agente.provedor === p.id}
                className={agente.provedor === p.id ? 'sel' : ''}
                onClick={() => salva({ provedor: p.id, modelo: modelos(p.id)[0] ?? p.modelos[0] ?? '' })}
              >
                <Icone nome={p.local ? 'computador' : 'ia'} tamanho={18} />
                <span className="item-textos">
                  <span className="item-nome">
                    {p.nome} {p.local && <Etiqueta papel="pronto">local</Etiqueta>}
                  </span>
                  <span className="item-sub">{status(p.id)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <div className="coluna">
        <section className="cartao">
          <h2>Modelo</h2>
          <Escolha
            rotulo="Modelo"
            cheia
            valor={agente.modelo}
            opcoes={[...new Set([agente.modelo, ...modelos(agente.provedor)])].map((m) => ({
              valor: m,
              rotulo: nomeDoModelo(agente.provedor, m),
              sub: m,
            }))}
            muda={(m) => salva({ modelo: m })}
          />
          <p className="campo-rotulo">Esforço</p>
          <Segmentado
            rotulo="Esforço"
            valor={agente.esforco}
            opcoes={[
              { valor: 'baixo', texto: 'Baixo' },
              { valor: 'medio', texto: 'Médio' },
              { valor: 'alto', texto: 'Alto' },
            ]}
            muda={(v) => salva({ esforco: v })}
          />
        </section>
        <section className="cartao">
          <h2>Cérebro de reserva</h2>
          <p className="discreto">
            Se o principal falhar (sem chave, fora do ar, sem internet), {agente.nome} troca para este e avisa
            nos passos.
          </p>
          <Escolha
            rotulo="Cérebro de reserva"
            cheia
            valor={agente.reserva ? `${agente.reserva.provedor}|${agente.reserva.modelo}` : ''}
            opcoes={[
              { valor: '', rotulo: 'Sem reserva' },
              ...(provedores ?? []).flatMap((p) =>
                modelos(p.id)
                  .filter((m) => !(p.id === agente.provedor && m === agente.modelo))
                  .map((m) => ({ valor: `${p.id}|${m}`, rotulo: nomeDoModelo(p.id, m), grupo: p.nome })),
              ),
            ]}
            muda={(v) => {
              const [p, m] = v.split('|')
              salva({ reserva: p && m ? { provedor: p as Provedor, modelo: m } : null })
            }}
          />
        </section>
        <LimiteDeGasto agente={agente} />
        <Principal agente={agente} />
      </div>
    </div>
  )
}

/** As instruções de antes: ver e trazer de volta para o editor (salvar é com o botão). */
function Versoes({ agente, usa }: { agente: Ag; usa: (t: string) => void }) {
  const ws = useEstado((e) => e.ws) as string
  const [lista, setLista] = useState<{ em: number; por: string; instrucoes: string }[] | null>(null)
  const [aberta, setAberta] = useState<number | null>(null)
  // biome-ignore lint/correctness/useExhaustiveDependencies: recarrega quando as instruções mudam
  useEffect(() => {
    api
      .versoes(ws, agente.id)
      .then(setLista)
      .catch(() => setLista([]))
  }, [ws, agente.id, agente.instrucoes])
  if (!lista?.length) return null
  return (
    <section className="cartao">
      <h2>Versões anteriores</h2>
      <ul className="lista-versoes">
        {lista.slice(0, 8).map((v, i) => (
          <li key={v.em}>
            <button type="button" className="linha-config" onClick={() => setAberta(aberta === i ? null : i)}>
              <Icone nome="historico" tamanho={15} />
              <span className="item-textos">
                <span className="item-nome">{quando(v.em)}</span>
                <span className="item-sub">antes da mudança de {v.por}</span>
              </span>
              <Icone nome={aberta === i ? 'cima' : 'baixo'} tamanho={14} />
            </button>
            {aberta === i && (
              <div className="versao-aberta">
                <pre>{v.instrucoes || '(vazio)'}</pre>
                <Botao pequeno tipo="secundario" icone="desfazer" onClick={() => usa(v.instrucoes)}>
                  Trazer para o editor
                </Botao>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Teto de gasto do mês deste agente: passou, ele para e avisa. */
function LimiteDeGasto({ agente }: { agente: Ag }) {
  const { salva, estado } = useSalva(agente)
  const [valor, setValor] = useState(agente.limiteMensal === null ? '' : String(agente.limiteMensal))
  const n = Number(valor.replace(',', '.'))
  const valido = valor === '' || (Number.isFinite(n) && n > 0)
  const mudou = valor === '' ? agente.limiteMensal !== null : n !== agente.limiteMensal
  return (
    <section className="cartao">
      <div className="cartao-topo">
        <h2>Limite de gasto</h2>
        <Salvar {...estado} />
      </div>
      <p className="discreto">Por mês, em dólares. Ao chegar nele, {agente.nome} para e avisa na conversa.</p>
      <form
        className="linha"
        onSubmit={(e) => {
          e.preventDefault()
          if (valido) salva({ limiteMensal: valor === '' ? null : n })
        }}
      >
        <span className="prefixo-campo">US$</span>
        <input
          inputMode="decimal"
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          placeholder="sem limite"
          className="campo-curto"
          aria-label="Limite por mês em dólares"
          aria-invalid={!valido}
        />
        {mudou && (
          <Botao pequeno type="submit" disabled={!valido}>
            Salvar
          </Botao>
        )}
      </form>
    </section>
  )
}

/** Os sites que o navegador e a internet do agente podem abrir; vazio = qualquer um. */
function SitesLiberados({ agente }: { agente: Ag }) {
  const { salva, estado } = useSalva(agente)
  const [novo, setNovo] = useState('')
  const sites = agente.sitesLiberados
  const adiciona = () => {
    const d = novo
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/.*$/, '')
    if (!d) return
    salva({ sitesLiberados: [...new Set([...(sites ?? []), d])] })
    setNovo('')
  }
  return (
    <section className="cartao">
      <div className="cartao-topo">
        <h2>Sites</h2>
        <Salvar {...estado} />
      </div>
      <Segmentado
        rotulo="Que sites pode abrir"
        valor={sites === null ? 'todos' : 'lista'}
        opcoes={[
          { valor: 'todos', texto: 'Qualquer site' },
          { valor: 'lista', texto: 'Só estes' },
        ]}
        muda={(v) => salva({ sitesLiberados: v === 'todos' ? null : (sites ?? []) })}
      />
      {sites !== null && (
        <>
          <ul className="lista-simples">
            {sites.map((d) => (
              <li key={d}>
                <Icone nome="globo" tamanho={15} />
                <span className="item-nome">{d}</span>
                <span className="espaco" />
                <button
                  type="button"
                  className="botao-icone"
                  aria-label={`Tirar ${d}`}
                  onClick={() => salva({ sitesLiberados: sites.filter((x) => x !== d) })}
                >
                  <Icone nome="x" tamanho={15} />
                </button>
              </li>
            ))}
            {sites.length === 0 && <li className="discreto">Nenhum: o agente não abre site nenhum.</li>}
          </ul>
          <form
            className="linha"
            onSubmit={(e) => {
              e.preventDefault()
              adiciona()
            }}
          >
            <input
              value={novo}
              onChange={(e) => setNovo(e.target.value)}
              placeholder="github.com"
              aria-label="Domínio para liberar"
            />
            <Botao pequeno type="submit" disabled={!novo.trim()}>
              Liberar
            </Botao>
          </form>
          <p className="discreto pequeno">Vale para subdomínios (api.github.com entra com github.com).</p>
        </>
      )}
    </section>
  )
}

function Principal({ agente }: { agente: Ag }) {
  const painel = useEstado((e) => e.painel)
  if (!painel) return null
  const ws = painel.workspace
  const eh = ws.ajustes.principalId === agente.id
  const atual = painel.agentes.find((a) => a.id === ws.ajustes.principalId)
  return (
    <section className="cartao">
      <h2>
        <Icone nome="estrela" tamanho={15} className="inline" /> Agente principal
      </h2>
      <p className="discreto">
        {eh
          ? `${agente.nome} é o principal: responde no Início e sabe o que os colegas fizeram nas últimas 24 horas. Pergunte "o que há de novo?".`
          : atual
            ? `Hoje o principal é ${atual.nome}. O principal responde no Início e resume o trabalho do time.`
            : 'O principal responde no Início e resume o trabalho do time.'}
      </p>
      {!eh && (
        <Botao
          pequeno
          tipo="secundario"
          icone="estrela"
          onClick={() => api.ajusta(ws.id, { ajustes: { principalId: agente.id } }).then(() => recarrega())}
        >
          Tornar {agente.nome} o principal
        </Botao>
      )}
    </section>
  )
}

export function MemoriaAba({ agente }: { agente: Ag }) {
  const ws = useEstado((e) => e.ws) as string
  const [lista, setLista] = useState<Memoria[] | null>(null)
  const [nova, setNova] = useState('')
  const [editando, setEditando] = useState<{ id: string; texto: string } | null>(null)
  const [erro, setErro] = useState('')
  const [organizando, setOrganizando] = useState(false)
  const [aviso, setAviso] = useState('')
  useEffect(() => {
    const carrega = () =>
      api
        .memorias(ws, agente.id)
        .then(setLista)
        .catch(() => setLista([]))
    carrega()
    return ouveAvisos((a) => {
      if (a.tipo === 'memoria' && a.memoria.agenteId === agente.id) carrega()
    })
  }, [ws, agente.id])
  const semAcesso = (agente.acessos.memoria ?? 'nenhum') === 'nenhum'
  const adiciona = async () => {
    const t = nova.trim()
    if (!t) return
    setErro('')
    try {
      await api.criaMemoria(ws, agente.id, t)
      setNova('')
    } catch (x) {
      setErro((x as Error).message)
    }
  }
  const linha = (m: Memoria) => (
    <li key={m.id} className={m.estado === 'sugerida' ? 'sugerida' : ''}>
      <Icone nome={m.origem === 'agente' ? 'memoria' : 'lapis'} tamanho={15} />
      {editando?.id === m.id ? (
        <input
          autoFocus
          value={editando.texto}
          aria-label="Editar memória"
          onChange={(e) => setEditando({ id: m.id, texto: e.target.value })}
          onKeyDown={async (e) => {
            if (e.key === 'Escape') setEditando(null)
            if (e.key === 'Enter' && editando.texto.trim()) {
              await api.mudaMemoria(ws, m.id, { texto: editando.texto.trim() })
              setEditando(null)
            }
          }}
          onBlur={() => setEditando(null)}
        />
      ) : (
        <span className="item-textos">
          <span>{m.texto}</span>
          <span className="item-sub">
            {m.origem === 'agente' ? `${agente.nome} aprendeu` : 'você ensinou'} · {quando(m.criadoEm)}
          </span>
        </span>
      )}
      {m.estado === 'sugerida' && (
        <Botao
          pequeno
          tipo="secundario"
          icone="ok"
          onClick={() => api.mudaMemoria(ws, m.id, { estado: 'ativa' })}
        >
          Manter
        </Botao>
      )}
      <button
        type="button"
        className="botao-icone"
        aria-label="Editar"
        title="Editar"
        onClick={() => setEditando({ id: m.id, texto: m.texto })}
      >
        <Icone nome="lapis" tamanho={15} />
      </button>
      <button
        type="button"
        className="botao-icone"
        aria-label={`Esquecer: ${m.texto}`}
        title="Esquecer"
        onClick={() => api.apagaMemoria(ws, m.id)}
      >
        <Icone nome="lixo" tamanho={15} />
      </button>
    </li>
  )
  return (
    <div className="perfil-grade">
      <section className="cartao coluna-larga">
        <div className="cartao-topo">
          <h2>O que {agente.nome} sabe</h2>
          {lista && (
            <span className="discreto pequeno">
              {lista.length} {lista.length === 1 ? 'item' : 'itens'}
            </span>
          )}
          {lista && lista.length > 1 && !semAcesso && (
            <Botao
              pequeno
              tipo="fantasma"
              disabled={organizando}
              title="Junta o que se repete e tira o que ficou velho. Roda sozinho uma vez por dia quando a memória cresce."
              onClick={async () => {
                setOrganizando(true)
                setErro('')
                try {
                  const r = await api.organizaMemoria(ws, agente.id)
                  setAviso(
                    r.antes === r.depois
                      ? 'Nada para organizar.'
                      : `Organizado: de ${r.antes} para ${r.depois} ${r.depois === 1 ? 'item' : 'itens'}.`,
                  )
                  setLista(await api.memorias(ws, agente.id))
                } catch (x) {
                  setErro((x as Error).message)
                } finally {
                  setOrganizando(false)
                }
              }}
            >
              {organizando ? 'Organizando…' : 'Organizar'}
            </Botao>
          )}
        </div>
        {aviso && <p className="papel-texto-pronto pequeno">{aviso}</p>}
        {semAcesso && (
          <p className="papel-texto-risco pequeno">
            A memória está desligada em Acesso: {agente.nome} não lê nem guarda nada daqui.
          </p>
        )}
        <form
          className="linha form-memoria"
          onSubmit={(e) => {
            e.preventDefault()
            adiciona()
          }}
        >
          <input
            value={nova}
            onChange={(e) => setNova(e.target.value)}
            placeholder={`Ensine algo a ${agente.nome}: "Prefiro respostas em tópicos"`}
            aria-label="Nova memória"
            maxLength={500}
          />
          <Botao tipo="principal" type="submit" icone="mais" disabled={!nova.trim()}>
            Ensinar
          </Botao>
        </form>
        {erro && <p className="erro-texto">{erro}</p>}
        {lista && lista.length === 0 && (
          <p className="discreto">
            Nada ainda. {agente.nome} guarda sozinho o que você pedir para lembrar ("lembre que…") e o que
            você corrigir.
          </p>
        )}
        {lista && lista.length > 0 && <ul className="lista-memorias">{lista.map(linha)}</ul>}
      </section>
      <div className="coluna">
        <section className="cartao">
          <h2>Como funciona</h2>
          <p className="discreto">
            Tudo aqui entra no começo de cada conversa de {agente.nome}. Ele guarda sozinho quando você pede
            para lembrar ou corrige um jeito de fazer, e você pode editar ou apagar qualquer item.
          </p>
          <p className="discreto">A memória é só dele: cada agente tem a sua.</p>
        </section>
      </div>
    </div>
  )
}

export function Computador({ agente }: { agente: Ag }) {
  const ws = useEstado((e) => e.ws) as string
  const [pasta, setPasta] = useState('.')
  const [itens, setItens] = useState<Arquivo[] | null>(null)
  useEffect(() => {
    setItens(null)
    api
      .arquivos(ws, agente.id, pasta)
      .then(setItens)
      .catch(() => setItens([]))
  }, [ws, agente.id, pasta])
  const caminho = (n: string) => (pasta === '.' ? n : `${pasta}/${n}`)
  return (
    <section className="cartao">
      <div className="cartao-topo">
        <h2>
          <Icone nome="computador" tamanho={18} className="inline" /> Pasta de {agente.nome}
          {pasta !== '.' && <span className="discreto"> / {pasta}</span>}
        </h2>
        {pasta !== '.' && (
          <Botao
            pequeno
            icone="esquerda"
            onClick={() => setPasta(pasta.split('/').slice(0, -1).join('/') || '.')}
          >
            Voltar
          </Botao>
        )}
      </div>
      <p className="discreto">
        Tudo o que {agente.nome} cria fica aqui, na sua máquina. Só ele mexe nesta pasta.
      </p>
      {itens === null ? (
        <p className="discreto">Abrindo…</p>
      ) : itens.length === 0 ? (
        <Vazio
          titulo="Pasta vazia"
          texto={`Peça a ${agente.nome} um documento e ele aparece aqui.`}
          estado="parado"
        />
      ) : (
        <ul className="lista-arquivos">
          {itens.map((f) => (
            <li key={f.nome}>
              <Icone nome={f.pasta ? 'pasta' : 'arquivo'} tamanho={16} />
              {f.pasta ? (
                <button type="button" className="link-botao" onClick={() => setPasta(caminho(f.nome))}>
                  {f.nome}/
                </button>
              ) : (
                <a href={api.urlArquivo(ws, agente.id, caminho(f.nome))} target="_blank" rel="noreferrer">
                  {f.nome}
                </a>
              )}
              <span className="espaco" />
              {!f.pasta && (
                <span className="discreto">
                  {f.tamanho < 1024 ? `${f.tamanho} B` : `${Math.round(f.tamanho / 1024)} KB`}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export function RotinasDoAgente({ agente, rotinas }: { agente: Ag; rotinas: RotinaD[] }) {
  const ws = useEstado((e) => e.ws) as string
  const [nova, setNova] = useState(false)
  return (
    <section className="cartao">
      <div className="cartao-topo">
        <h2>Rotinas de {agente.nome}</h2>
        <Botao pequeno icone="mais" onClick={() => setNova(true)}>
          Nova rotina
        </Botao>
      </div>
      {nova && <NovaRotina agenteId={agente.id} fecha={() => setNova(false)} />}
      {rotinas.length === 0 && !nova ? (
        <p className="discreto">Rotinas fazem {agente.nome} trabalhar sozinho, num horário.</p>
      ) : (
        <ul className="lista-execucoes">
          {rotinas.map((r) => (
            <li key={r.id}>
              <Icone nome="relogio" tamanho={16} className="papel-texto-agendado" />
              <span className="item-textos">
                <span className="item-nome">{r.nome}</span>
                <span className="item-sub">
                  {r.descricao}
                  {r.proximaEm && r.ativa ? ` · próxima ${quando(r.proximaEm)}` : ''}
                </span>
              </span>
              <Botao pequeno tipo="fantasma" icone="play" onClick={() => api.rodaRotina(ws, r.id)}>
                Rodar agora
              </Botao>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** Autonomia do agente: o modo (ou herdar), liberar por um tempo, regras próprias e o efeito. */
function AutonomiaAgente({ agente }: { agente: Ag }) {
  const painel = useEstado((e) => e.painel)
  const { salva, estado } = useSalva(agente)
  if (!painel) return null
  const ws = painel.workspace
  const setor = painel.setores.find((s) => s.id === agente.setorId) ?? null
  const cima = heranca(ws.ajustes.autonomia, setor)
  const pode = painel.permissoes.includes('autonomia.gerenciar')
  const pol = agente.autonomia
  const muda = (p: typeof pol) => salva({ autonomia: p })
  return (
    <section className="cartao coluna-larga">
      <div className="cartao-topo">
        <h2>Autonomia</h2>
        <Salvar {...estado} />
      </div>
      <p className="discreto pequeno">
        {pode
          ? `Quanto ${agente.nome} faz sozinho. O teto do workspace é ${nomeModo(ws.ajustes.autonomia.teto).toLowerCase()}.`
          : 'Só quem pode mudar a autonomia ajusta isto. Você vê como está.'}
      </p>
      <EscolheModo
        valor={pol.modo}
        herdado={{ modo: cima.modo, de: cima.de }}
        teto={ws.ajustes.autonomia.teto}
        desativado={!pode}
        muda={(m) => muda({ ...pol, modo: m })}
      />
      <Temporario politica={pol} teto={ws.ajustes.autonomia.teto} desativado={!pode} muda={muda} />
      <details className="detalhe-regras">
        <summary>
          Regras só de {agente.nome}
          {pol.regras.length > 0 && <span className="discreto"> · {pol.regras.length}</span>}
        </summary>
        <Regras politica={pol} herdadas={cima.regras} desativado={!pode} muda={muda} />
      </details>
      <p className="secao-titulo">EFEITO HOJE</p>
      <Efeito camadas={camadasDoAgente(agente, ws, painel.setores)} />
    </section>
  )
}

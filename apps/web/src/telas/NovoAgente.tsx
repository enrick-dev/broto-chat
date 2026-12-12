import {
  type Agente,
  CORES_BROTO,
  EXPRESSOES_BROTO,
  nomeModo,
  type Provedor,
  politicaWorkspaceDe,
  sugereNomes,
} from '@broto/tipos'
import { type FormEvent, useEffect, useRef, useState } from 'react'
import { api, type Provedores } from '../api'
import { vai } from '../rota'
import { useEstado } from '../store'
import { Broto, EscolheExpressao, reage } from '../ui/Broto'
import { Escolha } from '../ui/Escolha'
import { opcoesSetores } from '../ui/Gente'
import { Icone } from '../ui/Icone'
import { nomeDoModelo } from '../ui/Modelo'
import { comoComeca } from './comoComeca'
import { MODELOS } from './modelos'

/** Pelo nome, o papel: "pesquisa" vira um agente de pesquisa, como no Grok Bot. */
const PISTAS: [RegExp, string, string][] = [
  [
    /pesquis|research|analis/i,
    'Pesquisa',
    'Você pesquisa assuntos na internet, compara fontes e entrega um resumo com os links usados.',
  ],
  [
    /dev|c[oó]dig|program|engenh/i,
    'Dev',
    'Você programa, revisa código e investiga bugs. Escreva testes antes de corrigir.',
  ],
  [
    /vend|sales|comercial/i,
    'Vendas',
    'Você prepara propostas, acompanha contatos e lembra de quem não respondeu.',
  ],
  [
    /suporte|atendi|cliente|sac/i,
    'Atendimento',
    'Você responde clientes com educação e objetividade. Antes de prometer prazo, pergunte.',
  ],
  [
    /finan|custo|conta|grana/i,
    'Financeiro',
    'Você acompanha custos e assinaturas e manda um resumo semanal com números.',
  ],
  [
    /\bqa\b|teste|qualidade/i,
    'QA',
    'Você testa cada tela nova e abre uma tarefa para cada problema, com o passo a passo.',
  ],
  [
    /e-?mail|inbox|caixa/i,
    'E-mail',
    'Você organiza a caixa de entrada: separa o urgente, resume o resto e prepara rascunhos.',
  ],
  [
    /conte[uú]do|redat|post|social|blog/i,
    'Conteúdo',
    'Você escreve posts e textos curtos no tom da marca e sugere quando publicar.',
  ],
  [
    /agenda|secret|assistente|chief|chefe/i,
    'Braço direito',
    'Você organiza a semana, marca retornos e chama o colega certo para cada pedido.',
  ],
]

export function NovoAgente({ modeloInicial }: { modeloInicial?: string | undefined }) {
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const usados = new Set(painel?.agentes.map((a) => a.nome.toLowerCase()))
  const sugestoes = sugereNomes([...usados], 4)
  const inicial = modeloInicial ? MODELOS.find((m) => m.id === modeloInicial) : undefined
  const [modelo, setModelo] = useState(inicial?.id ?? 'zero')
  const [previaExpr, setPreviaExpr] = useState<string | null>(null)
  const [pista, setPista] = useState('')
  const campoNome = useRef<HTMLInputElement>(null)
  const [faltaNome, setFaltaNome] = useState(false)
  const [nome, setNome] = useState(
    inicial?.nome && !usados.has(inicial.nome.toLowerCase()) ? inicial.nome : '',
  )
  const [funcao, setFuncao] = useState(inicial?.funcao ?? '')
  const [cor, setCor] = useState<string>(
    inicial?.cor ?? CORES_BROTO[(painel?.agentes.length ?? 0) % CORES_BROTO.length] ?? 'ouro',
  )
  // a aparência vem sorteada; quem quiser muda em "Aparência"
  const [expressao, setExpressao] = useState<string>(
    () => EXPRESSOES_BROTO[Math.floor(Math.random() * 5)] ?? 'neutre',
  )
  const [aparencia, setAparencia] = useState(false)
  const [importado, setImportado] = useState<Partial<Agente> | null>(null)
  const [setorId, setSetorId] = useState('')
  const [instrucoes, setInstrucoes] = useState(inicial?.instrucoes ?? '')
  const [provedor, setProvedor] = useState<Provedor>('demo')
  const [modeloIa, setModeloIa] = useState('demo')
  const [prov, setProv] = useState<Provedores | null>(null)
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)

  const padrao = painel?.workspace.ajustes.cerebroPadrao
  // biome-ignore lint/correctness/useExhaustiveDependencies: escolhe o cérebro uma vez, ao abrir
  useEffect(() => {
    api.provedores(ws).then((p) => {
      setProv(p)
      const temAnthropic = p.segredos.some(
        (s) => s.nome === 'ANTHROPIC_API_KEY' && (s.guardado || s.noAmbiente),
      )
      // o padrão do time vence; sem ele, o cérebro mais capaz que o time já tem
      if (padrao) {
        setProvedor(padrao.provedor)
        setModeloIa(padrao.modelo)
      } else if (temAnthropic) {
        setProvedor('anthropic')
        setModeloIa('claude-sonnet-5-5')
      } else if (p.ollama.ligado && p.ollama.modelos[0]) {
        setProvedor('ollama')
        setModeloIa(p.ollama.modelos[0])
      }
    })
  }, [ws])

  const escolhe = (id: string) => {
    const m = MODELOS.find((x) => x.id === id)
    if (!m) return
    setModelo(id)
    setNome(m.nome && usados.has(m.nome.toLowerCase()) ? '' : m.nome)
    setFuncao(m.funcao)
    setCor(m.cor)
    setInstrucoes(m.instrucoes)
    reage('previa-novo', 'swirl')
  }

  const modelosDo = (p: Provedor) =>
    p === 'ollama'
      ? prov?.ollama.modelos.length
        ? prov.ollama.modelos
        : ['llama3.2']
      : (painel?.provedores.find((x) => x.id === p)?.modelos ?? [])

  const como = comoComeca(
    painel?.grupos ?? [],
    importado?.acessos ?? MODELOS.find((x) => x.id === modelo)?.acessos,
  )
  const modoNome = nomeModo(politicaWorkspaceDe(painel?.workspace.ajustes.autonomia).modo).toLowerCase()

  const cria = async (e: FormEvent) => {
    e.preventDefault()
    setErro('')
    // sem nome, o botão não fica apagado: leva ao campo e diz ali o porquê (#715)
    if (!nome.trim()) {
      setFaltaNome(true)
      campoNome.current?.focus()
      return
    }
    setOcupado(true)
    try {
      const m = MODELOS.find((x) => x.id === modelo)
      const r = await api.criaAgente(ws, {
        ...importado,
        nome,
        funcao,
        cor,
        expressao,
        instrucoes,
        provedor,
        modelo: modeloIa,
        ...(setorId ? { setorId } : {}),
        ...(m?.acessos && painel
          ? { acessos: { ...Object.fromEntries(painel.grupos.map((g) => [g.id, g.padrao])), ...m.acessos } }
          : {}),
      })
      vai(`/w/${ws}/c/${r.conversaId}`)
    } catch (x) {
      setErro((x as Error).message)
    } finally {
      setOcupado(false)
    }
  }

  /** Um agente exportado de outro workspace (.broto.json): preenche tudo e mantém os acessos. */
  const importa = async (f: File) => {
    setErro('')
    try {
      const d = JSON.parse(await f.text()) as Partial<Agente> & { formato?: string }
      if (d.formato !== 'broto.chat/agente/1' || typeof d.nome !== 'string')
        throw new Error('Esse arquivo não é um agente exportado do broto.chat.')
      setModelo('zero')
      setNome(usados.has(d.nome.toLowerCase()) ? `${d.nome} 2` : d.nome)
      setFuncao(d.funcao ?? '')
      setInstrucoes(d.instrucoes ?? '')
      if (d.cor && (CORES_BROTO as readonly string[]).includes(d.cor)) setCor(d.cor)
      if (d.expressao) setExpressao(d.expressao)
      if (d.provedor && d.modelo) {
        setProvedor(d.provedor)
        setModeloIa(d.modelo)
      }
      setImportado({
        ...(d.acessos ? { acessos: d.acessos } : {}),
        ...(d.esforco ? { esforco: d.esforco } : {}),
        ...(d.reserva !== undefined ? { reserva: d.reserva } : {}),
        ...(d.sitesLiberados !== undefined ? { sitesLiberados: d.sitesLiberados } : {}),
        ...(d.limiteMensal !== undefined ? { limiteMensal: d.limiteMensal } : {}),
      })
      reage('previa-novo', 'heureux')
    } catch (x) {
      setErro(
        (x as Error).message.startsWith('Esse') ? (x as Error).message : 'Não deu para ler esse arquivo.',
      )
    }
  }

  return (
    <div className="novo-pagina">
      <section className="novo-sugestoes" aria-label="Sugestões">
        <p className="novo-sugestoes-titulo">
          Comece por um pronto <span className="discreto">ou crie do zero aqui embaixo</span>
          <label className="link-botao pequeno importar-agente">
            <Icone nome="download" tamanho={13} /> Importar .json
            <input
              type="file"
              accept="application/json,.json"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) importa(f)
                e.target.value = ''
              }}
            />
          </label>
        </p>
        <div className="sugestoes-trilha">
          {MODELOS.filter((m) => m.id !== 'zero').map((m) => (
            <button
              key={m.id}
              type="button"
              className={`cartao-sugestao ${modelo === m.id ? 'sel' : ''}`}
              onClick={() => escolhe(m.id)}
            >
              <Broto cor={m.cor} tamanho={48} />
              <span className="cartao-sugestao-textos">
                <strong>{m.funcao}</strong>
                <span>{m.instrucoes.split('.')[0]}.</span>
              </span>
            </button>
          ))}
        </div>
      </section>
      <form className="novo-centro" onSubmit={cria}>
        <Broto
          cor={cor}
          expressao={previaExpr ?? expressao}
          agenteId="previa-novo"
          tamanho={96}
          seguir
          interativo
          estado={ocupado ? 'pensando' : 'parado'}
        />
        <div className="novo-campos">
          <div className="grade-novo">
            <label className="campo-novo">
              <span id="novo-nome-rotulo">
                Nome <em className="obrigatorio">*</em>
              </span>
              <input
                ref={campoNome}
                value={nome}
                aria-labelledby="novo-nome-rotulo"
                aria-invalid={faltaNome || undefined}
                aria-describedby={faltaNome ? 'novo-nome-erro' : undefined}
                onChange={(e) => {
                  const v = e.target.value
                  setNome(v)
                  if (v.trim()) setFaltaNome(false)
                  // do zero, o nome já sugere o papel ("Pesquisa" vira um agente de pesquisa)
                  if (modelo !== 'zero') return
                  const p = PISTAS.find(([re]) => re.test(v))
                  if (p && (!funcao || funcao === pista)) {
                    setFuncao(p[1])
                    setInstrucoes(p[2])
                    setPista(p[1])
                  }
                }}
                maxLength={40}
                placeholder={sugestoes[0] ?? 'Novo agente'}
                autoFocus
              />
              {faltaNome && (
                <span id="novo-nome-erro" className="erro-texto pequeno" role="alert">
                  Dê um nome para criar.
                </span>
              )}
              {!nome.trim() && sugestoes.length > 0 && (
                <span className="sugestoes-nome">
                  Nomes curtos, de gente:{' '}
                  {sugestoes.map((n) => (
                    <button key={n} type="button" className="link-sutil" onClick={() => setNome(n)}>
                      {n}
                    </button>
                  ))}
                </span>
              )}
            </label>
            <label className="campo-novo">
              <span>Função</span>
              <input
                value={funcao}
                onChange={(e) => setFuncao(e.target.value)}
                maxLength={80}
                placeholder="Pesquisa, Atendimento…"
              />
            </label>
          </div>
          <label className="campo-novo">
            <span>Com o que este agente ajuda?</span>
            <textarea
              value={instrucoes}
              onChange={(e) => setInstrucoes(e.target.value)}
              rows={3}
              placeholder="Responder clientes, comparar opções ou organizar a semana."
            />
          </label>
          {pista && funcao === pista && (
            <p className="dica-pista">
              <Icone nome="ia" tamanho={13} /> Pelo nome, parece um agente de {pista.toLowerCase()}. Já
              preenchi a função e as instruções.
            </p>
          )}
          {(painel?.setores.length ?? 0) > 0 && (
            <div className="linha-modelo">
              <span>Setor</span>
              <span className="espaco" />
              <Escolha
                rotulo="Setor"
                variante="fantasma"
                valor={setorId}
                muda={setSetorId}
                opcoes={opcoesSetores(painel?.setores ?? [], [{ valor: '', rotulo: 'Sem setor' }])}
              />
            </div>
          )}
          <div className="linha-modelo">
            <span>Modelo</span>
            <span className="espaco" />
            <Escolha<Provedor>
              rotulo="Provedor"
              variante="fantasma"
              valor={provedor}
              opcoes={(painel?.provedores ?? []).map((p) => ({
                valor: p.id,
                rotulo: p.nome,
                ...(p.id === 'ollama' && prov && !prov.ollama.ligado
                  ? { sub: 'desligado' }
                  : p.id === 'claude-code' && prov && !prov.claudeCode.instalado
                    ? { sub: 'não instalado' }
                    : p.local
                      ? { sub: 'roda no seu computador' }
                      : {}),
              }))}
              muda={(p) => {
                setProvedor(p)
                setModeloIa(modelosDo(p)[0] ?? '')
              }}
            />
            {modelosDo(provedor).length > 1 && (
              <Escolha
                rotulo="Modelo"
                variante="fantasma"
                valor={modeloIa}
                opcoes={modelosDo(provedor).map((m) => ({
                  valor: m,
                  rotulo: nomeDoModelo(provedor, m),
                  sub: m,
                }))}
                muda={setModeloIa}
              />
            )}
          </div>
          <div className="novo-aparencia">
            <button
              type="button"
              className="linha-modelo novo-aparencia-abre"
              aria-expanded={aparencia}
              onClick={() => setAparencia((v) => !v)}
            >
              <span>Aparência</span>
              <span className="espaco" />
              <Broto cor={cor} expressao={expressao} tamanho={22} />
              <Icone nome={aparencia ? 'cima' : 'baixo'} tamanho={14} />
            </button>
            {aparencia && (
              <div className="novo-aparencia-corpo">
                <fieldset className="cores-pontos" aria-label="Cor do Broto">
                  {CORES_BROTO.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={c}
                      aria-pressed={cor === c}
                      className={cor === c ? 'sel' : ''}
                      onClick={() => {
                        setCor(c)
                        reage('previa-novo', 'swirl')
                      }}
                    >
                      <span className={`ponto-cor cor-${c}`} />
                    </button>
                  ))}
                </fieldset>
                <EscolheExpressao
                  cor={cor}
                  valor={expressao}
                  colunas={5}
                  previa={setPreviaExpr}
                  muda={(x) => {
                    setExpressao(x)
                    reage('previa-novo', x)
                  }}
                />
              </div>
            )}
          </div>
          <section className="novo-como-comeca" aria-labelledby="novo-como-titulo">
            <h3 id="novo-como-titulo">{nome.trim() || 'O agente'} chega como alguém novo no time</h3>
            {importado && <p className="discreto pequeno">Acessos vêm do arquivo.</p>}
            <div className="novo-como-listas">
              <div>
                <h4>Já pode</h4>
                <ul>
                  {como.jaPode.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h4>Ainda não</h4>
                <ul>
                  {como.aindaNao.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
                <p className="discreto pequeno">Liberados um de cada vez.</p>
              </div>
            </div>
            <p className="pequeno">Pede seu ok antes do que tem risco. Modo {modoNome}.</p>
            <p className="discreto pequeno">
              Nunca faz mais do que você pode fazer. Dá para mudar tudo depois em Acessos.
            </p>
          </section>
          {importado && (
            <p className="dica-pista">
              <Icone nome="download" tamanho={13} /> Importado: instruções, cérebro e acessos vêm do arquivo.
            </p>
          )}
          {erro && (
            <p className="erro-texto" role="alert">
              {erro}
            </p>
          )}
          <button type="submit" className="botao botao-claro novo-criar" disabled={ocupado}>
            {ocupado ? 'Criando…' : 'Criar agente'}
          </button>
        </div>
      </form>
    </div>
  )
}

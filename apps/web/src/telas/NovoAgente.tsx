import { CORES_BROTO, type Provedor } from '@broto/tipos'
import { type FormEvent, useEffect, useState } from 'react'
import { api, type Provedores } from '../api'
import { vai } from '../rota'
import { useEstado } from '../store'
import { Broto, EscolheExpressao, reage } from '../ui/Broto'
import { Icone } from '../ui/Icone'
import { nomeDoModelo } from '../ui/Modelo'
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
  const inicial = modeloInicial ? MODELOS.find((m) => m.id === modeloInicial) : undefined
  const [modelo, setModelo] = useState(inicial?.id ?? 'zero')
  const [previaExpr, setPreviaExpr] = useState<string | null>(null)
  const [pista, setPista] = useState('')
  const [nome, setNome] = useState(
    inicial?.nome && !usados.has(inicial.nome.toLowerCase()) ? inicial.nome : '',
  )
  const [funcao, setFuncao] = useState(inicial?.funcao ?? '')
  const [cor, setCor] = useState<string>(
    inicial?.cor ?? CORES_BROTO[(painel?.agentes.length ?? 0) % CORES_BROTO.length] ?? 'ouro',
  )
  const [expressao, setExpressao] = useState('neutre')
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

  const cria = async (e: FormEvent) => {
    e.preventDefault()
    setErro('')
    setOcupado(true)
    try {
      const m = MODELOS.find((x) => x.id === modelo)
      const r = await api.criaAgente(ws, {
        nome,
        funcao,
        cor,
        expressao,
        instrucoes,
        provedor,
        modelo: modeloIa,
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

  return (
    <div className="novo-pagina">
      <section className="novo-sugestoes" aria-label="Sugestões">
        <p className="novo-sugestoes-titulo">
          Comece por um pronto <span className="discreto">ou crie do zero aqui embaixo</span>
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
          tamanho={120}
          seguir
          interativo
          estado={ocupado ? 'pensando' : 'parado'}
        />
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
        <div className="novo-campos">
          <div className="grade-novo">
            <label className="campo-novo">
              <span>
                Nome <em className="obrigatorio">*</em>
              </span>
              <input
                value={nome}
                onChange={(e) => {
                  const v = e.target.value
                  setNome(v)
                  // do zero, o nome já sugere o papel ("Pesquisa" vira um agente de pesquisa)
                  if (modelo !== 'zero') return
                  const p = PISTAS.find(([re]) => re.test(v))
                  if (p && (!funcao || funcao === pista)) {
                    setFuncao(p[1])
                    setInstrucoes(p[2])
                    setPista(p[1])
                  }
                }}
                required
                maxLength={40}
                placeholder="Novo agente"
                autoFocus
              />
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
          <div className="linha-modelo">
            <span>Modelo</span>
            <span className="espaco" />
            <select
              value={provedor}
              aria-label="Provedor"
              onChange={(e) => {
                const p = e.target.value as Provedor
                setProvedor(p)
                setModeloIa(modelosDo(p)[0] ?? '')
              }}
            >
              {painel?.provedores.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome}
                  {p.id === 'ollama' && prov && !prov.ollama.ligado ? ' · desligado' : ''}
                  {p.id === 'claude-code' && prov && !prov.claudeCode.instalado ? ' · não instalado' : ''}
                </option>
              ))}
            </select>
            {modelosDo(provedor).length > 1 && (
              <select value={modeloIa} aria-label="Modelo" onChange={(e) => setModeloIa(e.target.value)}>
                {modelosDo(provedor).map((m) => (
                  <option key={m} value={m}>
                    {nomeDoModelo(provedor, m)}
                  </option>
                ))}
              </select>
            )}
          </div>
          {erro && (
            <p className="erro-texto" role="alert">
              {erro}
            </p>
          )}
          <button type="submit" className="botao botao-claro novo-criar" disabled={ocupado || !nome.trim()}>
            {ocupado ? 'Criando…' : 'Criar agente'}
          </button>
          {!nome.trim() && <p className="discreto pequeno centro">Dê um nome para criar.</p>}
        </div>
      </form>
    </div>
  )
}

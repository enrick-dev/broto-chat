import { CORES_BROTO, type Provedor } from '@broto/tipos'
import { type FormEvent, useEffect, useState } from 'react'
import { api, type Provedores } from '../api'
import { vai } from '../rota'
import { useEstado } from '../store'
import { Broto, EscolheExpressao, reage } from '../ui/Broto'
import { Botao, BotaoIcone, Campo } from '../ui/base'
import { Icone } from '../ui/Icone'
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

export function NovoAgente({
  fecha,
  modeloInicial,
}: {
  fecha: () => void
  modeloInicial?: string | undefined
}) {
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  // começa pelo modelo pedido (Loja) ou pelo primeiro cujo nome ainda não existe no time
  const [modelo, setModelo] = useState(
    () =>
      (modeloInicial && MODELOS.some((m) => m.id === modeloInicial) ? modeloInicial : undefined) ??
      MODELOS.find(
        (m) => m.nome && !painel?.agentes.some((a) => a.nome.toLowerCase() === m.nome.toLowerCase()),
      )?.id ??
      'zero',
  )
  const [pista, setPista] = useState('')
  const base = MODELOS.find((m) => m.id === modelo) ?? MODELOS[0]
  const [nome, setNome] = useState(() =>
    base?.nome && painel?.agentes.some((a) => a.nome.toLowerCase() === base.nome.toLowerCase())
      ? ''
      : (base?.nome ?? ''),
  )
  const [funcao, setFuncao] = useState(base?.funcao ?? '')
  const [cor, setCor] = useState<string>(base?.cor ?? 'ouro')
  const [expressao, setExpressao] = useState('neutre')
  const [instrucoes, setInstrucoes] = useState(base?.instrucoes ?? '')
  const [provedor, setProvedor] = useState<Provedor>('demo')
  const [modeloIa, setModeloIa] = useState('demo')
  const [prov, setProv] = useState<Provedores | null>(null)
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)

  useEffect(() => {
    api.provedores(ws).then((p) => {
      setProv(p)
      const temAnthropic = p.segredos.some(
        (s) => s.nome === 'ANTHROPIC_API_KEY' && (s.guardado || s.noAmbiente),
      )
      if (p.ollama.ligado && p.ollama.modelos[0]) {
        setProvedor('ollama')
        setModeloIa(p.ollama.modelos[0])
      } else if (temAnthropic) {
        setProvedor('anthropic')
        setModeloIa('claude-sonnet-5-5')
      }
    })
  }, [ws])

  useEffect(() => {
    const fechaEsc = (e: KeyboardEvent) => e.key === 'Escape' && fecha()
    window.addEventListener('keydown', fechaEsc)
    return () => window.removeEventListener('keydown', fechaEsc)
  }, [fecha])

  const escolhe = (id: string) => {
    const m = MODELOS.find((x) => x.id === id)
    if (!m) return
    setModelo(id)
    const usados = new Set(painel?.agentes.map((a) => a.nome.toLowerCase()))
    setNome(m.nome && usados.has(m.nome.toLowerCase()) ? '' : m.nome)
    setFuncao(m.funcao)
    setCor(m.cor)
    setInstrucoes(m.instrucoes)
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
      fecha()
      vai(`/w/${ws}/c/${r.conversaId}`)
    } catch (x) {
      setErro((x as Error).message)
    } finally {
      setOcupado(false)
    }
  }

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: clicar fora fecha; o teclado fecha com Esc
    <div className="fundo-modal" onMouseDown={(e) => e.target === e.currentTarget && fecha()}>
      <dialog open className="modal novo-agente" aria-label="Novo agente">
        <form onSubmit={cria}>
          <header className="modal-topo">
            <div>
              <h2>Novo agente</h2>
              <p className="discreto">
                Escolha um ponto de partida e monte o Broto dele. Dá para mudar tudo depois.
              </p>
            </div>
            <BotaoIcone icone="x" rotulo="Fechar" onClick={fecha} />
          </header>
          <div className="novo-agente-corpo">
            <fieldset className="modelos" aria-label="Começar de">
              <p className="secao-titulo">COMEÇAR DE</p>
              {MODELOS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={modelo === m.id}
                  className={`modelo ${modelo === m.id ? 'sel' : ''}`}
                  onClick={() => escolhe(m.id)}
                >
                  {m.id === 'zero' ? (
                    <span className="modelo-zero">
                      <Icone nome="mais" tamanho={15} />
                    </span>
                  ) : (
                    <Broto cor={m.cor} tamanho={30} />
                  )}
                  <span className="item-textos">
                    <span className="item-nome">{m.id === 'zero' ? 'Do zero' : m.funcao}</span>
                    <span className="item-sub">
                      {m.id === 'zero' ? 'Você diz o que ele faz' : m.instrucoes.split('.')[0]}
                    </span>
                  </span>
                </button>
              ))}
            </fieldset>
            <div className="novo-agente-prevista">
              <div className="previa-broto">
                <Broto
                  cor={cor}
                  expressao={expressao}
                  agenteId="previa-novo"
                  tamanho={190}
                  seguir
                  interativo
                  estado={ocupado ? 'pensando' : 'parado'}
                />
                <strong>{nome || 'Sem nome'}</strong>
                <span className="discreto">{funcao || 'Função'}</span>
              </div>
              <div className="novo-agente-campos">
                <div className="grade-2">
                  <Campo rotulo="Nome">
                    <input
                      value={nome}
                      onChange={(e) => {
                        const v = e.target.value
                        setNome(v)
                        // só infere quando a pessoa começou do zero e ainda não escreveu a função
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
                      placeholder="Ex.: Pesquisa, Vendas, Teo"
                    />
                  </Campo>
                  <Campo rotulo="Função">
                    <input
                      value={funcao}
                      onChange={(e) => setFuncao(e.target.value)}
                      maxLength={80}
                      placeholder="Ex.: Atendimento"
                    />
                  </Campo>
                </div>
                <div>
                  <p className="campo-rotulo">Cor do Broto</p>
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
                          reage('previa-novo', 'swirl')
                        }}
                      >
                        <Broto cor={c} tamanho={30} />
                      </button>
                    ))}
                  </fieldset>
                </div>
                <div>
                  <p className="campo-rotulo">Personalidade</p>
                  <EscolheExpressao
                    cor={cor}
                    valor={expressao}
                    muda={(e) => {
                      setExpressao(e)
                      reage('previa-novo', e)
                    }}
                  />
                </div>
                <div className="grade-2">
                  <Campo rotulo="Cérebro">
                    <select
                      value={provedor}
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
                          {p.id === 'claude-code' && prov && !prov.claudeCode.instalado
                            ? ' · não instalado'
                            : ''}
                        </option>
                      ))}
                    </select>
                  </Campo>
                  <Campo rotulo="Modelo">
                    <select value={modeloIa} onChange={(e) => setModeloIa(e.target.value)}>
                      {modelosDo(provedor).map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </Campo>
                </div>
                {pista && funcao === pista && (
                  <p className="dica-pista">
                    <Icone nome="ia" tamanho={13} /> Pelo nome, parece um agente de {pista.toLowerCase()}. Já
                    preenchi a função e as instruções.
                  </p>
                )}
                <Campo rotulo="Como trabalha" dica="Instruções que o agente segue sempre.">
                  <textarea value={instrucoes} onChange={(e) => setInstrucoes(e.target.value)} rows={4} />
                </Campo>
              </div>
            </div>
          </div>
          <footer className="modal-rodape">
            {erro && <span className="erro-texto">{erro}</span>}
            <span className="espaco" />
            <Botao tipo="fantasma" onClick={fecha}>
              Cancelar
            </Botao>
            <Botao tipo="principal" type="submit" icone="ok" disabled={ocupado || !nome.trim()}>
              Criar {nome || 'agente'}
            </Botao>
          </footer>
        </form>
      </dialog>
    </div>
  )
}

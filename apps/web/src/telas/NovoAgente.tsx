import { CORES_BROTO, type Provedor } from '@broto/tipos'
import { type FormEvent, useEffect, useState } from 'react'
import { api, type Provedores } from '../api'
import { vai } from '../rota'
import { useEstado } from '../store'
import { Broto } from '../ui/Broto'
import { Botao, BotaoIcone, Campo } from '../ui/base'
import { Icone } from '../ui/Icone'
import { MODELOS } from './modelos'

export function NovoAgente({ fecha }: { fecha: () => void }) {
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  // começa pelo primeiro modelo cujo nome ainda não existe no time
  const [modelo, setModelo] = useState(
    () =>
      MODELOS.find(
        (m) => m.nome && !painel?.agentes.some((a) => a.nome.toLowerCase() === m.nome.toLowerCase()),
      )?.id ?? 'zero',
  )
  const base = MODELOS.find((m) => m.id === modelo) ?? MODELOS[0]
  const [nome, setNome] = useState(base?.nome ?? '')
  const [funcao, setFuncao] = useState(base?.funcao ?? '')
  const [cor, setCor] = useState<string>(base?.cor ?? 'ouro')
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
                <Broto cor={cor} tamanho={150} seguir estado={ocupado ? 'pensando' : 'parado'} />
                <strong>{nome || 'Sem nome'}</strong>
                <span className="discreto">{funcao || 'Função'}</span>
              </div>
              <div className="novo-agente-campos">
                <div className="grade-2">
                  <Campo rotulo="Nome">
                    <input value={nome} onChange={(e) => setNome(e.target.value)} required maxLength={40} />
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
                        onClick={() => setCor(c)}
                      >
                        <Broto cor={c} tamanho={30} />
                      </button>
                    ))}
                  </fieldset>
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

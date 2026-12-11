import { type Agente as Ag, CORES_BROTO } from '@broto/tipos'
import { useEffect, useState } from 'react'
import { api } from '../../api'
import { useEstado } from '../../store'
import { Broto, EscolheExpressao, reage } from '../../ui/Broto'
import { Botao, Campo, quando } from '../../ui/base'
import { Icone } from '../../ui/Icone'
import { Salvar, useSalva } from './comum'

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
                  reage(agente.id, 'rodopio')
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

import { HABILIDADES_PRONTAS } from '@broto/tipos'
import { useState } from 'react'
import { api } from '../api'
import { vai } from '../rota'
import { useEstado } from '../store'
import { Broto } from '../ui/Broto'
import { Botao, COR_HEX, Etiqueta } from '../ui/base'
import { Icone } from '../ui/Icone'
import { CatalogoApps, ConectarApp } from './Apps'
import { MODELOS } from './modelos'

/** Agentes e habilidades prontos para adicionar ao time com um clique. */
export function Loja({ novoAgente }: { novoAgente: (modelo: string) => void }) {
  const painel = useEstado((e) => e.painel)
  const [erro, setErro] = useState('')
  const [conectar, setConectar] = useState<string | null>(null)
  if (!painel) return null
  const ws = painel.workspace.id
  const nomes = new Set(painel.habilidades.map((h) => h.nome))
  const funcoes = new Set(painel.agentes.map((a) => a.funcao.toLowerCase()))

  return (
    <div className="pagina">
      <header className="pagina-topo">
        <div>
          <h1>Loja</h1>
          <p className="discreto">
            Agentes e habilidades prontos. Tudo pode ser ajustado depois de adicionar.
          </p>
        </div>
      </header>

      <section className="loja-secao">
        <h2>Agentes prontos</h2>
        <div className="loja-grade">
          {MODELOS.filter((m) => m.id !== 'zero').map((m) => {
            const tem = funcoes.has(m.funcao.toLowerCase())
            return (
              <article key={m.id} className="loja-cartao" style={{ '--cor-agente': COR_HEX[m.cor] } as never}>
                <div className="loja-palco">
                  <Broto cor={m.cor} tamanho={64} interativo />
                </div>
                <div className="loja-textos">
                  <div className="linha">
                    <strong>{m.funcao}</strong>
                    <span className="espaco" />
                    {tem && <Etiqueta papel="pronto">no time</Etiqueta>}
                  </div>
                  <p className="discreto">{m.instrucoes}</p>
                </div>
                <Botao
                  pequeno
                  tipo={tem ? 'fantasma' : 'secundario'}
                  icone="mais"
                  onClick={() => novoAgente(m.id)}
                >
                  {tem ? 'Adicionar outro' : 'Adicionar'}
                </Botao>
              </article>
            )
          })}
        </div>
      </section>

      <section className="loja-secao">
        <h2>Habilidades prontas</h2>
        {erro && <p className="erro-texto">{erro}</p>}
        <div className="loja-grade">
          {HABILIDADES_PRONTAS.map((h) => {
            const tem = nomes.has(h.nome)
            return (
              <article key={h.nome} className="loja-cartao">
                <div className="linha">
                  <span className="habilidade-icone">
                    <Icone nome="raio" tamanho={16} />
                  </span>
                  <code className="habilidade-nome">/{h.nome}</code>
                </div>
                <div className="loja-textos">
                  <strong>{h.titulo}</strong>
                  <p className="discreto">{h.descricao}</p>
                </div>
                {tem ? (
                  <Botao
                    pequeno
                    tipo="fantasma"
                    icone="ok"
                    onClick={() => vai(`/w/${ws}/biblioteca/habilidades`)}
                  >
                    Adicionada
                  </Botao>
                ) : (
                  <Botao
                    pequeno
                    tipo="secundario"
                    icone="mais"
                    onClick={async () => {
                      setErro('')
                      try {
                        await api.criaHabilidade(ws, { ...h, agenteId: null })
                      } catch (x) {
                        setErro((x as Error).message)
                      }
                    }}
                  >
                    Adicionar
                  </Botao>
                )}
              </article>
            )
          })}
        </div>
      </section>

      <section className="loja-secao">
        <h2>Apps</h2>
        <p className="discreto margem-baixo">
          Conecte as ferramentas do time. Os agentes passam a buscar, ler e (com o seu ok) mudar coisas nelas.
        </p>
        <CatalogoApps conectar={setConectar} />
      </section>
      {conectar && <ConectarApp app={conectar} fecha={() => setConectar(null)} />}
    </div>
  )
}

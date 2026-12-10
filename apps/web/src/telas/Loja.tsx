import { HABILIDADES_PRONTAS } from '@broto/tipos'
import { useState } from 'react'
import { api } from '../api'
import { vai } from '../rota'
import { useEstado } from '../store'
import { Broto } from '../ui/Broto'
import { Icone } from '../ui/Icone'
import { PaginaComAbas } from '../ui/Pagina'
import { CatalogoApps, ConectarApp } from './Apps'
import { MODELOS } from './modelos'

const TEXTO: Record<string, string> = {
  agentes: 'Agentes prontos, com instruções e acessos certos para o trabalho.',
  habilidades: 'Passos salvos que qualquer agente segue. Chame com /nome numa conversa ou numa rotina.',
  apps: 'Conecte as ferramentas do time. Os agentes passam a buscar, ler e (com o seu ok) mudar coisas nelas.',
}

/** A Loja: agentes, habilidades e apps prontos para adicionar. */
export function Loja({ aba, novoAgente }: { aba: string; novoAgente: (modelo: string) => void }) {
  const painel = useEstado((e) => e.painel)
  const [erro, setErro] = useState('')
  const [busca, setBusca] = useState('')
  const [conectar, setConectar] = useState<string | null>(null)
  if (!painel) return null
  const ws = painel.workspace.id
  const nomes = new Set(painel.habilidades.map((h) => h.nome))
  const funcoes = new Set(painel.agentes.map((a) => a.funcao.toLowerCase()))
  const t = busca.trim().toLowerCase()
  const ir = (k: string) => (k.startsWith('app:') ? setConectar(k.slice(4)) : vai(`/w/${ws}/loja/${k}`))

  const modelos = MODELOS.filter((m) => m.id !== 'zero').filter(
    (m) => !t || `${m.funcao} ${m.instrucoes}`.toLowerCase().includes(t),
  )
  const destaque = modelos.slice(0, 3)
  const outros = modelos.slice(3)
  const habilidades = HABILIDADES_PRONTAS.filter(
    (h) => !t || `${h.nome} ${h.titulo} ${h.descricao}`.toLowerCase().includes(t),
  )

  return (
    <PaginaComAbas
      titulo="Loja"
      texto={TEXTO[aba] ?? TEXTO.agentes}
      atual={aba}
      ir={ir}
      abas={[
        { chave: 'agentes', rotulo: 'Agentes', icone: 'bot' },
        { chave: 'habilidades', rotulo: 'Habilidades', icone: 'raio' },
        { chave: 'apps', rotulo: 'Apps', icone: 'tomada' },
      ]}
    >
      {aba === 'agentes' && (
        <>
          <label className="campo-busca largo">
            <Icone nome="busca" tamanho={15} />
            <input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar"
              aria-label="Buscar agentes"
            />
          </label>
          <section className="loja-bloco">
            <h2>{t ? 'Encontrados' : 'Em destaque'}</h2>
            <div className="loja-destaques">
              {destaque.map((m) => (
                <article key={m.id} className="loja-cartao-novo">
                  <div className="linha">
                    <Broto cor={m.cor} tamanho={48} interativo />
                    <span className="espaco" />
                    <button
                      type="button"
                      className="botao botao-secundario botao-p"
                      onClick={() => novoAgente(m.id)}
                    >
                      <Icone nome="mais" tamanho={14} />{' '}
                      {funcoes.has(m.funcao.toLowerCase()) ? 'Adicionar outro' : 'Adicionar'}
                    </button>
                  </div>
                  <strong>{m.funcao}</strong>
                  <span className="discreto pequeno">por broto.chat · {m.nome || 'sem nome'}</span>
                  <p>{m.instrucoes.split('.').slice(0, 2).join('.')}.</p>
                  <span className="discreto pequeno">
                    {m.acessos ? `${Object.keys(m.acessos).length} acesso extra` : 'acessos padrão'}
                  </span>
                </article>
              ))}
            </div>
          </section>
          {outros.length > 0 && (
            <section className="loja-bloco">
              <h2>Todos</h2>
              <ul className="loja-lista">
                {outros.map((m) => (
                  <li key={m.id} className="loja-linha">
                    <Broto cor={m.cor} tamanho={40} />
                    <span className="loja-linha-textos">
                      <span>
                        <strong>{m.funcao}</strong> <span className="discreto">por broto.chat</span>
                      </span>
                      <span className="discreto">{m.instrucoes.split('.')[0]}.</span>
                    </span>
                    <button
                      type="button"
                      className="botao botao-secundario botao-p"
                      onClick={() => novoAgente(m.id)}
                    >
                      <Icone nome="mais" tamanho={14} /> Adicionar
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      {aba === 'habilidades' && (
        <>
          <label className="campo-busca largo">
            <Icone nome="busca" tamanho={15} />
            <input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar"
              aria-label="Buscar habilidades"
            />
          </label>
          {erro && <p className="erro-texto">{erro}</p>}
          <ul className="loja-lista">
            {habilidades.map((h) => {
              const tem = nomes.has(h.nome)
              return (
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
                  {tem ? (
                    <button
                      type="button"
                      className="botao botao-fantasma botao-p"
                      onClick={() => vai(`/w/${ws}/biblioteca/habilidades`)}
                    >
                      <Icone nome="ok" tamanho={14} /> No time
                    </button>
                  ) : (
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
                  )}
                </li>
              )
            })}
          </ul>
        </>
      )}

      {aba === 'apps' && <CatalogoApps conectar={setConectar} />}
      {conectar && <ConectarApp app={conectar} fecha={() => setConectar(null)} />}
    </PaginaComAbas>
  )
}

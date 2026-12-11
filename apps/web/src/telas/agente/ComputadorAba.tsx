import type { Agente as Ag } from '@broto/tipos'
import { useEffect, useState } from 'react'
import { type Arquivo, api } from '../../api'
import { useEstado } from '../../store'
import { Botao, Vazio } from '../../ui/base'
import { Icone } from '../../ui/Icone'

export function ComputadorAba({ agente }: { agente: Ag }) {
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

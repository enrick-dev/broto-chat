import type { Agente as Ag, Memoria } from '@broto/tipos'
import { useEffect, useState } from 'react'
import { api } from '../../api'
import { ouveAvisos, useEstado } from '../../store'
import { Botao, quando } from '../../ui/base'
import { Icone } from '../../ui/Icone'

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

import { type FormEvent, useCallback, useEffect, useState } from 'react'
import { api, type Nuvens } from '../../api'
import { Botao } from '../../ui/base'
import { Escolha } from '../../ui/Escolha'
import { Icone } from '../../ui/Icone'

/** Criar uma VPS na conta da pessoa: provedor, região, tamanho e a chave da API (vai para o cofre). */
export function NovaNaNuvem({ ws, pronto }: { ws: string; pronto: () => void }) {
  const [nuvens, setNuvens] = useState<Nuvens | null>(null)
  const [prov, setProv] = useState('')
  const [regiao, setRegiao] = useState('')
  const [tamanho, setTamanho] = useState('')
  const [nome, setNome] = useState('')
  const [chave, setChave] = useState('')
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const carrega = useCallback(
    () =>
      api
        .nuvens(ws)
        .then((n) => {
          setNuvens(n)
          setProv((p) => p || n.provedores[0]?.id || '')
        })
        .catch((e) => setErro((e as Error).message)),
    [ws],
  )
  useEffect(() => {
    carrega()
  }, [carrega])
  if (!nuvens) return erro ? <p className="erro-texto">{erro}</p> : null
  const p = nuvens.provedores.find((x) => x.id === prov)
  if (!p) return null

  const guardaChave = async () => {
    setErro('')
    setOcupado(true)
    try {
      await api.criaItemCofre(ws, {
        tipo: 'chave',
        nome: p.chave,
        valor: chave.trim(),
        site: '',
        usuario: '',
        descricao: `Chave da API da ${p.nome}, para criar máquinas`,
        agentes: [],
      })
      setChave('')
      await carrega()
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setOcupado(false)
    }
  }
  const cria = async (e: FormEvent) => {
    e.preventDefault()
    setErro('')
    setOcupado(true)
    try {
      await api.criaMaquina(ws, {
        nome: nome.trim() || `VPS na ${p.nome}`,
        tipo: 'nuvem',
        provedor: p.id,
        regiao: regiao || p.regioes[0]?.id || '',
        tamanho: tamanho || p.tamanhos[0]?.id || '',
      })
      pronto()
    } catch (x) {
      setErro((x as Error).message)
    } finally {
      setOcupado(false)
    }
  }
  return (
    <form className="cartao nova-nuvem" onSubmit={cria}>
      <div className="segmentado">
        {nuvens.provedores.map((x) => (
          <button
            key={x.id}
            type="button"
            aria-pressed={x.id === prov}
            className={x.id === prov ? 'sel' : ''}
            onClick={() => {
              setProv(x.id)
              setRegiao('')
              setTamanho('')
            }}
          >
            {x.nome}
          </button>
        ))}
      </div>
      {!nuvens.publico && (
        <p className="nova-nuvem-aviso pequeno">
          Este servidor está num endereço local. A VPS precisa chegar até ele: rode o broto.chat com
          PUBLIC_URL num endereço público (um domínio ou o IP da sua VPS).
        </p>
      )}
      {p.temChave ? (
        <p className="discreto pequeno">
          <Icone nome="cadeado" tamanho={12} /> A chave da {p.nome} está no cofre ({p.chave}).
        </p>
      ) : (
        <div className="nova-nuvem-chave">
          <label className="pequeno" htmlFor="chave-nuvem">
            Chave da API da {p.nome}. Vai para o cofre como <code>{p.chave}</code>, sem agente nenhum com
            acesso.
          </label>
          <div className="linha">
            <input
              id="chave-nuvem"
              type="password"
              autoComplete="off"
              value={chave}
              onChange={(e) => setChave(e.target.value)}
              placeholder={p.id === 'digitalocean' ? 'dop_v1_…' : 'token do projeto'}
            />
            <Botao pequeno disabled={!chave.trim() || ocupado} onClick={guardaChave} icone="cadeado">
              Guardar
            </Botao>
          </div>
        </div>
      )}
      <div className="nova-nuvem-campos">
        <input
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          placeholder={`VPS na ${p.nome}`}
          aria-label="Nome da máquina"
          maxLength={60}
        />
        <Escolha
          rotulo="Região"
          valor={regiao || p.regioes[0]?.id || ''}
          opcoes={p.regioes.map((r) => ({ valor: r.id, rotulo: r.nome }))}
          muda={setRegiao}
        />
        <Escolha
          rotulo="Tamanho"
          valor={tamanho || p.tamanhos[0]?.id || ''}
          opcoes={p.tamanhos.map((t) => ({ valor: t.id, rotulo: t.nome }))}
          muda={setTamanho}
        />
      </div>
      <div className="linha">
        <span className="discreto pequeno">
          Ubuntu com tela e navegador, cobrada pela {p.nome}. Remover a máquina aqui apaga a VPS.
        </span>
        <span className="espaco" />
        <Botao tipo="principal" type="submit" disabled={ocupado || !p.temChave || !nuvens.publico}>
          {ocupado ? 'Criando…' : 'Criar VPS'}
        </Botao>
      </div>
      {erro && <p className="erro-texto">{erro}</p>}
    </form>
  )
}

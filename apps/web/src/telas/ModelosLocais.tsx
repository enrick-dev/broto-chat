import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { api, ErroApi } from '../api'
import { useEstado } from '../store'
import { Botao } from '../ui/base'
import { Icone } from '../ui/Icone'

export type CapacidadeLocal = 'bom_com_ferramentas' | 'so_conversa' | 'nao_testado'

export interface ModeloLocal {
  id: string
  capacidade?: CapacidadeLocal
  /** Há aviso de memória para este modelo (vem de `avisoDeHardware`). */
  aviso?: string
}

export interface RuntimeEncontrado {
  nome: string
  base: string
  modelos: ModeloLocal[]
}

export interface ResultadoModelosLocais {
  runtimes: RuntimeEncontrado[]
  /** RAM total da máquina em GB, se o servidor souber. */
  ramGb?: number
}

/** Onde os dados vêm: a rota real do servidor liga aqui sem mudar a tela. */
export interface FonteModelosLocais {
  procura: () => Promise<ResultadoModelosLocais>
  testa: (base: string, modelo: string) => Promise<CapacidadeLocal>
}

type Busca =
  | { estado: 'procurando' }
  | { estado: 'erro' }
  | { estado: 'indisponivel' }
  | { estado: 'ok'; dados: ResultadoModelosLocais }

/** "http://127.0.0.1:11434/v1" vira "127.0.0.1:11434". */
export function enderecoCurto(base: string): string {
  return base.replace(/^https?:\/\//, '').replace(/\/.*$/, '')
}

export function textoAviso(ramGb?: number): string {
  return `Este modelo é pesado para a sua memória${ramGb ? ` (${ramGb} GB)` : ''}. Pode ficar lento.`
}

const SELO: Record<CapacidadeLocal, { papel: string; icone: string; texto: string; dica: string }> = {
  bom_com_ferramentas: {
    papel: 'pronto',
    icone: 'ok',
    texto: 'Bom com ferramentas',
    dica: 'Respondeu a uma chamada de ferramenta de teste.',
  },
  so_conversa: {
    papel: 'agendado',
    icone: 'conversa',
    texto: 'Só conversa',
    dica: 'Conversa bem, mas não usou a ferramenta de teste.',
  },
  nao_testado: {
    papel: 'neutro',
    icone: 'ajuda',
    texto: 'Não testado',
    dica: 'Ainda não testamos este modelo.',
  },
}

/** O selo diz a capacidade com ícone e texto; a cor vai só no ícone, na borda e num fundo suave. */
export function SeloCapacidade({
  capacidade,
  testando,
}: {
  capacidade: CapacidadeLocal
  testando?: boolean
}) {
  if (testando)
    return (
      <span className="selo-modelo papel-neutro" role="status">
        <span className="girando pequeno" aria-hidden="true" />
        Testando…
      </span>
    )
  const s = SELO[capacidade]
  return (
    <span className={`selo-modelo papel-${s.papel}`} title={s.dica}>
      <Icone nome={s.icone} tamanho={12} />
      {s.texto}
      <span className="so-leitor">. {s.dica}</span>
    </span>
  )
}

function LinhaModelo({
  modelo,
  ramGb,
  aoTestar,
}: {
  modelo: ModeloLocal
  ramGb?: number
  aoTestar: () => Promise<CapacidadeLocal>
}) {
  const [capacidade, setCapacidade] = useState<CapacidadeLocal>(modelo.capacidade ?? 'nao_testado')
  const [testando, setTestando] = useState(false)
  const [falhou, setFalhou] = useState(false)
  const [anuncio, setAnuncio] = useState('')
  const testa = async () => {
    setTestando(true)
    setFalhou(false)
    setAnuncio('')
    try {
      const r = await aoTestar()
      setCapacidade(r)
      // Falha do teste nunca vira rótulo falso: volta a "não testado" com o aviso.
      if (r === 'nao_testado') setFalhou(true)
      else setAnuncio(`${modelo.id}: ${SELO[r].texto}.`)
    } catch {
      setCapacidade('nao_testado')
      setFalhou(true)
    } finally {
      setTestando(false)
    }
  }
  return (
    <li className="modelo-local">
      <div className="modelo-local-linha">
        <span className="modelo-local-nome">{modelo.id}</span>
        <span className="modelo-local-acoes">
          <SeloCapacidade capacidade={capacidade} testando={testando} />
          {capacidade === 'nao_testado' && (
            <Botao
              pequeno
              disabled={testando}
              onClick={() => void testa()}
              aria-label={`Testar ${modelo.id}`}
            >
              Testar
            </Botao>
          )}
        </span>
      </div>
      <span className="so-leitor" role="status">
        {anuncio}
      </span>
      {falhou && (
        <p className="modelo-local-falha pequeno discreto" role="status">
          Não conseguimos testar. Tente de novo.
        </p>
      )}
      {modelo.aviso && (
        <p className="modelo-local-aviso pequeno">
          <Icone nome="aviso" tamanho={14} />
          {textoAviso(ramGb)}
        </p>
      )}
    </li>
  )
}

/** Conteúdo do cartão em cada estado. Separado para testar sem rede. */
export function CorpoModelosLocais({
  busca,
  fonte,
  aoProcurar,
}: {
  busca: Busca
  fonte: FonteModelosLocais
  aoProcurar: () => void
}) {
  if (busca.estado === 'indisponivel') return null
  if (busca.estado === 'procurando')
    return (
      <p className="modelos-locais-estado" role="status" aria-live="polite">
        <span className="girando" aria-hidden="true" />
        Procurando Ollama e LM Studio…
      </p>
    )
  if (busca.estado === 'erro')
    return (
      <div className="modelos-locais-erro" role="alert">
        <Icone nome="aviso" tamanho={18} />
        <div>
          <p>Não deu para procurar agora.</p>
          <p className="discreto pequeno">Tente de novo em instantes.</p>
          <Botao pequeno onClick={aoProcurar}>
            Tentar de novo
          </Botao>
        </div>
      </div>
    )
  const grupos = busca.dados.runtimes.filter((r) => r.modelos.length > 0)
  if (grupos.length === 0)
    return (
      <div className="modelos-locais-vazio">
        <p>Nenhum modelo local por aqui.</p>
        <p className="discreto pequeno">
          Abra o Ollama ou o LM Studio e carregue um modelo. Depois, procure de novo.
        </p>
        <Botao tipo="principal" pequeno onClick={aoProcurar}>
          Procurar de novo
        </Botao>
      </div>
    )
  return (
    <div className="modelos-locais-grupos">
      {grupos.map((r) => (
        <div key={r.base} className="modelos-locais-grupo">
          <h4>
            {r.nome} <span className="discreto">· {enderecoCurto(r.base)}</span>
          </h4>
          <ul>
            {r.modelos.map((m) => (
              <LinhaModelo
                key={m.id}
                modelo={m}
                ramGb={busca.dados.ramGb}
                aoTestar={() => fonte.testa(r.base, m.id)}
              />
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}

/** Fonte padrão: a rota do servidor (ainda por vir) ou, sem ela, erro tratado pela tela. */
export function fonteDoServidor(ws: string): FonteModelosLocais {
  return {
    procura: () => api.modelosLocais(ws),
    testa: (base, modelo) => api.testaModeloLocal(ws, base, modelo),
  }
}

/**
 * "Modelos neste computador": descobre Ollama e LM Studio só quando a tela abre (sem polling) e
 * mostra o que cada modelo sabe fazer. Só olha 127.0.0.1; nada sai do computador.
 */
export function ModelosLocais({ fonte }: { fonte?: FonteModelosLocais }) {
  const ws = useEstado((e) => e.ws) as string
  const f = fonte ?? fonteDoServidor(ws)
  const fRef = useRef(f)
  fRef.current = f
  const titulo = useId()
  const [busca, setBusca] = useState<Busca>({ estado: 'procurando' })
  const procura = useCallback(() => {
    setBusca({ estado: 'procurando' })
    fRef.current
      .procura()
      .then((dados) => setBusca({ estado: 'ok', dados }))
      // Rota ainda não existe no servidor (#254/#273): esconde o bloco em vez de mostrar erro.
      .catch((e) => setBusca({ estado: e instanceof ErroApi && e.status === 404 ? 'indisponivel' : 'erro' }))
  }, [])
  useEffect(() => {
    procura()
  }, [procura])
  if (busca.estado === 'indisponivel') return null
  const vazio = busca.estado === 'ok' && busca.dados.runtimes.every((r) => r.modelos.length === 0)
  return (
    <section className="grupo-ajustes modelos-locais" aria-labelledby={titulo}>
      <header className="modelos-locais-topo">
        <div>
          <h3 id={titulo}>Modelos neste computador</h3>
          <p className="discreto pequeno">Só olhamos o que já roda aqui. Nada sai do seu computador.</p>
        </div>
        {busca.estado !== 'erro' && !vazio && (
          <Botao pequeno disabled={busca.estado === 'procurando'} onClick={procura}>
            Procurar de novo
          </Botao>
        )}
      </header>
      <CorpoModelosLocais busca={busca} fonte={f} aoProcurar={procura} />
    </section>
  )
}

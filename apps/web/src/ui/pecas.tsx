import type { Agente, Aprovacao, Mensagem as Msg, Parte, Passo } from '@broto/tipos'
import { type KeyboardEvent, useEffect, useRef, useState } from 'react'
import { api, erroDaDecisao } from '../api'
import { vai } from '../rota'
import { recarrega, useEstado } from '../store'
import { BotaoAprovar, type ComoAprovou } from './BotaoAprovar'
import { Broto } from './Broto'
import { Botao, Etiqueta, hora, horaMensagem, iniciais } from './base'
import { CartaoDelegacao } from './Delegacao'
import { CartaoProposta, DesfazerMudanca } from './Gestao'
import { Icone } from './Icone'
import { nomeDoModelo } from './Modelo'
import { Texto } from './Texto'

/** 409 na aprovação: traz o pedido na versão nova (#557) */
const atualiza = () => recarrega().catch(() => {})

const RISCO: Record<Aprovacao['risco'], string> = {
  baixo: 'pede aprovação',
  medio: 'pede aprovação',
  alto: 'ação de risco',
}

/**
 * O agente pediu um login ou uma chave: a pessoa digita aqui e o valor vai direto para o cofre.
 * Nada do que se digita volta para a conversa nem para o modelo.
 */
export function FormSegredo({ aprovacao, compacto }: { aprovacao: Aprovacao; compacto?: boolean }) {
  const ws = useEstado((e) => e.ws) as string
  const args = aprovacao.argumentos as { tipo?: string; nome?: string; site?: string; motivo?: string }
  const login = args.tipo === 'login'
  const [usuario, setUsuario] = useState('')
  const [valor, setValor] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  const guarda = async () => {
    if (!valor) return
    setOcupado(true)
    setErro('')
    try {
      await api.guardaSegredo(ws, aprovacao.id, valor, login ? usuario : undefined, aprovacao.versao)
      setValor('')
    } catch (e) {
      setErro(erroDaDecisao(e, atualiza, (e as Error).message))
    } finally {
      setOcupado(false)
    }
  }
  const recusa = async () => {
    setOcupado(true)
    await api
      .decide(ws, aprovacao.id, 'recusada', false, undefined, aprovacao.versao)
      .catch((e) => setErro(erroDaDecisao(e, atualiza, (e as Error).message)))
    setOcupado(false)
  }
  return (
    <form
      className={`form-segredo ${compacto ? 'compacto' : ''}`}
      onSubmit={(e) => {
        e.preventDefault()
        guarda()
      }}
    >
      {!compacto && (
        <p className="discreto pequeno">
          <Icone nome="cadeado" tamanho={12} /> {login ? 'Login' : 'Chave'} <code>{args.nome}</code>
          {args.site ? ` · ${args.site}` : ''}
          {args.motivo ? ` · ${args.motivo}` : ''}
        </p>
      )}
      <div className="linha form-segredo-campos">
        {login && (
          <input
            className="campo"
            placeholder="usuário"
            autoComplete="off"
            value={usuario}
            onChange={(e) => setUsuario(e.target.value)}
            aria-label="Usuário"
          />
        )}
        <input
          className="campo"
          type="password"
          placeholder={login ? 'senha' : 'valor da chave'}
          autoComplete="new-password"
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          aria-label={login ? 'Senha' : 'Valor da chave'}
        />
      </div>
      <div className="linha">
        <span className="discreto pequeno">Vai direto para o cofre; o agente nunca vê.</span>
        <span className="espaco" />
        <Botao pequeno tipo="fantasma" disabled={ocupado} onClick={recusa}>
          Recusar
        </Botao>
        <Botao pequeno tipo="principal" icone="cadeado" disabled={ocupado || !valor} type="submit">
          Guardar no cofre
        </Botao>
      </div>
      {erro && <p className="erro-texto">{erro}</p>}
    </form>
  )
}

export function CartaoAprovacao({
  aprovacao,
  compacto,
  abrir,
}: {
  aprovacao: Aprovacao
  compacto?: boolean
  /** abre a conversa onde o pedido foi feito */
  abrir?: (() => void) | undefined
}) {
  const ws = useEstado((e) => e.ws) as string
  const agente = useEstado((e) => e.painel?.agentes.find((a) => a.id === aprovacao.agenteId))
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  const decide = async (d: 'aprovada' | 'recusada', sempre = false, como?: ComoAprovou) => {
    setOcupado(true)
    setErro('')
    try {
      await api.decide(ws, aprovacao.id, d, sempre, como, aprovacao.versao)
    } catch (e) {
      setErro(erroDaDecisao(e, atualiza, (e as Error).message))
    } finally {
      setOcupado(false)
    }
  }
  const decidida = aprovacao.estado !== 'pendente'
  return (
    <div className={`cartao-aprovacao ${decidida ? 'decidida' : ''} ${compacto ? 'compacto' : ''}`}>
      <div className="linha">
        {decidida ? (
          <Etiqueta
            papel={aprovacao.estado === 'aprovada' ? 'pronto' : 'erro'}
            icone={aprovacao.estado === 'aprovada' ? 'ok' : 'x'}
          >
            {aprovacao.estado === 'aprovada' ? 'aprovado' : 'recusado'}
          </Etiqueta>
        ) : (
          <Etiqueta papel="risco" icone="cadeado">
            {RISCO[aprovacao.risco]}
          </Etiqueta>
        )}
        <span className="discreto">
          {agente?.nome ?? 'Agente'} · {hora(aprovacao.criadoEm)}
        </span>
        {abrir && (
          <>
            <span className="espaco" />
            <button type="button" className="link-botao pequeno" onClick={abrir}>
              Ver na conversa
            </button>
          </>
        )}
      </div>
      <p className="aprovacao-titulo">
        <Texto texto={aprovacao.titulo} />
      </p>
      {aprovacao.resumo && <p className="aprovacao-resumo">{aprovacao.resumo}</p>}
      {aprovacao.motivo && (
        <p className="pedido-motivo">
          <Icone nome="escudo" tamanho={12} /> Pediu porque: {aprovacao.motivo}
        </p>
      )}
      {!decidida && aprovacao.ferramenta === 'cofre_pedir' && <FormSegredo aprovacao={aprovacao} />}
      {!decidida && aprovacao.ferramenta !== 'cofre_pedir' && (
        <div className="linha">
          <BotaoAprovar
            pequeno
            irreversivel={aprovacao.irreversivel}
            disabled={ocupado}
            onAprova={(como) => decide('aprovada', false, como)}
          />
          <Botao pequeno disabled={ocupado} onClick={() => decide('recusada')}>
            Recusar
          </Botao>
          <span className="espaco" />
          {aprovacao.liberavel && !aprovacao.irreversivel && (
            <Botao
              tipo="fantasma"
              pequeno
              disabled={ocupado}
              onClick={() => decide('aprovada', true)}
              title="Esta ferramenta não pede mais aprovação para este agente"
            >
              Aprovar sempre
            </Botao>
          )}
        </div>
      )}
      {erro && <p className="erro-texto">{erro}</p>}
    </div>
  )
}

export function CartaoEntrega({ parte }: { parte: Extract<Parte, { tipo: 'entrega' }> }) {
  const ws = useEstado((e) => e.ws) as string
  return (
    <div className="cartao-entrega">
      <span className="entrega-icone">
        <Icone nome="arquivo" tamanho={20} />
      </span>
      <span className="entrega-textos">
        <span className="entrega-tipo">{parte.formato.toUpperCase()}</span>
        <span className="entrega-titulo">{parte.titulo}</span>
        {parte.resumo && <span className="entrega-resumo">{parte.resumo}</span>}
      </span>
      <a
        className="botao botao-secundario botao-p"
        href={api.urlEntrega(ws, parte.entregaId)}
        target="_blank"
        rel="noreferrer"
      >
        Abrir
      </a>
    </div>
  )
}

/** O agente guardou algo na memória; dá para esquecer ali mesmo. */
export function CartaoMemoria({ parte }: { parte: Extract<Parte, { tipo: 'memoria' }> }) {
  const ws = useEstado((e) => e.ws) as string
  const [esquecida, setEsquecida] = useState(false)
  return (
    <div className={`cartao-memoria ${esquecida ? 'esquecida' : ''}`}>
      <Icone nome="memoria" tamanho={15} />
      <span className="item-textos">
        <span className="memoria-rotulo">{esquecida ? 'Esqueci' : 'Guardei na memória'}</span>
        <span>{parte.texto}</span>
      </span>
      {!esquecida && (
        <button
          type="button"
          className="link-botao pequeno"
          onClick={async () => {
            await api.apagaMemoria(ws, parte.memoriaId).catch(() => {})
            setEsquecida(true)
          }}
        >
          Esquecer
        </button>
      )}
    </div>
  )
}

/** O agente escreveu no cérebro do time; abre a nota. */
export function CartaoPagina({ parte }: { parte: Extract<Parte, { tipo: 'pagina' }> }) {
  const ws = useEstado((e) => e.ws) as string
  return (
    <button
      type="button"
      className="cartao-pagina"
      onClick={() => vai(`/w/${ws}/biblioteca/wiki/${parte.paginaId}`)}
    >
      <Icone nome="biblioteca" tamanho={15} />
      <span className="item-textos">
        <span className="memoria-rotulo">{parte.nova ? 'Nova nota no cérebro' : 'Atualizei o cérebro'}</span>
        <span>{parte.titulo}</span>
      </span>
      <Icone nome="direita" tamanho={14} />
    </button>
  )
}

/** O que um agente mudou sozinho (numa configuração, numa rotina), com antes e depois. */
export function CartaoMudanca({ parte }: { parte: Extract<Parte, { tipo: 'mudanca' }> }) {
  const [desfeita, setDesfeita] = useState(Boolean(parte.desfeita))
  return (
    <div className={`cartao-mudanca ${desfeita ? 'desfeita' : ''}`}>
      <span className="mudanca-titulo">
        {desfeita
          ? 'Desfeito'
          : parte.acao === 'apagar'
            ? 'Removeu'
            : parte.acao === 'criar' ||
                (!parte.acao && (parte.titulo.startsWith('agente ') || parte.titulo.startsWith('rotina ')))
              ? 'Criou'
              : 'Mudou'}
        : {parte.titulo}
      </span>
      <span className="mudanca-linha antes">
        <span>antes</span>
        <code>{parte.antes}</code>
      </span>
      <span className="mudanca-linha depois">
        <span>depois</span>
        <code>{parte.depois}</code>
      </span>
      {parte.motivo && <span className="mudanca-motivo">{parte.motivo}</span>}
      {!desfeita && <DesfazerMudanca parte={parte} aoDesfazer={() => setDesfeita(true)} />}
    </div>
  )
}

export function Passos({ itens, aberto: inicial }: { itens: Passo[]; aberto: boolean }) {
  const [aberto, setAberto] = useState(inicial)
  const icone = { feito: 'ok', rodando: 'relogio', falhou: 'x', esperando: 'cadeado' }
  return (
    <div className="passos">
      <button
        type="button"
        className="passos-botao"
        aria-expanded={aberto}
        onClick={() => setAberto((v) => !v)}
      >
        Como fiz · {itens.length} {itens.length === 1 ? 'passo' : 'passos'}{' '}
        <Icone nome={aberto ? 'baixo' : 'direita'} tamanho={13} />
      </button>
      {aberto && (
        <ol>
          {itens.map((p, i) => (
            <li key={i} className={`passo passo-${p.estado}`}>
              <Icone nome={icone[p.estado]} tamanho={14} />
              <Texto texto={p.texto} />
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

export function Autor({
  tipo,
  id,
  tamanho = 34,
}: {
  tipo: Msg['autorTipo']
  id: string | null
  tamanho?: number
}) {
  const agente = useEstado((e) =>
    tipo === 'agente' ? e.painel?.agentes.find((a) => a.id === id) : undefined,
  )
  const pessoa = useEstado((e) =>
    tipo === 'pessoa' ? e.painel?.membros.find((m) => m.id === id) : undefined,
  )
  if (agente)
    return (
      <Broto
        cor={agente.cor}
        estado={agente.estado}
        expressao={agente.expressao}
        agenteId={agente.id}
        tamanho={tamanho}
      />
    )
  return (
    <span className="avatar-pessoa" style={{ width: tamanho, height: tamanho }}>
      {iniciais(pessoa?.nome ?? '?')}
    </span>
  )
}

export function nomeDoAutor(m: Msg, agentes: Agente[], membros: { id: string; nome: string }[]) {
  if (m.autorTipo === 'agente') return agentes.find((a) => a.id === m.autorId)?.nome ?? 'Agente'
  if (m.autorTipo === 'pessoa') return membros.find((p) => p.id === m.autorId)?.nome ?? 'Pessoa'
  return 'broto.chat'
}

export function Mensagem({
  m,
  aprovacoes,
  abreThread,
  comoFizAberto,
  agrupada,
}: {
  m: Msg
  aprovacoes: Aprovacao[]
  abreThread?: (id: string) => void
  comoFizAberto: boolean
  agrupada?: boolean
}) {
  const painel = useEstado((e) => e.painel)
  const conta = useEstado((e) => e.conta)
  if (!painel) return null
  const nome = nomeDoAutor(m, painel.agentes, painel.membros)
  const eu = conta?.pessoa?.nome.split(' ')[0]?.toLowerCase()
  return (
    <article className={`mensagem ${agrupada ? 'agrupada' : ''}`}>
      <div className="mensagem-avatar">{!agrupada && <Autor tipo={m.autorTipo} id={m.autorId} />}</div>
      <div className="mensagem-corpo">
        {!agrupada && (
          <header>
            <span className="autor">{nome}</span>
            <time dateTime={new Date(m.criadoEm).toISOString()}>{horaMensagem(m.criadoEm)}</time>
          </header>
        )}
        {m.texto && <Texto texto={m.texto} nomes={eu ? [eu] : []} />}
        {m.partes.map((p, i) => {
          if (p.tipo === 'passos') return <Passos key={i} itens={p.itens} aberto={comoFizAberto} />
          if (p.tipo === 'entrega') return <CartaoEntrega key={i} parte={p} />
          if (p.tipo === 'aprovacao') {
            const ap = aprovacoes.find((a) => a.id === p.aprovacaoId)
            return ap ? <CartaoAprovacao key={i} aprovacao={ap} /> : null
          }
          if (p.tipo === 'mudanca') return <CartaoMudanca key={i} parte={p} />
          if (p.tipo === 'proposta') return <CartaoProposta key={i} id={p.propostaId} />
          if (p.tipo === 'memoria') return <CartaoMemoria key={i} parte={p} />
          if (p.tipo === 'pagina') return <CartaoPagina key={i} parte={p} />
          if (p.tipo === 'delegacao') return <CartaoDelegacao key={i} delegacaoId={p.delegacaoId} />
          if (p.tipo === 'erro')
            return (
              <div key={i} className="cartao-erro">
                <Icone nome="aviso" tamanho={16} />
                <span>Não consegui terminar: {p.texto}</span>
              </div>
            )
          return null
        })}
        {abreThread && m.respostas ? (
          <button type="button" className="botao-thread" onClick={() => abreThread(m.id)}>
            {m.respostas} {m.respostas === 1 ? 'resposta' : 'respostas'}
          </button>
        ) : null}
      </div>
      {abreThread && (
        <div className="mensagem-acoes">
          <button
            type="button"
            aria-label="Responder em thread"
            title="Responder em thread"
            onClick={() => abreThread(m.id)}
          >
            <Icone nome="conversa" tamanho={15} />
          </button>
        </div>
      )}
    </article>
  )
}

/** Campo de mensagem: Enter envia, Shift+Enter quebra linha, @ sugere agentes. */
export function Composer({
  para,
  envia,
  agente,
  placeholder,
  onDigitando,
}: {
  para: string
  envia: (t: string) => Promise<void>
  agente?: Agente | null
  placeholder?: string
  /** avisa quando a pessoa começa e para de escrever (o Broto da conversa presta atenção) */
  onDigitando?: (sim: boolean) => void
}) {
  const agentes = useEstado((e) => e.painel?.agentes)
  const habilidades = useEstado((e) => e.painel?.habilidades)
  const [texto, setTexto] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')
  const ref = useRef<HTMLTextAreaElement>(null)
  const mencao = texto.match(/@([\p{L}\d_-]*)$/u)?.[1]
  const sugestoes =
    mencao !== undefined
      ? (agentes ?? []).filter((a) => a.nome.toLowerCase().startsWith(mencao.toLowerCase())).slice(0, 5)
      : []
  // "/" no começo da mensagem: habilidades salvas
  const barra = texto.match(/^\/([a-z0-9-]*)$/)?.[1]
  const skills =
    barra !== undefined
      ? (habilidades ?? [])
          .filter((h) => (!h.agenteId || h.agenteId === agente?.id) && h.nome.startsWith(barra))
          .slice(0, 6)
      : []

  // escrevendo: liga na hora, desliga depois de 1,5 s sem tecla ou com o campo vazio
  const avisa = useRef(onDigitando)
  avisa.current = onDigitando
  useEffect(() => {
    if (!texto.trim()) {
      avisa.current?.(false)
      return
    }
    avisa.current?.(true)
    const t = setTimeout(() => avisa.current?.(false), 1500)
    return () => clearTimeout(t)
  }, [texto])

  // biome-ignore lint/correctness/useExhaustiveDependencies: a altura acompanha o texto
  useEffect(() => {
    const t = ref.current
    if (!t) return
    t.style.height = 'auto'
    t.style.height = `${Math.min(t.scrollHeight, 220)}px`
  }, [texto])

  const manda = async () => {
    const t = texto.trim()
    if (!t || enviando) return
    setEnviando(true)
    setErro('')
    try {
      await envia(t)
      setTexto('')
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setEnviando(false)
      ref.current?.focus()
    }
  }
  const tecla = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      if (sugestoes[0]) setTexto(texto.replace(/@[\p{L}\d_-]*$/u, `@${sugestoes[0].nome} `))
      else if (skills[0] && texto !== `/${skills[0].nome}`) setTexto(`/${skills[0].nome} `)
      else manda()
    }
  }
  return (
    <div className="composer">
      {sugestoes.length > 0 && (
        <ul className="sugestoes">
          {sugestoes.map((a) => (
            <li key={a.id}>
              <button type="button" onClick={() => setTexto(texto.replace(/@[\p{L}\d_-]*$/u, `@${a.nome} `))}>
                <Broto cor={a.cor} agenteId={a.id} estado={a.estado} expressao={a.expressao} tamanho={20} />{' '}
                {a.nome} <span className="discreto">{a.funcao}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {skills.length > 0 && (
        <ul className="sugestoes">
          {skills.map((h) => (
            <li key={h.id}>
              <button type="button" onClick={() => setTexto(`/${h.nome} `)}>
                <span className="habilidade-icone pequeno">
                  <Icone nome="raio" tamanho={13} />
                </span>
                <code>/{h.nome}</code> <span className="discreto">{h.titulo}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <textarea
        ref={ref}
        rows={1}
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        onKeyDown={tecla}
        placeholder={placeholder ?? `Mensagem para ${para}`}
        aria-label={`Mensagem para ${para}`}
      />
      <div className="composer-barra">
        <button
          type="button"
          className="botao-icone"
          aria-label="Chamar um agente"
          title="Chamar um agente (@)"
          onClick={() => {
            setTexto((t) => `${t}${t && !t.endsWith(' ') ? ' ' : ''}@`)
            ref.current?.focus()
          }}
        >
          <Icone nome="agente" tamanho={17} />
        </button>
        <button
          type="button"
          className="botao-icone"
          aria-label="Usar uma habilidade"
          title="Usar uma habilidade (/)"
          onClick={() => {
            setTexto('/')
            ref.current?.focus()
          }}
        >
          <Icone nome="raio" tamanho={17} />
        </button>
        {agente && (
          <span className="chip-modelo" title="Modelo deste agente">
            <Icone nome="ia" tamanho={13} />
            {nomeDoModelo(agente.provedor, agente.modelo)}
          </span>
        )}
        <span className="espaco" />
        {erro && <span className="erro-texto">{erro}</span>}
        <button
          type="button"
          className="enviar"
          aria-label="Enviar"
          disabled={!texto.trim() || enviando}
          onClick={manda}
        >
          <Icone nome="enviar" tamanho={17} />
        </button>
      </div>
    </div>
  )
}

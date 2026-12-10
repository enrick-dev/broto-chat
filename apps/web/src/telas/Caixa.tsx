import type { ItemCaixa } from '@broto/tipos'
import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api'
import { vai } from '../rota'
import { muda, useEstado } from '../store'
import { Broto } from '../ui/Broto'
import { Botao, iniciais, quando, Vazio } from '../ui/base'
import { Icone } from '../ui/Icone'
import { CartaoAprovacao, FormSegredo } from '../ui/pecas'
import { Texto } from '../ui/Texto'

const FILTROS: [string, string, (i: ItemCaixa) => boolean][] = [
  ['tudo', 'Tudo', () => true],
  ['voce', 'Pede você', (i) => i.pendente],
  ['mencoes', 'Menções', (i) => i.tipo === 'mencao'],
  ['entregas', 'Entregas', (i) => i.tipo === 'entrega' || i.tipo === 'wiki'],
  ['problemas', 'Problemas', (i) => i.tipo === 'falha'],
]

const ICONE: Record<ItemCaixa['tipo'], string> = {
  aprovacao: 'cadeado',
  revisao: 'trabalho',
  mencao: 'conversa',
  falha: 'aviso',
  entrega: 'arquivo',
  wiki: 'biblioteca',
}

/**
 * O número de "precisa de você", o mesmo em todo o app: aprovações e revisões abertas. Antes de a
 * caixa carregar, conta as aprovações do painel.
 */
export const pedeVoce = (c: { itens: ItemCaixa[] } | null, aprovacoes: number) =>
  c ? c.itens.filter((i) => i.pendente).length : aprovacoes

/** Quantos itens a pessoa ainda não viu (pendentes contam sempre). */
export const naoVistos = (c: { itens: ItemCaixa[]; vistaEm: number } | null) =>
  c ? c.itens.filter((i) => i.pendente || i.em > c.vistaEm).length : 0

/**
 * Caixa de entrada: tudo o que aconteceu no time e pode precisar de você, num lugar só.
 * O que pede uma ação fica no topo até ser resolvido; o resto dá para arquivar.
 */
export function Caixa() {
  const ws = useEstado((e) => e.ws) as string
  const caixa = useEstado((e) => e.caixa)
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const aprovacoes = useEstado((e) => e.painel?.aprovacoes) ?? []
  const [filtro, setFiltro] = useState('tudo')
  // o item aberto ao lado (no computador); no celular, abrir vai direto para o lugar
  const [sel, setSel] = useState<string | null>(null)
  const largo = typeof matchMedia === 'function' && matchMedia('(min-width: 64rem)').matches
  // o que era novo quando a tela abriu continua marcado enquanto ela estiver aberta
  const vistaAoAbrir = useRef<number | null>(null)
  if (caixa && vistaAoAbrir.current === null) vistaAoAbrir.current = caixa.vistaEm

  const carregada = caixa !== null
  useEffect(() => {
    if (!carregada) return
    const t = setTimeout(() => {
      api
        .caixaVista(ws)
        .then((c) => muda(() => ({ caixa: c })))
        .catch(() => {})
    }, 1500)
    return () => clearTimeout(t)
  }, [ws, carregada])

  const itens = useMemo(() => {
    const f = FILTROS.find(([k]) => k === filtro)?.[2] ?? (() => true)
    return (caixa?.itens ?? []).filter(f)
  }, [caixa, filtro])

  if (!caixa) return <div className="pagina carregando" />

  const vista = vistaAoAbrir.current ?? 0
  const pede = itens.filter((i) => i.pendente)
  const novos = itens.filter((i) => !i.pendente && i.em > vista)
  const antes = itens.filter((i) => !i.pendente && i.em <= vista)
  const arquiva = async (chaves: string[]) => {
    if (!chaves.length) return
    // some na hora; o servidor confirma
    muda((e) =>
      e.caixa ? { caixa: { ...e.caixa, itens: e.caixa.itens.filter((i) => !chaves.includes(i.chave)) } } : {},
    )
    const c = await api.caixaArquiva(ws, chaves).catch(() => null)
    if (c) muda(() => ({ caixa: c }))
  }
  const abre = (i: ItemCaixa) => {
    const a = i.alvo
    if (a.tela === 'conversa') vai(`/w/${ws}/c/${a.conversaId}${a.threadId ? `/t/${a.threadId}` : ''}`)
    else if (a.tela === 'aprovar') {
      // o pedido mora na conversa onde o agente parou
      const ap = aprovacoes.find((x) => x.id === a.aprovacaoId)
      vai(`/w/${ws}${ap?.conversaId ? `/c/${ap.conversaId}` : '/caixa'}`)
    } else if (a.tela === 'tarefa') vai(`/w/${ws}/trabalho/tarefas`)
    else if (a.tela === 'entrega') vai(`/w/${ws}/biblioteca/arquivos`)
    else vai(`/w/${ws}/biblioteca/wiki/${a.paginaId}`)
  }

  const ordem = [...pede, ...novos, ...antes]
  const aberto = ordem.find((i) => i.chave === sel) ?? null
  const escolhe = (i: ItemCaixa) => (largo ? setSel(i.chave) : abre(i))

  const linha = (i: ItemCaixa) => {
    const ag = agentes.find((a) => a.id === i.agenteId)
    const novo = !i.pendente && i.em > vista
    return (
      <li
        key={i.chave}
        className={`caixa-item caixa-${i.tipo} ${novo ? 'novo' : ''} ${sel === i.chave ? 'sel' : ''}`}
      >
        <span className="caixa-quem">
          {ag ? (
            <Broto cor={ag.cor} estado={ag.estado} expressao={ag.expressao} agenteId={ag.id} tamanho={40} />
          ) : (
            <span className="avatar-pessoa">{iniciais(i.autor)}</span>
          )}
          <span className="caixa-tipo">
            <Icone nome={ICONE[i.tipo]} tamanho={11} />
          </span>
        </span>
        <button type="button" className="caixa-textos" onClick={() => escolhe(i)}>
          <span className="caixa-titulo">{i.titulo}</span>
          <span className="caixa-texto">{i.texto}</span>
        </button>
        <span className="discreto pequeno caixa-quando">{quando(i.em)}</span>
        <span className="caixa-lado">
          {i.alvo.tela === 'aprovar' ? (
            <Aprovar id={i.alvo.aprovacaoId} />
          ) : i.pendente ? (
            <Botao pequeno tipo="secundario" onClick={() => abre(i)}>
              Revisar
            </Botao>
          ) : (
            <button
              type="button"
              className="botao-icone caixa-arquivar"
              aria-label="Arquivar"
              title="Arquivar"
              onClick={() => arquiva([i.chave])}
            >
              <Icone nome="ok" tamanho={15} />
            </button>
          )}
        </span>
      </li>
    )
  }

  return (
    <div className={`pagina caixa ${aberto ? 'com-previa' : ''}`}>
      <TeclasCaixa
        ordem={ordem}
        sel={sel}
        setSel={setSel}
        abre={abre}
        arquiva={(i) => !i.pendente && arquiva([i.chave])}
      />
      <header className="pagina-topo">
        <div>
          <h1>Caixa de entrada</h1>
          <p className="discreto">
            O que pede você, menções, entregas e problemas dos últimos 14 dias. Os agentes trabalham; você só
            olha o que importa.
          </p>
        </div>
        {antes.length + novos.length > 0 && (
          <Botao
            pequeno
            tipo="fantasma"
            icone="ok"
            onClick={() => arquiva([...novos, ...antes].map((i) => i.chave))}
          >
            Arquivar tudo
          </Botao>
        )}
      </header>
      <div className="filtros margem-baixo">
        {FILTROS.map(([k, t, f]) => {
          const n = caixa.itens.filter(f).length
          return (
            <button
              key={k}
              type="button"
              className={`pilula ${filtro === k ? 'sel' : ''}`}
              aria-pressed={filtro === k}
              onClick={() => setFiltro(k)}
            >
              {t}
              {n > 0 && <span className="discreto"> {n}</span>}
            </button>
          )
        })}
      </div>
      {itens.length === 0 ? (
        <Vazio
          titulo="Tudo em dia"
          texto={
            filtro === 'tudo'
              ? 'Nada pede você agora. Quando um agente precisar do seu ok, mencionar você ou entregar algo, aparece aqui.'
              : 'Nada aqui com esse filtro.'
          }
          estado="parado"
        />
      ) : (
        <div className="caixa-corpo">
          <div className="caixa-colunas">
            {pede.length > 0 && (
              <>
                <p className="secao-titulo papel-texto-atencao">PEDE VOCÊ · {pede.length}</p>
                <ul className="caixa-lista">{pede.map(linha)}</ul>
              </>
            )}
            {novos.length > 0 && (
              <>
                <p className="secao-titulo">NOVOS · {novos.length}</p>
                <ul className="caixa-lista">{novos.map(linha)}</ul>
              </>
            )}
            {antes.length > 0 && (
              <>
                <p className="secao-titulo">ANTES</p>
                <ul className="caixa-lista">{antes.map(linha)}</ul>
              </>
            )}
          </div>
          {aberto && (
            <PreviaCaixa
              item={aberto}
              fecha={() => setSel(null)}
              abre={() => abre(aberto)}
              arquiva={() => {
                const i = ordem.indexOf(aberto)
                setSel(ordem[i + 1]?.chave ?? ordem[i - 1]?.chave ?? null)
                arquiva([aberto.chave])
              }}
            />
          )}
        </div>
      )}
    </div>
  )
}

/** j/k andam pela caixa, Enter abre onde aconteceu, e arquiva, Esc fecha a prévia. */
function TeclasCaixa({
  ordem,
  sel,
  setSel,
  abre,
  arquiva,
}: {
  ordem: ItemCaixa[]
  sel: string | null
  setSel: (c: string | null) => void
  abre: (i: ItemCaixa) => void
  arquiva: (i: ItemCaixa) => void
}) {
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement | null
      if (alvo && /^(INPUT|TEXTAREA|SELECT)$/.test(alvo.tagName)) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const i = ordem.findIndex((x) => x.chave === sel)
      const atual = ordem[i]
      // andar pelo teclado tira o foco do último clique, para não ficarem dois destaques
      if (['j', 'k', 'ArrowDown', 'ArrowUp'].includes(e.key))
        (document.activeElement as HTMLElement | null)?.blur()
      if (e.key === 'j' || e.key === 'ArrowDown') {
        e.preventDefault()
        setSel(ordem[Math.min(ordem.length - 1, i + 1)]?.chave ?? null)
      } else if (e.key === 'k' || e.key === 'ArrowUp') {
        e.preventDefault()
        setSel(ordem[Math.max(0, i - 1)]?.chave ?? null)
      } else if (e.key === 'Enter' && atual) abre(atual)
      else if (e.key === 'e' && atual) arquiva(atual)
      else if (e.key === 'Escape') setSel(null)
    }
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  }, [ordem, sel, setSel, abre, arquiva])
  return null
}

/** O item aberto ao lado: o texto inteiro e a ação dele, sem sair da caixa. */
function PreviaCaixa({
  item,
  fecha,
  abre,
  arquiva,
}: {
  item: ItemCaixa
  fecha: () => void
  abre: () => void
  arquiva: () => void
}) {
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const aprovacoes = useEstado((e) => e.painel?.aprovacoes) ?? []
  const [resposta, setResposta] = useState('')
  const [enviado, setEnviado] = useState(false)
  // biome-ignore lint/correctness/useExhaustiveDependencies: limpa a resposta ao trocar de item
  useEffect(() => {
    setResposta('')
    setEnviado(false)
  }, [item.chave])
  const ag = agentes.find((a) => a.id === item.agenteId)
  const a = item.alvo
  const ap = a.tela === 'aprovar' ? aprovacoes.find((x) => x.id === a.aprovacaoId) : undefined
  const responde = async () => {
    if (a.tela !== 'conversa' || !resposta.trim()) return
    await api.envia(ws, a.conversaId, resposta.trim(), a.threadId ?? null).catch(() => {})
    setResposta('')
    setEnviado(true)
  }
  const rotuloAbrir =
    a.tela === 'conversa' || a.tela === 'aprovar'
      ? 'Abrir a conversa'
      : a.tela === 'tarefa'
        ? 'Abrir a tarefa'
        : a.tela === 'entrega'
          ? 'Abrir o arquivo'
          : 'Abrir a página'
  return (
    <aside className="caixa-previa" aria-label="Item aberto">
      <header className="caixa-previa-topo">
        {ag ? (
          <Broto cor={ag.cor} estado={ag.estado} expressao={ag.expressao} agenteId={ag.id} tamanho={52} />
        ) : (
          <span className="avatar-pessoa">{iniciais(item.autor)}</span>
        )}
        <span className="item-textos">
          <strong>{item.autor}</strong>
          <span className="discreto pequeno">{quando(item.em)}</span>
        </span>
        <span className="espaco" />
        <button
          type="button"
          className="botao-icone"
          aria-label="Fechar (Esc)"
          title="Fechar (Esc)"
          onClick={fecha}
        >
          <Icone nome="x" tamanho={15} />
        </button>
      </header>
      <h2 className="caixa-previa-titulo">{item.titulo}</h2>
      <div className="caixa-previa-texto">
        <Texto texto={item.texto} />
      </div>
      {ap && ap.estado === 'pendente' && <CartaoAprovacao aprovacao={ap} />}
      {a.tela === 'entrega' && (
        <a
          className="botao botao-secundario"
          href={api.urlEntrega(ws, a.entregaId)}
          target="_blank"
          rel="noreferrer"
        >
          <Icone nome="arquivo" tamanho={15} /> Ver o arquivo
        </a>
      )}
      {a.tela === 'conversa' && (
        <form
          className="caixa-previa-resposta"
          onSubmit={(e) => {
            e.preventDefault()
            responde()
          }}
        >
          <textarea
            value={resposta}
            onChange={(e) => setResposta(e.target.value)}
            placeholder={a.threadId ? 'Responder na thread' : 'Responder na conversa'}
            rows={3}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                responde()
              }
            }}
          />
          <div className="linha">
            {enviado && <span className="papel-texto-pronto pequeno">Enviado.</span>}
            <span className="espaco" />
            <Botao pequeno tipo="principal" icone="enviar" type="submit" disabled={!resposta.trim()}>
              Responder
            </Botao>
          </div>
        </form>
      )}
      <footer className="caixa-previa-acoes">
        <Botao pequeno tipo="secundario" icone="externo" onClick={abre}>
          {rotuloAbrir} <kbd>↵</kbd>
        </Botao>
        {!item.pendente && (
          <Botao pequeno tipo="fantasma" icone="ok" onClick={arquiva}>
            Arquivar <kbd>E</kbd>
          </Botao>
        )}
      </footer>
      <p className="discreto pequeno caixa-previa-dica">
        <kbd>J</kbd> <kbd>K</kbd> para andar pela caixa
      </p>
    </aside>
  )
}

/** Aprovar ou recusar ali mesmo, sem abrir a conversa. */
function Aprovar({ id }: { id: string }) {
  const ws = useEstado((e) => e.ws) as string
  const ap = useEstado((e) => e.painel?.aprovacoes.find((a) => a.id === id))
  const [ocupado, setOcupado] = useState(false)
  const decide = async (d: 'aprovada' | 'recusada') => {
    setOcupado(true)
    await api.decide(ws, id, d).catch(() => {})
    setOcupado(false)
  }
  if (ap?.ferramenta === 'cofre_pedir') return <FormSegredo aprovacao={ap} compacto />
  return (
    <span className="linha">
      <Botao pequeno tipo="principal" icone="ok" disabled={ocupado} onClick={() => decide('aprovada')}>
        Aprovar
      </Botao>
      <Botao pequeno tipo="fantasma" disabled={ocupado} onClick={() => decide('recusada')}>
        Recusar
      </Botao>
    </span>
  )
}

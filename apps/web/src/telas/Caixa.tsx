import type { ItemCaixa } from '@broto/tipos'
import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api'
import { vai } from '../rota'
import { muda, useEstado } from '../store'
import { Broto } from '../ui/Broto'
import { Botao, iniciais, quando, Vazio } from '../ui/base'
import { Icone } from '../ui/Icone'
import { FormSegredo } from '../ui/pecas'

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

  const linha = (i: ItemCaixa) => {
    const ag = agentes.find((a) => a.id === i.agenteId)
    const novo = !i.pendente && i.em > vista
    return (
      <li key={i.chave} className={`caixa-item caixa-${i.tipo} ${novo ? 'novo' : ''}`}>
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
        <button type="button" className="caixa-textos" onClick={() => abre(i)}>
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
    <div className="pagina caixa">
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
        <>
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
        </>
      )}
    </div>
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

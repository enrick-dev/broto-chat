import type { Agente } from '@broto/tipos'
import { type DragEvent, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { api, type MapaEquipe, type RotinaD } from '../../api'
import { vai } from '../../rota'
import { ouveAvisos, useEstado } from '../../store'
import { avisa, avisaErro } from '../../ui/Avisos'
import { Broto } from '../../ui/Broto'
import { AvatarPessoa } from '../../ui/Gente'
import { Icone } from '../../ui/Icone'
import { estaTrabalhando, gerencio } from './comum'

const TIPO = 'application/x-broto-mapa'

/**
 * O mapa: em que canal cada agente trabalha, quem cuida dele e quem pediu ajuda a quem hoje
 * (as linhas tracejadas). Arrastar um agente de um canal para outro muda onde ele trabalha.
 */
export function Mapa() {
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const [mapa, setMapa] = useState<MapaEquipe | null>(null)
  const [rotinas, setRotinas] = useState<RotinaD[]>([])
  const [destaque, setDestaque] = useState<string | null>(null)
  const [outros, setOutros] = useState(false)
  const area = useRef<HTMLDivElement>(null)
  const [linhas, setLinhas] = useState<{ d: string; titulo: string; chave: string }[]>([])

  const carrega = useCallback(
    () =>
      api
        .mapa(ws)
        .then(setMapa)
        .catch(() => {}),
    [ws],
  )
  useEffect(() => {
    carrega()
    api
      .rotinas(ws)
      .then(setRotinas)
      .catch(() => {})
    return ouveAvisos((a) => {
      if (a.tipo === 'conversa') carrega()
    })
  }, [carrega, ws])

  // as linhas de quem pediu ajuda: do primeiro cartão de um ao primeiro cartão do outro
  const desenha = useCallback(() => {
    const el = area.current
    if (!el || !mapa) return
    const base = el.getBoundingClientRect()
    const centro = (id: string) => {
      const c = el.querySelector<HTMLElement>(`[data-agente="${id}"]`)
      if (!c) return null
      const r = c.getBoundingClientRect()
      return {
        x: r.left - base.left + el.scrollLeft,
        y: r.top - base.top + el.scrollTop,
        w: r.width,
        h: r.height,
      }
    }
    const novas: typeof linhas = []
    for (const a of mapa.ajudas) {
      const de = centro(a.de)
      const para = centro(a.para)
      if (!de || !para) continue
      const esq = de.x < para.x
      const x1 = esq ? de.x + de.w : de.x
      const x2 = esq ? para.x : para.x + para.w
      const y1 = de.y + de.h / 2
      const y2 = para.y + para.h / 2
      const mesma = Math.abs(de.x - para.x) < 20
      const d = mesma
        ? `M ${de.x + de.w} ${y1} C ${de.x + de.w + 40} ${y1}, ${para.x + para.w + 40} ${y2}, ${para.x + para.w} ${y2}`
        : `M ${x1} ${y1} C ${(x1 + x2) / 2} ${y1}, ${(x1 + x2) / 2} ${y2}, ${x2} ${y2}`
      const nome = (id: string) => painel?.agentes.find((x) => x.id === id)?.nome ?? '?'
      novas.push({
        d,
        chave: `${a.de}>${a.para}`,
        titulo: `${nome(a.de)} pediu ajuda a ${nome(a.para)} ${a.vezes === 1 ? 'uma vez' : `${a.vezes} vezes`} nas últimas 24 horas`,
      })
    }
    setLinhas(novas)
  }, [mapa, painel?.agentes])

  useLayoutEffect(() => {
    desenha()
    const el = area.current
    if (!el) return
    const ro = new ResizeObserver(desenha)
    ro.observe(el)
    return () => ro.disconnect()
  }, [desenha])

  if (!painel) return null
  if (!mapa) return <p className="discreto carregando-equipe">Desenhando o mapa…</p>

  const comAgentes = mapa.canais.filter((c) =>
    c.agentes.some((id) => painel.agentes.some((a) => a.id === id)),
  )
  const semAgentes = mapa.canais.filter((c) => !comAgentes.includes(c))
  const responsaveis = painel.membros.filter((m) => painel.agentes.some((a) => a.responsavelId === m.id))
  const semCanal = painel.agentes.filter((a) => !mapa.canais.some((c) => c.agentes.includes(a.id)))

  const move = async (agenteId: string, de: string | null, para: string | null) => {
    const a = painel.agentes.find((x) => x.id === agenteId)
    if (!a || de === para) return
    const canal = (id: string | null) => mapa.canais.find((c) => c.id === id)?.nome
    if (para && mapa.canais.find((c) => c.id === para)?.agentes.includes(a.id)) {
      avisa(`${a.nome} já está em #${canal(para)}.`)
      return
    }
    if (!gerencio(painel, eu, a) && !painel.permissoes.includes('canais.gerenciar'))
      return avisa(`Só quem cuida de ${a.nome} muda os canais dele.`, { erro: true })
    try {
      await api.moveNoMapa(ws, { agenteId: a.id, de, para })
      await carrega()
      avisa(
        para
          ? de
            ? `${a.nome} foi de #${canal(de)} para #${canal(para)}.`
            : `${a.nome} entrou em #${canal(para)}.`
          : `${a.nome} saiu de #${canal(de)}.`,
        {
          desfazer: async () => {
            await api.moveNoMapa(ws, { agenteId: a.id, de: para, para: de })
            await carrega()
          },
        },
      )
    } catch (e) {
      avisaErro(e)
    }
  }

  return (
    <section className="mapa-equipe">
      <p className="discreto mapa-lead">
        Quem cuida dos agentes, os canais onde eles estão e o que cada um faz. As linhas tracejadas são
        agentes que pediram ajuda um ao outro no último dia. Arraste um agente para outro canal para mudar
        onde ele trabalha; segure <kbd>⌥</kbd> para colocar sem tirar de onde está.
      </p>
      {responsaveis.length > 0 && (
        <fieldset className="mapa-faixa" aria-label="Quem cuida dos agentes">
          <span className="mapa-faixa-titulo">Quem cuida</span>
          {responsaveis.map((m) => {
            const n = painel.agentes.filter((a) => a.responsavelId === m.id).length
            return (
              <button
                key={m.id}
                type="button"
                className={`mapa-pessoa ${destaque === m.id ? 'sel' : ''}`}
                onMouseEnter={() => setDestaque(m.id)}
                onMouseLeave={() => setDestaque(null)}
                onFocus={() => setDestaque(m.id)}
                onBlur={() => setDestaque(null)}
                onClick={() => setDestaque((d) => (d === m.id ? null : m.id))}
              >
                <AvatarPessoa nome={m.nome} tamanho={22} voce={m.id === eu} />
                <span>
                  <strong>{m.id === eu ? 'Você' : m.nome.split(' ')[0]}</strong>
                  <span className="discreto pequeno">
                    {' '}
                    · {n} {n === 1 ? 'agente' : 'agentes'}
                  </span>
                </span>
              </button>
            )
          })}
          {mapa.ajudas.length > 0 && (
            <span className="mapa-legenda discreto pequeno">
              <svg width="26" height="8" aria-hidden="true">
                <path d="M1 4 H25" className="mapa-linha" />
              </svg>
              pediu ajuda hoje
            </span>
          )}
        </fieldset>
      )}
      <div ref={area} className={`mapa-area ${destaque ? 'com-destaque' : ''}`} onScroll={desenha}>
        <svg className="mapa-linhas" aria-hidden="true">
          <defs>
            <marker
              id="seta-ajuda"
              viewBox="0 0 8 8"
              refX="7"
              refY="4"
              markerWidth="7"
              markerHeight="7"
              orient="auto"
            >
              <path d="M0 0 L8 4 L0 8 z" className="mapa-seta" />
            </marker>
          </defs>
          {linhas.map((l) => (
            <path key={l.chave} d={l.d} className="mapa-linha" markerEnd="url(#seta-ajuda)">
              <title>{l.titulo}</title>
            </path>
          ))}
        </svg>
        {comAgentes.map((c) => (
          <ColunaCanal
            key={c.id}
            id={c.id}
            nome={c.nome}
            agentes={c.agentes
              .map((id) => painel.agentes.find((a) => a.id === id))
              .filter((a): a is Agente => !!a)}
            destaque={destaque}
            move={move}
            rotinas={rotinas}
            abre={() => vai(`/w/${ws}/c/${c.id}`)}
          />
        ))}
        {semCanal.length > 0 && (
          <ColunaCanal
            id={null}
            nome="Sem canal"
            agentes={semCanal}
            destaque={destaque}
            move={move}
            rotinas={rotinas}
          />
        )}
        {comAgentes.length === 0 && semCanal.length === 0 && (
          <p className="discreto">Coloque um agente num canal e ele aparece aqui, com quem cuida dele.</p>
        )}
      </div>
      {semAgentes.length > 0 && (
        <div className="mapa-outros">
          <button type="button" className="link-botao pequeno" onClick={() => setOutros((v) => !v)}>
            <Icone nome={outros ? 'baixo' : 'direita'} tamanho={12} /> Outros canais · {semAgentes.length}
          </button>
          {outros && (
            <div className="mapa-outros-lista">
              {semAgentes.map((c) => (
                <AlvoCanal key={c.id} id={c.id} nome={c.nome} move={move} />
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  )
}

const dadosArrasto = (e: DragEvent): { agenteId: string; de: string | null } | null => {
  try {
    return JSON.parse(e.dataTransfer.getData(TIPO))
  } catch {
    return null
  }
}

function useSolta(id: string | null, move: (a: string, de: string | null, para: string | null) => void) {
  const [sobre, setSobre] = useState(false)
  return {
    sobre,
    props: {
      onDragOver: (e: DragEvent) => {
        if (!e.dataTransfer.types.includes(TIPO)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = e.altKey ? 'copy' : 'move'
        setSobre(true)
      },
      onDragLeave: () => setSobre(false),
      onDrop: (e: DragEvent) => {
        setSobre(false)
        const d = dadosArrasto(e)
        if (!d) return
        e.preventDefault()
        // ⌥: só coloca, sem tirar de onde estava
        move(d.agenteId, e.altKey ? null : d.de, id)
      },
    },
  }
}

function AlvoCanal({
  id,
  nome,
  move,
}: {
  id: string
  nome: string
  move: (a: string, de: string | null, para: string | null) => void
}) {
  const solta = useSolta(id, move)
  return (
    <span className={`chip-canal alvo ${solta.sobre ? 'alvo-drop' : ''}`} {...solta.props}>
      # {nome}
    </span>
  )
}

function ColunaCanal({
  id,
  nome,
  agentes,
  destaque,
  move,
  abre,
  rotinas,
}: {
  id: string | null
  nome: string
  agentes: Agente[]
  rotinas: RotinaD[]
  destaque: string | null
  move: (a: string, de: string | null, para: string | null) => void
  abre?: () => void
}) {
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const execucoes = useEstado((e) => e.execucoes)
  const solta = useSolta(id, move)
  if (!painel) return null
  return (
    <div
      className={`mapa-coluna ${solta.sobre ? 'alvo-drop' : ''} ${id ? '' : 'sem-canal'}`}
      {...solta.props}
    >
      <header className="mapa-coluna-topo">
        {abre ? (
          <button type="button" className="mapa-canal" onClick={abre}>
            <Icone nome="hash" tamanho={14} /> {nome}
          </button>
        ) : (
          <span className="mapa-canal discreto">{nome}</span>
        )}
        <span className="discreto pequeno">{agentes.length}</span>
      </header>
      <div className="mapa-cartoes">
        {agentes.map((a) => {
          const ex = Object.values(execucoes).find((e) => e.agenteId === a.id && e.estado === 'rodando')
          const esperando = painel.aprovacoes.some((x) => x.agenteId === a.id)
          const apagado = destaque && a.responsavelId !== destaque
          return (
            // biome-ignore lint/a11y/noStaticElementInteractions: arrastar entre canais; pelo teclado, o perfil muda os canais
            <div
              key={a.id}
              data-agente={a.id}
              className={`mapa-cartao ${apagado ? 'apagado' : ''} ${destaque && !apagado ? 'realcado' : ''}`}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData(TIPO, JSON.stringify({ agenteId: a.id, de: id }))
                e.dataTransfer.effectAllowed = 'copyMove'
              }}
            >
              <button type="button" className="mapa-cartao-abre" onClick={() => vai(`/w/${ws}/a/${a.id}`)}>
                <Broto
                  cor={a.cor}
                  agenteId={a.id}
                  expressao={a.expressao}
                  estado={a.pausado ? 'dormindo' : a.estado}
                  tamanho={30}
                />
                <span className="mapa-cartao-textos">
                  <strong>{a.nome}</strong>
                  <span className="discreto pequeno">{a.funcao || 'Agente'}</span>
                </span>
                <span
                  className={`ponto-estado ${a.pausado ? 'ponto-neutro' : esperando ? 'ponto-atencao' : estaTrabalhando(a) ? 'ponto-ao-vivo' : 'ponto-pronto'}`}
                />
              </button>
              {(() => {
                const r = rotinas.filter((x) => x.agenteId === a.id && x.ativa)
                return r[0] ? (
                  <p
                    className="mapa-cartao-rotina pequeno discreto"
                    data-dica={r.map((x) => `${x.nome}: ${x.descricao}`).join('\n')}
                  >
                    <Icone nome="relogio" tamanho={11} /> {r[0].descricao} · {r[0].nome}
                    {r.length > 1 ? ` · +${r.length - 1}` : ''}
                  </p>
                ) : null
              })()}
              {(ex || esperando || a.pausado) && (
                <p
                  className={`mapa-cartao-agora pequeno ${esperando ? 'papel-texto-atencao' : ex ? 'papel-texto-ao-vivo' : 'discreto'}`}
                >
                  {a.pausado ? 'Pausado' : esperando ? 'Esperando um ok' : `Trabalhando: ${ex?.titulo}`}
                </p>
              )}
            </div>
          )
        })}
        {agentes.length === 0 && <p className="discreto pequeno">Arraste um agente para cá.</p>}
      </div>
    </div>
  )
}

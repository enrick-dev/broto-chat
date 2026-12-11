import {
  descreveItem,
  type ItemGestao,
  type Mudanca,
  NOME_CAMPO,
  type Parte,
  type Proposta,
  resumoDaMudanca as resumoGeral,
  valorLegivel,
} from '@broto/tipos'
import { useEffect, useState } from 'react'
import { api } from '../api'
import { ouveAvisos, useEstado } from '../store'
import { Broto } from './Broto'
import { Botao, Etiqueta, quando } from './base'
import { Icone } from './Icone'

/** Propostas já decididas não estão no painel: lidas uma vez e guardadas. */
const decididas = new Map<string, Proposta>()

function usaProposta(id: string) {
  const ws = useEstado((e) => e.ws) as string
  const aberta = useEstado((e) => e.painel?.propostas?.find((p) => p.id === id))
  const [outra, setOutra] = useState<Proposta | undefined>(decididas.get(id))
  useEffect(() => {
    if (aberta || outra) return
    api
      .propostas(ws)
      .then((ps) => {
        for (const p of ps) decididas.set(p.id, p)
        setOutra(decididas.get(id))
      })
      .catch(() => {})
  }, [ws, id, aberta, outra])
  useEffect(
    () =>
      ouveAvisos((a) => {
        if (a.tipo === 'proposta' && a.proposta.id === id) {
          decididas.set(id, a.proposta)
          setOutra(a.proposta)
        }
      }),
    [id],
  )
  return aberta ?? outra
}

type Nomeia = (id: string) => string

/** Os campos de um item com os valores novos, em linhas curtas (ids viram nomes). */
function detalhes(item: ItemGestao, nomeDe: Nomeia) {
  if (!('dados' in item)) return []
  if (item.tipo === 'criar_rotina')
    return [`quando: ${item.dados.quando}`, `faz: ${valorLegivel(item.dados.instrucao)}`]
  const legivel = (k: string, v: unknown) => {
    if (Array.isArray(v) && ['cargos', 'setores', 'agentes'].includes(k))
      return v.map((x) => nomeDe(String(x))).join(', ') || '—'
    if (k === 'agentes' && v === null) return 'todos os agentes'
    if (['setorId', 'responsavelId', 'substitutoId', 'maquinaId'].includes(k) && typeof v === 'string')
      return nomeDe(v)
    if (k === 'expiraEm' && typeof v === 'number') return new Date(v).toLocaleDateString('pt-BR')
    if (k === 'permissoes' && Array.isArray(v)) return v.join(', ') || 'nenhuma'
    return valorLegivel(v)
  }
  return Object.entries(item.dados)
    .filter(([k]) => !(item.tipo.startsWith('criar_') && k === 'nome'))
    .map(([k, v]) => `${NOME_CAMPO[k] ?? k}: ${legivel(k, v)}`)
}

/** Um nome para qualquer id que o painel conhece: agente, pessoa, setor, cargo, máquina, app. */
function usaNomeia(): Nomeia {
  const p = useEstado((e) => e.painel)
  return (id) =>
    [
      ...(p?.agentes ?? []),
      ...(p?.membros ?? []),
      ...(p?.setores ?? []),
      ...(p?.cargosTime ?? []),
      ...(p?.maquinas ?? []),
      ...(p?.conexoes ?? []),
    ].find((x) => x.id === id)?.nome ?? id
}

const ESTADO: Record<Proposta['estado'], { texto: string; papel: 'atencao' | 'pronto' | 'neutro' | 'erro' }> =
  {
    aberta: { texto: 'esperando você', papel: 'atencao' },
    aplicada: { texto: 'aplicada', papel: 'pronto' },
    recusada: { texto: 'recusada', papel: 'neutro' },
    falhou: { texto: 'falhou', papel: 'erro' },
  }

/**
 * Uma proposta do braço direito na conversa: o porquê, cada mudança com os valores novos, e
 * aplicar ou recusar de uma vez. Aplicar usa as permissões de quem clica.
 */
export function CartaoProposta({ id }: { id: string }) {
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes ?? [])
  const p = usaProposta(id)
  const nomeia = usaNomeia()
  const [abertos, setAbertos] = useState<Set<number>>(new Set())
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  if (!p) return <div className="cartao-proposta discreto pequeno">Proposta não encontrada.</div>
  const nome = (aid: string) => agentes.find((a) => a.id === aid)?.nome ?? 'agente'
  const autor = agentes.find((a) => a.id === p.agenteId)
  const decide = async (fn: typeof api.aplicaProposta) => {
    setOcupado(true)
    setErro('')
    try {
      const x = await fn(ws, p.id)
      decididas.set(x.id, x)
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setOcupado(false)
    }
  }
  return (
    <section className="cartao-proposta" aria-label={`Proposta: ${p.titulo}`}>
      <header className="linha">
        {autor && <Broto cor={autor.cor} agenteId={autor.id} expressao={autor.expressao} tamanho={18} />}
        <strong className="proposta-titulo">{p.titulo}</strong>
        <span className="espaco" />
        <Etiqueta papel={ESTADO[p.estado].papel}>{ESTADO[p.estado].texto}</Etiqueta>
      </header>
      {p.porque && <p className="proposta-porque">{p.porque}</p>}
      <ol className="proposta-itens">
        {p.itens.map((item, i) => {
          const linhas = detalhes(item, nomeia)
          const aberto = abertos.has(i)
          return (
            <li key={`${item.tipo}-${i}`}>
              <button
                type="button"
                className="proposta-item"
                aria-expanded={aberto}
                onClick={() =>
                  setAbertos((s) => {
                    const n = new Set(s)
                    if (n.has(i)) n.delete(i)
                    else n.add(i)
                    return n
                  })
                }
              >
                <Icone nome={aberto ? 'baixo' : 'direita'} tamanho={12} />
                <span>{descreveItem(item, nome)}</span>
              </button>
              {aberto && linhas.length > 0 && (
                <ul className="proposta-detalhes">
                  {linhas.map((l) => (
                    <li key={l}>
                      <code>{l}</code>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          )
        })}
      </ol>
      {erro && <p className="erro-texto pequeno">{erro}</p>}
      {p.estado === 'aberta' ? (
        <div className="linha proposta-acoes">
          <Botao
            pequeno
            tipo="principal"
            icone="ok"
            disabled={ocupado}
            onClick={() => decide(api.aplicaProposta)}
          >
            Aplicar {p.itens.length > 1 ? `as ${p.itens.length}` : ''}
          </Botao>
          <Botao pequeno tipo="fantasma" disabled={ocupado} onClick={() => decide(api.recusaProposta)}>
            Recusar
          </Botao>
        </div>
      ) : (
        p.decididaEm && (
          <p className="discreto pequeno">
            Decidida {quando(p.decididaEm)}. No histórico de mudanças dá para desfazer cada item.
          </p>
        )
      )}
    </section>
  )
}

/** Desfazer uma mudança a partir do cartão na conversa. */
export function DesfazerMudanca({
  parte,
  aoDesfazer,
}: {
  parte: Extract<Parte, { tipo: 'mudanca' }>
  aoDesfazer: () => void
}) {
  const ws = useEstado((e) => e.ws) as string
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
  if (!parte.mudancaId) return null
  return (
    <span className="mudanca-acoes">
      <button
        type="button"
        className="link-botao pequeno"
        disabled={ocupado}
        onClick={async () => {
          setOcupado(true)
          setErro('')
          try {
            await api.desfazMudanca(ws, parte.mudancaId as string)
            aoDesfazer()
          } catch (e) {
            setErro((e as Error).message)
          } finally {
            setOcupado(false)
          }
        }}
      >
        <Icone nome="desfazer" tamanho={12} /> Desfazer
      </button>
      {erro && <span className="erro-texto pequeno">{erro}</span>}
    </span>
  )
}

/** Uma linha do histórico, para a página de histórico de mudanças. */
export function resumoDaMudanca(m: Mudanca) {
  return resumoGeral(m).replace(/^./, (x) => x.toUpperCase())
}

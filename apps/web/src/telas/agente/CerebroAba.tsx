import type { Agente as Ag, Provedor } from '@broto/tipos'
import { useEffect, useState } from 'react'
import { api, type Provedores } from '../../api'
import { recarrega, useEstado } from '../../store'
import { Botao, Etiqueta, Segmentado } from '../../ui/base'
import { Escolha } from '../../ui/Escolha'
import { Icone } from '../../ui/Icone'
import { nomeDoModelo } from '../../ui/Modelo'
import { Salvar, useSalva } from './comum'

export function CerebroAba({ agente }: { agente: Ag }) {
  const ws = useEstado((e) => e.ws) as string
  const provedores = useEstado((e) => e.painel?.provedores)
  const [prov, setProv] = useState<Provedores | null>(null)
  const { salva, estado } = useSalva(agente)
  useEffect(() => {
    api
      .provedores(ws)
      .then(setProv)
      .catch(() => {})
  }, [ws])
  const status = (p: Provedor) => {
    if (!prov) return ''
    if (p === 'ollama')
      return prov.ollama.ligado
        ? `ligado · ${prov.ollama.modelos.length} modelos`
        : 'não encontrado nesta máquina'
    if (p === 'claude-code') return prov.claudeCode.instalado ? 'instalado' : 'não instalado'
    if (p === 'anthropic')
      return prov.segredos.some((s) => s.nome === 'ANTHROPIC_API_KEY' && (s.guardado || s.noAmbiente))
        ? 'chave cadastrada'
        : 'falta a chave'
    if (p === 'openai')
      return prov.segredos.some((s) => s.nome === 'OPENAI_API_KEY' && (s.guardado || s.noAmbiente))
        ? 'chave cadastrada'
        : 'falta a chave'
    return 'responde por palavras-chave, sem IA'
  }
  const modelos = (p: Provedor) =>
    p === 'ollama' && prov?.ollama.modelos.length
      ? prov.ollama.modelos
      : (provedores?.find((x) => x.id === p)?.modelos ?? [])
  return (
    <div className="perfil-grade">
      <section className="cartao coluna-larga">
        <div className="cartao-topo">
          <h2>Quem pensa por {agente.nome}</h2>
          <Salvar {...estado} />
        </div>
        <ul className="lista-provedores">
          {provedores?.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                aria-pressed={agente.provedor === p.id}
                className={agente.provedor === p.id ? 'sel' : ''}
                onClick={() => salva({ provedor: p.id, modelo: modelos(p.id)[0] ?? p.modelos[0] ?? '' })}
              >
                <Icone nome={p.local ? 'computador' : 'ia'} tamanho={18} />
                <span className="item-textos">
                  <span className="item-nome">
                    {p.nome} {p.local && <Etiqueta papel="pronto">local</Etiqueta>}
                  </span>
                  <span className="item-sub">{status(p.id)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <div className="coluna">
        <section className="cartao">
          <h2>Modelo</h2>
          <Escolha
            rotulo="Modelo"
            cheia
            valor={agente.modelo}
            opcoes={[...new Set([agente.modelo, ...modelos(agente.provedor)])].map((m) => ({
              valor: m,
              rotulo: nomeDoModelo(agente.provedor, m),
              sub: m,
            }))}
            muda={(m) => salva({ modelo: m })}
          />
          <p className="campo-rotulo">Esforço</p>
          <Segmentado
            rotulo="Esforço"
            valor={agente.esforco}
            opcoes={[
              { valor: 'baixo', texto: 'Baixo' },
              { valor: 'medio', texto: 'Médio' },
              { valor: 'alto', texto: 'Alto' },
            ]}
            muda={(v) => salva({ esforco: v })}
          />
        </section>
        <section className="cartao">
          <h2>Cérebro de reserva</h2>
          <p className="discreto">
            Se o principal falhar (sem chave, fora do ar, sem internet), {agente.nome} troca para este e avisa
            nos passos.
          </p>
          <Escolha
            rotulo="Cérebro de reserva"
            cheia
            valor={agente.reserva ? `${agente.reserva.provedor}|${agente.reserva.modelo}` : ''}
            opcoes={[
              { valor: '', rotulo: 'Sem reserva' },
              ...(provedores ?? []).flatMap((p) =>
                modelos(p.id)
                  .filter((m) => !(p.id === agente.provedor && m === agente.modelo))
                  .map((m) => ({ valor: `${p.id}|${m}`, rotulo: nomeDoModelo(p.id, m), grupo: p.nome })),
              ),
            ]}
            muda={(v) => {
              const [p, m] = v.split('|')
              salva({ reserva: p && m ? { provedor: p as Provedor, modelo: m } : null })
            }}
          />
        </section>
        <LimiteDeGasto agente={agente} />
        <Principal agente={agente} />
      </div>
    </div>
  )
}

/** Teto de gasto do mês deste agente: passou, ele para e avisa. */
function LimiteDeGasto({ agente }: { agente: Ag }) {
  const { salva, estado } = useSalva(agente)
  const [valor, setValor] = useState(agente.limiteMensal === null ? '' : String(agente.limiteMensal))
  const n = Number(valor.replace(',', '.'))
  const valido = valor === '' || (Number.isFinite(n) && n > 0)
  const mudou = valor === '' ? agente.limiteMensal !== null : n !== agente.limiteMensal
  return (
    <section className="cartao">
      <div className="cartao-topo">
        <h2>Limite de gasto</h2>
        <Salvar {...estado} />
      </div>
      <p className="discreto">Por mês, em dólares. Ao chegar nele, {agente.nome} para e avisa na conversa.</p>
      <form
        className="linha"
        onSubmit={(e) => {
          e.preventDefault()
          if (valido) salva({ limiteMensal: valor === '' ? null : n })
        }}
      >
        <span className="prefixo-campo">US$</span>
        <input
          inputMode="decimal"
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          placeholder="sem limite"
          className="campo-curto"
          aria-label="Limite por mês em dólares"
          aria-invalid={!valido}
        />
        {mudou && (
          <Botao pequeno type="submit" disabled={!valido}>
            Salvar
          </Botao>
        )}
      </form>
    </section>
  )
}

function Principal({ agente }: { agente: Ag }) {
  const painel = useEstado((e) => e.painel)
  if (!painel) return null
  const ws = painel.workspace
  const eh = ws.ajustes.principalId === agente.id
  const atual = painel.agentes.find((a) => a.id === ws.ajustes.principalId)
  return (
    <section className="cartao">
      <h2>
        <Icone nome="estrela" tamanho={15} className="inline" /> Agente principal
      </h2>
      <p className="discreto">
        {eh
          ? `${agente.nome} é o principal: responde no Início e sabe o que os colegas fizeram nas últimas 24 horas. Pergunte "o que há de novo?".`
          : atual
            ? `Hoje o principal é ${atual.nome}. O principal responde no Início e resume o trabalho do time.`
            : 'O principal responde no Início e resume o trabalho do time.'}
      </p>
      {!eh && (
        <Botao
          pequeno
          tipo="secundario"
          icone="estrela"
          onClick={() => api.ajusta(ws.id, { ajustes: { principalId: agente.id } }).then(() => recarrega())}
        >
          Tornar {agente.nome} o principal
        </Botao>
      )}
    </section>
  )
}

import { type Mudanca, NOME_CAMPO, valorLegivel } from '@broto/tipos'
import { useEffect, useState } from 'react'
import { api } from '../api'
import { ouveAvisos, useEstado } from '../store'
import { Broto } from '../ui/Broto'
import { Botao, Etiqueta, iniciais, quando, Vazio } from '../ui/base'
import { Escolha } from '../ui/Escolha'
import { resumoDaMudanca } from '../ui/Gestao'
import { Icone } from '../ui/Icone'

/**
 * O histórico de mudanças de configuração: de pessoas (pela tela) e de agentes (o braço direito),
 * com o antes e o depois de cada campo, em nome de quem, por quê, e desfazer.
 */
export function HistoricoSecao() {
  const painel = useEstado((e) => e.painel)
  const ws = painel?.workspace.id ?? ''
  const [lista, setLista] = useState<Mudanca[] | null>(null)
  const [filtro, setFiltro] = useState('')
  const [aberta, setAberta] = useState<string | null>(null)
  const [erro, setErro] = useState<{ id: string; texto: string } | null>(null)
  useEffect(() => {
    if (!ws) return
    const carrega = () =>
      api
        .mudancas(ws, filtro || undefined)
        .then(setLista)
        .catch(() => setLista([]))
    carrega()
    return ouveAvisos((a) => {
      if (a.tipo === 'mudanca') carrega()
    })
  }, [ws, filtro])
  if (!painel) return null
  const agente = (id: string | null) => painel.agentes.find((a) => a.id === id)
  const pessoa = (id: string | null) => painel.membros.find((m) => m.id === id)
  const desfaz = async (m: Mudanca) => {
    setErro(null)
    try {
      await api.desfazMudanca(ws, m.id)
    } catch (x) {
      setErro({ id: m.id, texto: (x as Error).message })
    }
  }
  return (
    <section className="grupo-ajustes">
      <div className="linha">
        <h3>Histórico de mudanças</h3>
        <span className="espaco" />
        <Escolha
          rotulo="Filtrar"
          tamanho="p"
          valor={filtro}
          muda={setFiltro}
          opcoes={[
            { valor: '', rotulo: 'Tudo' },
            { valor: ws, rotulo: 'Ajustes do workspace' },
            ...painel.agentes.map((a) => ({ valor: a.id, rotulo: a.nome })),
            ...painel.membros.map((x) => ({ valor: x.id, rotulo: x.nome })),
            ...painel.setores.map((x) => ({ valor: x.id, rotulo: `Setor ${x.nome}` })),
            ...painel.cargosTime.map((x) => ({ valor: x.id, rotulo: `Cargo ${x.nome}` })),
          ]}
        />
      </div>
      <p className="discreto pequeno">
        Toda mudança de agentes, ajustes, rotinas, pessoas, cargos, setores, cofre, apps e máquinas, feita por
        uma pessoa ou pelo braço direito. Desfazer volta o valor de antes e também entra aqui. O que foi
        apagado do cofre, dos apps ou das máquinas não volta.
      </p>
      {!lista ? (
        <p className="discreto">Carregando…</p>
      ) : lista.length === 0 ? (
        <Vazio
          titulo="Nada mudou ainda"
          texto="Quando alguém mudar um agente ou um ajuste, aparece aqui."
          estado="parado"
        />
      ) : (
        <ul className="historico-lista">
          {lista.map((m) => {
            const ag = m.autorTipo === 'agente' ? agente(m.autorId) : undefined
            const p = m.autorTipo === 'pessoa' ? pessoa(m.autorId) : undefined
            const emNome = m.autorTipo === 'agente' ? pessoa(m.emNomeDe) : undefined
            const abre = aberta === m.id
            // ao apagar, o diff mostra o que existia (sem as listas de ids e o registro inteiro)
            const campos =
              m.acao === 'apagar'
                ? Object.entries(m.antes ?? {})
                    .filter(([, v]) => v === null || typeof v !== 'object')
                    .map(([k]) => k)
                : Object.keys(m.depois)
            const semVolta = m.acao === 'apagar' && ['cofre', 'conexao', 'maquina'].includes(m.alvoTipo)
            return (
              <li key={m.id} className={m.desfeitaEm ? 'desfeita' : ''}>
                <div className="historico-linha">
                  <span className="historico-autor" title={ag?.nome ?? p?.nome ?? ''}>
                    {ag ? (
                      <Broto cor={ag.cor} agenteId={ag.id} expressao={ag.expressao} tamanho={22} />
                    ) : (
                      <span className="avatar-pessoa pequeno">{iniciais(p?.nome ?? '?')}</span>
                    )}
                  </span>
                  <button
                    type="button"
                    className="historico-texto"
                    aria-expanded={abre}
                    onClick={() => setAberta(abre ? null : m.id)}
                  >
                    <span>
                      <strong>{ag?.nome ?? p?.nome ?? 'Alguém'}</strong>{' '}
                      {resumoDaMudanca(m).replace(/^./, (x) => x.toLowerCase())}
                      {m.desfeitaEm && <Etiqueta papel="neutro">desfeita</Etiqueta>}
                    </span>
                    <span className="discreto pequeno">
                      {quando(m.criadoEm)}
                      {emNome ? ` · a pedido de ${emNome.nome}` : ''}
                      {m.propostaId ? ' · por proposta' : ''}
                      {m.motivo ? ` · ${m.motivo}` : ''}
                    </span>
                  </button>
                  {!m.desfeitaEm && m.acao !== 'desfazer' && !semVolta && (
                    <Botao pequeno tipo="fantasma" icone="desfazer" onClick={() => desfaz(m)}>
                      Desfazer
                    </Botao>
                  )}
                </div>
                {erro?.id === m.id && <p className="erro-texto pequeno">{erro.texto}</p>}
                {abre && (
                  <dl className="historico-diff">
                    {campos.map((k) => (
                      <div key={k}>
                        <dt>{NOME_CAMPO[k] ?? k}</dt>
                        {m.antes && (
                          <dd className="antes">
                            <Icone nome="menos" tamanho={11} /> <code>{valorLegivel(m.antes[k])}</code>
                          </dd>
                        )}
                        <dd className="depois">
                          <Icone nome="mais" tamanho={11} /> <code>{valorLegivel(m.depois[k])}</code>
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

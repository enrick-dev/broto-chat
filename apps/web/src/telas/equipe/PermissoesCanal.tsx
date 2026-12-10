import {
  ACOES_CANAL,
  type AcaoCanal,
  type Conversa,
  type ExcecaoCanal,
  podeNoCanal,
  type ValorExcecao,
} from '@broto/tipos'
import { useState } from 'react'
import { api } from '../../api'
import { useEstado } from '../../store'
import { avisa, avisaErro } from '../../ui/Avisos'
import { Escolha } from '../../ui/Escolha'
import { AvatarPessoa, MarcaSetor, NOME_CARGO } from '../../ui/Gente'
import { Icone } from '../../ui/Icone'
import { Modal } from '../../ui/Modal'
import { meuContexto } from './comum'

/** O canal pode isso para mim? (o servidor confere de novo) */
export function usePodeNoCanal(conversa: Conversa | null | undefined, acao: AcaoCanal) {
  const painel = useEstado((e) => e.painel)
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  if (!painel || !conversa || conversa.tipo !== 'canal') return true
  return podeNoCanal(acao, eu, meuContexto(painel, eu), conversa.permissoes ?? []).pode
}

/** Resumo para o painel do canal: "Padrão: segue os cargos" ou "2 exceções". */
export function resumoPermissoes(c: Conversa) {
  const n = (c.permissoes ?? []).filter((e) => e.enviar || e.chamar || e.gerenciar).length
  return n ? `${n} ${n === 1 ? 'exceção' : 'exceções'}` : 'Segue os cargos'
}

/**
 * Permissões avançadas de um canal: exceções que valem só aqui, por cargo, pessoa ou para todos.
 * Sem exceção, vale o que os cargos do workspace dizem.
 */
export function PermissoesCanal({ conversa, fecha }: { conversa: Conversa; fecha: () => void }) {
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const [lista, setLista] = useState<ExcecaoCanal[]>(conversa.permissoes ?? [])
  const [salvando, setSalvando] = useState(false)
  if (!painel) return null
  const pode = podeNoCanal('gerenciar', eu, meuContexto(painel, eu), conversa.permissoes ?? []).pode
  const souDono = painel.cargo === 'dono'

  const alvos: { alvo: string; nome: string; sub: string; marca: React.ReactNode; acima: boolean }[] = [
    {
      alvo: 'todos',
      nome: 'Todo o time',
      sub: 'Vale para quem não tem exceção própria',
      marca: <Icone nome="pessoas" tamanho={16} />,
      acima: false,
    },
    {
      alvo: 'cargo:admin',
      nome: 'Admins',
      sub: 'Cargo',
      marca: <MarcaSetor setor={{ cor: 'bleu' }} />,
      acima: !souDono,
    },
    {
      alvo: 'cargo:membro',
      nome: 'Membros',
      sub: 'Cargo',
      marca: <MarcaSetor setor={{ cor: 'vert' }} />,
      acima: false,
    },
    ...painel.cargosTime.map((c) => ({
      alvo: `cargo:${c.id}`,
      nome: c.nome,
      sub: 'Cargo do time',
      marca: <MarcaSetor setor={c} />,
      acima: false,
    })),
    ...painel.membros
      .filter((m) => m.cargo !== 'dono')
      .map((m) => ({
        alvo: `pessoa:${m.id}`,
        nome: m.id === eu ? `${m.nome} (você)` : m.nome,
        sub: NOME_CARGO[m.cargo],
        marca: <AvatarPessoa nome={m.nome} tamanho={18} />,
        acima: m.cargo === 'admin' && !souDono && painel.cargo !== 'admin',
      })),
  ]
  const comExcecao = alvos.filter((a) => lista.some((e) => e.alvo === a.alvo))
  const semExcecao = alvos.filter((a) => !lista.some((e) => e.alvo === a.alvo) && !a.acima)

  const padraoDe = (alvo: string, acao: AcaoCanal) => {
    const info = ACOES_CANAL.find((a) => a.id === acao)
    if (!info) return ''
    if (alvo.startsWith('pessoa:')) {
      const m = painel.membros.find((x) => `pessoa:${x.id}` === alvo)
      if (!m) return ''
      const r = podeNoCanal(
        acao,
        m.id,
        {
          cargo: m.cargo,
          cargos: m.cargos,
          todos: painel.workspace.ajustes.permissoesTodos,
          cargosTime: painel.cargosTime,
        },
        lista.filter((e) => e.alvo !== alvo),
      )
      return `Padrão: ${r.pode ? 'pode' : 'não pode'} (${r.por === 'padrao' ? 'pelos cargos' : r.por === 'cargo' ? 'pela exceção do cargo' : 'pela exceção de todos'})`
    }
    if (alvo === 'todos') return 'Padrão: segue os cargos de cada um'
    const id = alvo.slice(6)
    const perms =
      id === 'admin'
        ? null
        : id === 'membro'
          ? painel.workspace.ajustes.permissoesTodos
          : [
              ...painel.workspace.ajustes.permissoesTodos,
              ...(painel.cargosTime.find((c) => c.id === id)?.permissoes ?? []),
            ]
    const tem = !perms || perms.includes(info.padrao)
    return `Padrão: ${tem ? 'permitido' : 'não permitido'} pelo cargo`
  }

  const muda = (alvo: string, acao: AcaoCanal, v: ValorExcecao | 'padrao') =>
    setLista((l) =>
      l
        .map((e) => {
          if (e.alvo !== alvo) return e
          const n = { ...e }
          if (v === 'padrao') delete n[acao]
          else n[acao] = v
          return n
        })
        .filter((e) => e.enviar || e.chamar || e.gerenciar || e.alvo === alvo),
    )

  const salva = async () => {
    setSalvando(true)
    const antes = conversa.permissoes ?? []
    const limpa = lista.filter((e) => e.enviar || e.chamar || e.gerenciar)
    try {
      await api.mudaConversa(ws, conversa.id, { permissoes: limpa })
      avisa(`Permissões de #${conversa.nome} salvas.`, {
        desfazer: () => api.mudaConversa(ws, conversa.id, { permissoes: antes }).then(() => {}),
      })
      fecha()
    } catch (e) {
      avisaErro(e)
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Modal
      titulo={`Permissões de #${conversa.nome}`}
      texto="Exceções valem só neste canal. Sem exceção, vale o que os cargos do workspace dizem. A exceção da pessoa ganha da do cargo, que ganha da de todos."
      largura="largo"
      fecha={fecha}
      rodape={
        pode ? (
          <>
            <span className="espaco" />
            <button type="button" className="botao botao-fantasma" onClick={fecha}>
              Cancelar
            </button>
            <button type="button" className="botao botao-principal" disabled={salvando} onClick={salva}>
              {salvando ? 'Salvando…' : 'Salvar'}
            </button>
          </>
        ) : undefined
      }
    >
      {!pode && (
        <p className="aviso-faixa">
          <Icone nome="cadeado" tamanho={14} /> Você vê, mas só quem gerencia o canal muda as permissões.
        </p>
      )}
      <div className="permissoes-canal">
        <div className="pc-cabeca">
          <span>Cargos e pessoas com exceção</span>
          {ACOES_CANAL.map((a) => (
            <span key={a.id} className="pc-acao" data-dica={a.descricao}>
              {a.titulo}
            </span>
          ))}
        </div>
        {comExcecao.length === 0 && (
          <p className="discreto pequeno pc-vazio">Nenhuma exceção: o canal segue os cargos do workspace.</p>
        )}
        {comExcecao.map((a) => {
          const e = lista.find((x) => x.alvo === a.alvo)
          return (
            <div key={a.alvo} className="pc-linha">
              <span className="pc-alvo">
                {a.marca}
                <span className="pc-alvo-textos">
                  <strong>{a.nome}</strong>
                  <span className="discreto pequeno">{a.sub}</span>
                </span>
                {pode && !a.acima && (
                  <button
                    type="button"
                    className="botao-icone"
                    aria-label={`Tirar exceção de ${a.nome}`}
                    data-dica="Tirar exceção"
                    onClick={() => setLista((l) => l.filter((x) => x.alvo !== a.alvo))}
                  >
                    <Icone nome="x" tamanho={13} />
                  </button>
                )}
              </span>
              {ACOES_CANAL.map((ac) => {
                const v = e?.[ac.id] ?? 'padrao'
                return (
                  <span key={ac.id} className="pc-celula" data-acao={ac.titulo}>
                    <fieldset
                      className={`tri tri-${v}`}
                      aria-label={`${ac.titulo} para ${a.nome}`}
                      disabled={!pode || a.acima}
                    >
                      {(
                        [
                          ['negar', 'Negar'],
                          ['padrao', 'Padrão'],
                          ['permitir', 'Permitir'],
                        ] as const
                      ).map(([k, t]) => (
                        <button
                          key={k}
                          type="button"
                          aria-pressed={v === k}
                          className={v === k ? 'sel' : ''}
                          onClick={() => muda(a.alvo, ac.id, k)}
                        >
                          {t}
                        </button>
                      ))}
                    </fieldset>
                    {v === 'padrao' && <span className="discreto mini">{padraoDe(a.alvo, ac.id)}</span>}
                  </span>
                )
              })}
            </div>
          )
        })}
        {pode && semExcecao.length > 0 && (
          <div className="pc-adiciona">
            <Escolha
              rotulo="Adicionar cargo ou pessoa"
              valor=""
              vazio="Adicionar cargo ou pessoa"
              tamanho="p"
              muda={(alvo) => setLista((l) => [...l, { alvo }])}
              opcoes={semExcecao.map((a) => ({
                valor: a.alvo,
                rotulo: a.nome,
                sub: a.sub,
                marca: a.marca,
                grupo: a.alvo.startsWith('pessoa:') ? 'Pessoas' : 'Cargos',
              }))}
            />
            <span className="discreto pequeno">
              Donos sempre podem tudo. Você só muda cargos e pessoas abaixo de você.
            </span>
          </div>
        )}
      </div>
    </Modal>
  )
}

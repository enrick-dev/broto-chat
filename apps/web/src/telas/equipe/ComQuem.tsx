import { type Agente, criaCiclo, type QuemFala } from '@broto/tipos'
import { useState } from 'react'
import { api } from '../../api'
import { useEstado } from '../../store'
import { avisa, avisaErro } from '../../ui/Avisos'
import { Escolha } from '../../ui/Escolha'
import { AvatarPessoa, NOME_CARGO, opcoesAgentesMini, opcoesPessoas, opcoesSetores } from '../../ui/Gente'
import { Icone } from '../../ui/Icone'
import { Modal } from '../../ui/Modal'
import { gerencio, nomePessoa } from './comum'

type Campo = 'responsavelId' | 'setorId' | 'respondeA' | 'quemFala'

/**
 * Com quem o agente trabalha: a pessoa que cuida dele (recebe os pedidos de ok e os avisos de
 * gasto), o setor, o agente a quem ele responde e quem pode falar com ele. Muda na hora, com
 * Desfazer; quem não gerencia o agente só vê.
 */
export function ComQuem({ agente: a, compacto = false }: { agente: Agente; compacto?: boolean }) {
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const [quemFala, setQuemFala] = useState(false)
  if (!painel) return null
  const posso = gerencio(painel, eu, a)
  const setor = painel.setores.find((s) => s.id === a.setorId)

  const muda = async <K extends Campo>(campo: K, valor: Agente[K], texto: string) => {
    const antes = a[campo]
    try {
      await api.mudaAgente(ws, a.id, { [campo]: valor })
      avisa(texto, { desfazer: () => api.mudaAgente(ws, a.id, { [campo]: antes }).then(() => {}) })
    } catch (e) {
      avisaErro(e)
    }
  }

  const fala = a.quemFala
  const textoFala = fala.todos
    ? 'Todo o time'
    : !fala.cargos.length && !fala.pessoas.length
      ? 'Só quem cuida dele'
      : [
          ...fala.cargos.map((c) =>
            c in NOME_CARGO
              ? `${NOME_CARGO[c as keyof typeof NOME_CARGO]}s`
              : (painel.cargosTime.find((x) => x.id === c)?.nome ?? '?'),
          ),
          ...fala.pessoas.map((p) => nomePessoa(painel, p, eu) ?? '?'),
        ].join(', ')

  const outros = painel.agentes.filter((x) => x.id !== a.id && !criaCiclo(a.id, x.id, painel.agentes))

  return (
    <div className={`com-quem ${compacto ? 'compacto' : ''}`}>
      <div className="com-quem-linha">
        <span className="com-quem-rotulo">
          <Icone nome="usuario" tamanho={14} /> Responsável
        </span>
        {posso ? (
          <Escolha
            rotulo="Responsável"
            tamanho="p"
            variante="fantasma"
            valor={a.responsavelId ?? ''}
            muda={(v) => {
              const n = painel.membros.find((m) => m.id === v)
              muda(
                'responsavelId',
                v || null,
                n
                  ? `${n.id === eu ? 'Você' : n.nome} agora cuida de ${a.nome}.`
                  : `Os administradores agora cuidam de ${a.nome}.`,
              )
            }}
            opcoes={opcoesPessoas(painel.membros, eu, [
              { valor: '', rotulo: 'Os administradores', sub: 'Ninguém em especial' },
            ])}
          />
        ) : (
          <span className="com-quem-valor">
            {a.responsavelId ? (
              <AvatarPessoa nome={nomePessoa(painel, a.responsavelId) ?? '?'} tamanho={18} />
            ) : null}
            {nomePessoa(painel, a.responsavelId, eu) ?? 'Os administradores'}
          </span>
        )}
      </div>
      <p className="com-quem-dica discreto pequeno">Recebe os avisos de gasto e aprova as ações sensíveis.</p>

      <div className="com-quem-linha">
        <span className="com-quem-rotulo">
          <Icone nome="pilha" tamanho={14} /> Setor
        </span>
        {posso ? (
          <Escolha
            rotulo="Setor"
            tamanho="p"
            variante="fantasma"
            valor={a.setorId ?? ''}
            muda={(v) => {
              const s = painel.setores.find((x) => x.id === v)
              muda('setorId', v || null, s ? `${a.nome} foi para ${s.nome}.` : `${a.nome} ficou sem setor.`)
            }}
            opcoes={opcoesSetores(painel.setores, [{ valor: '', rotulo: 'Sem setor' }])}
          />
        ) : (
          <span className="com-quem-valor">{setor?.nome ?? 'Sem setor'}</span>
        )}
      </div>

      <div className="com-quem-linha">
        <span className="com-quem-rotulo">
          <Icone nome="grade" tamanho={14} /> Responde a
        </span>
        {posso ? (
          <Escolha
            rotulo="Responde a"
            tamanho="p"
            variante="fantasma"
            valor={a.respondeA ?? ''}
            muda={(v) => {
              const x = painel.agentes.find((y) => y.id === v)
              muda(
                'respondeA',
                v || null,
                x ? `${a.nome} agora responde a ${x.nome}.` : `${a.nome} não responde mais a um agente.`,
              )
            }}
            opcoes={opcoesAgentesMini(outros, [{ valor: '', rotulo: 'Ninguém' }])}
          />
        ) : (
          <span className="com-quem-valor">
            {painel.agentes.find((x) => x.id === a.respondeA)?.nome ?? 'Ninguém'}
          </span>
        )}
      </div>
      <p className="com-quem-dica discreto pequeno">
        Só diz a quem {a.nome} presta contas, no organograma. Não dá nenhuma permissão.
      </p>

      <div className="com-quem-linha">
        <span className="com-quem-rotulo">
          <Icone nome="conversa" tamanho={14} /> Quem pode falar
        </span>
        {posso ? (
          <button type="button" className="link-botao com-quem-botao" onClick={() => setQuemFala(true)}>
            {textoFala} <Icone nome="direita" tamanho={13} />
          </button>
        ) : (
          <span className="com-quem-valor">{textoFala}</span>
        )}
      </div>
      {quemFala && (
        <QuemPodeFalar
          agente={a}
          fecha={() => setQuemFala(false)}
          salva={(q) => muda('quemFala', q, `Quem pode falar com ${a.nome} mudou.`)}
        />
      )}
    </div>
  )
}

function QuemPodeFalar({
  agente: a,
  fecha,
  salva,
}: {
  agente: Agente
  fecha: () => void
  salva: (q: QuemFala) => void
}) {
  const painel = useEstado((e) => e.painel)
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const [modo, setModo] = useState<'todos' | 'dono' | 'escolher'>(
    a.quemFala.todos ? 'todos' : a.quemFala.cargos.length || a.quemFala.pessoas.length ? 'escolher' : 'dono',
  )
  const [cargos, setCargos] = useState(new Set(a.quemFala.cargos))
  const [pessoas, setPessoas] = useState(new Set(a.quemFala.pessoas))
  if (!painel) return null
  const alterna = (s: Set<string>, set: (s: Set<string>) => void, id: string) => {
    const n = new Set(s)
    if (n.has(id)) n.delete(id)
    else n.add(id)
    set(n)
  }
  const cargosOpcoes = [
    { id: 'membro', nome: 'Membros', sub: 'Todos que são membro' },
    ...painel.cargosTime.map((c) => ({ id: c.id, nome: c.nome, sub: c.descricao || 'Cargo do time' })),
  ]
  return (
    <Modal
      titulo={`Quem pode falar com ${a.nome}`}
      texto="Donos, admins e quem cuida dele sempre podem."
      fecha={fecha}
      rodape={
        <>
          <span className="espaco" />
          <button type="button" className="botao botao-fantasma" onClick={fecha}>
            Cancelar
          </button>
          <button
            type="button"
            className="botao botao-principal"
            onClick={() => {
              salva(
                modo === 'todos'
                  ? { todos: true, cargos: [], pessoas: [] }
                  : modo === 'dono'
                    ? { todos: false, cargos: [], pessoas: [] }
                    : { todos: false, cargos: [...cargos], pessoas: [...pessoas] },
              )
              fecha()
            }}
          >
            Salvar
          </button>
        </>
      }
    >
      <div className="opcoes-radio" role="radiogroup" aria-label="Quem pode falar">
        {(
          [
            ['todos', 'Todo o time', 'Qualquer pessoa pode conversar e chamar'],
            [
              'dono',
              'Só quem cuida dele',
              `${nomePessoa(painel, a.responsavelId, eu) ?? 'Os administradores'}, donos e admins`,
            ],
            ['escolher', 'Escolher cargos e pessoas', 'Além de quem cuida dele'],
          ] as const
        ).map(([v, t, s]) => (
          <label key={v} className={`opcao-radio ${modo === v ? 'sel' : ''}`}>
            <input type="radio" name="quem-fala" checked={modo === v} onChange={() => setModo(v)} />
            <span>
              <strong>{t}</strong>
              <span className="discreto pequeno">{s}</span>
            </span>
          </label>
        ))}
      </div>
      {modo === 'escolher' && (
        <div className="quem-fala-escolhe">
          <p className="campo-rotulo">Cargos</p>
          <div className="lista-marcavel">
            {cargosOpcoes.map((c) => (
              <label key={c.id} className="linha-marcavel">
                <input
                  type="checkbox"
                  className="caixinha"
                  checked={cargos.has(c.id)}
                  onChange={() => alterna(cargos, setCargos, c.id)}
                />
                <span className="linha-marcavel-textos">
                  <strong>{c.nome}</strong>
                  <span className="discreto pequeno">{c.sub}</span>
                </span>
              </label>
            ))}
          </div>
          <p className="campo-rotulo">Pessoas</p>
          <div className="lista-marcavel">
            {painel.membros
              .filter((m) => m.cargo === 'membro' && m.id !== a.responsavelId)
              .map((m) => (
                <label key={m.id} className="linha-marcavel">
                  <input
                    type="checkbox"
                    className="caixinha"
                    checked={pessoas.has(m.id)}
                    onChange={() => alterna(pessoas, setPessoas, m.id)}
                  />
                  <AvatarPessoa nome={m.nome} tamanho={22} />
                  <span className="linha-marcavel-textos">
                    <strong>{m.nome}</strong>
                    <span className="discreto pequeno">{m.email}</span>
                  </span>
                </label>
              ))}
            {!painel.membros.some((m) => m.cargo === 'membro' && m.id !== a.responsavelId) && (
              <p className="discreto pequeno">Não há outros membros no time.</p>
            )}
          </div>
        </div>
      )}
    </Modal>
  )
}

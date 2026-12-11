import { type Agente, criaCiclo, type Setor } from '@broto/tipos'
import { type DragEvent, type ReactNode, useState } from 'react'
import { api } from '../../api'
import { vai } from '../../rota'
import { useEstado } from '../../store'
import { avisa, avisaErro } from '../../ui/Avisos'
import { Broto } from '../../ui/Broto'
import { Segmentado } from '../../ui/base'
import { AvatarPessoa, MarcaSetor, NOME_CARGO } from '../../ui/Gente'
import { Icone } from '../../ui/Icone'
import { Modal } from '../../ui/Modal'
import { ComQuem } from './ComQuem'
import { arvore, gerencio, mudaEmLote, type No } from './comum'

type Arrasto = { tipo: 'agente' | 'setor'; id: string }
const TIPO = 'application/x-broto-equipe'

const pegaArrasto = (e: DragEvent): Arrasto | null => {
  try {
    return JSON.parse(e.dataTransfer.getData(TIPO)) as Arrasto
  } catch {
    return null
  }
}

/** Alvo de soltar: realça enquanto algo passa por cima. */
function useAlvo(aceita: (a: Arrasto) => boolean, solta: (a: Arrasto) => void) {
  const [sobre, setSobre] = useState(false)
  return {
    sobre,
    props: {
      onDragOver: (e: DragEvent) => {
        if (!e.dataTransfer.types.includes(TIPO)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        setSobre(true)
      },
      onDragLeave: () => setSobre(false),
      onDrop: (e: DragEvent) => {
        setSobre(false)
        const a = pegaArrasto(e)
        if (!a || !aceita(a)) return
        e.preventDefault()
        e.stopPropagation()
        solta(a)
      },
    },
  }
}

export function Organograma() {
  const painel = useEstado((e) => e.painel)
  const [modo, setModo] = useState<'pessoa' | 'setor'>('pessoa')
  const [organiza, setOrganiza] = useState<Agente | null>(null)
  if (!painel) return null
  const principal = painel.agentes.find((a) => a.id === painel.workspace.ajustes.principalId)
  return (
    <section className="organograma">
      <div className="organograma-barra">
        <Segmentado
          rotulo="Organograma por"
          valor={modo}
          muda={setModo}
          opcoes={[
            { valor: 'pessoa', texto: 'Por pessoa' },
            { valor: 'setor', texto: 'Por setor' },
          ]}
        />
        <p className="discreto pequeno">
          {modo === 'pessoa'
            ? 'Cada agente sob a pessoa que cuida dele, ou sob quem lidera o setor dele quando não tem.'
            : `Cada setor com seus agentes.${principal ? ` ${principal.nome} trabalha com todos.` : ''}`}
        </p>
        <span className="espaco" />
        <p className="discreto pequeno organograma-dica so-largo">
          <Icone nome="alca" tamanho={13} />
          {modo === 'pessoa'
            ? 'Arraste um agente até outro para ele responder a esse, ou até uma pessoa para ela cuidar dele.'
            : 'Arraste um agente para outro setor, ou o setor até um agente para todos responderem a ele.'}
        </p>
      </div>
      <div className="organograma-area">
        <div className="org-raiz">
          <div className="org-no org-workspace">
            <span className="org-logo">{painel.workspace.nome.slice(0, 1).toUpperCase()}</span>
            <span className="org-textos">
              <strong>{painel.workspace.nome}</strong>
              <span className="discreto pequeno">Workspace</span>
            </span>
          </div>
          {principal && (
            <button type="button" className="org-principal" onClick={() => setOrganiza(principal)}>
              <Broto
                cor={principal.cor}
                agenteId={principal.id}
                expressao={principal.expressao}
                estado={principal.estado}
                tamanho={20}
              />
              <strong>{principal.nome}</strong>
              <span className="discreto">acompanha tudo com você</span>
            </button>
          )}
        </div>
        {modo === 'pessoa' ? <PorPessoa organiza={setOrganiza} /> : <PorSetor organiza={setOrganiza} />}
      </div>
      {organiza && (
        <Modal
          titulo={`Organizar ${organiza.nome}`}
          texto={organiza.funcao || undefined}
          fecha={() => setOrganiza(null)}
        >
          <ComQuem agente={organiza} compacto />
        </Modal>
      )}
    </section>
  )
}

function PorPessoa({ organiza }: { organiza: (a: Agente) => void }) {
  const painel = useEstado((e) => e.painel)
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  if (!painel) return null
  const doSetor = (a: Agente) => painel.setores.find((s) => s.id === a.setorId)
  const colunas = painel.membros
    .map((m) => ({
      membro: m,
      agentes: painel.agentes.filter(
        (a) => a.responsavelId === m.id || (!a.responsavelId && doSetor(a)?.responsavelId === m.id),
      ),
    }))
    .filter(
      (c) =>
        c.agentes.length ||
        c.membro.cargo === 'dono' ||
        painel.setores.some((s) => s.responsavelId === c.membro.id),
    )
  const semNinguem = painel.agentes.filter((a) => !a.responsavelId && !doSetor(a)?.responsavelId)
  return (
    <div className="org-colunas">
      {colunas.map(({ membro: m, agentes }) => (
        <ColunaPessoa
          key={m.id}
          id={m.id}
          titulo={m.id === eu ? `${m.nome} (você)` : m.nome}
          sub={NOME_CARGO[m.cargo]}
          marca={<AvatarPessoa nome={m.nome} tamanho={26} voce={m.id === eu} />}
        >
          <Arvore agentes={agentes} organiza={organiza} />
        </ColunaPessoa>
      ))}
      {(semNinguem.length > 0 || painel.agentes.length === 0) && (
        <ColunaPessoa
          id={null}
          titulo="Administradores"
          sub="Agentes sem responsável"
          marca={
            <span className="org-icone">
              <Icone nome="escudo" tamanho={14} />
            </span>
          }
        >
          {semNinguem.length ? (
            <Arvore agentes={semNinguem} organiza={organiza} />
          ) : (
            <p className="discreto pequeno org-vazio">Ninguém aqui.</p>
          )}
        </ColunaPessoa>
      )}
    </div>
  )
}

function ColunaPessoa({
  id,
  titulo,
  sub,
  marca,
  children,
}: {
  id: string | null
  titulo: string
  sub: string
  marca: ReactNode
  children: ReactNode
}) {
  const painel = useEstado((e) => e.painel)
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const alvo = useAlvo(
    (a) => a.tipo === 'agente',
    (a) => {
      const ag = painel?.agentes.find((x) => x.id === a.id)
      if (!ag || !painel || ag.responsavelId === id) return
      if (!gerencio(painel, eu, ag)) return avisa(`Só quem cuida de ${ag.nome} muda isso.`, { erro: true })
      mudaEmLote([ag], { responsavelId: id }, (n) =>
        id
          ? `${titulo.replace(' (você)', '')} agora cuida de ${n}.`
          : `Os administradores agora cuidam de ${n}.`,
      )
    },
  )
  return (
    <div className="org-coluna">
      <div className={`org-no org-pessoa ${alvo.sobre ? 'alvo-drop' : ''}`} {...alvo.props}>
        {marca}
        <span className="org-textos">
          <strong>{titulo}</strong>
          <span className="discreto pequeno">{sub}</span>
        </span>
      </div>
      <div className="org-galhos">{children}</div>
    </div>
  )
}

function Arvore({ agentes, organiza }: { agentes: Agente[]; organiza: (a: Agente) => void }) {
  const nos = arvore(agentes)
  if (!nos.length) return null
  return (
    <ul className="org-arvore">
      {nos.map((n) => (
        <Galho key={n.agente.id} no={n} organiza={organiza} raiz />
      ))}
    </ul>
  )
}

function Galho({ no, organiza, raiz = false }: { no: No; organiza: (a: Agente) => void; raiz?: boolean }) {
  return (
    <li>
      <CartaoAgente agente={no.agente} organiza={organiza} mostraChefe={raiz} />
      {no.filhos.length > 0 && (
        <ul className="org-arvore">
          {no.filhos.map((f) => (
            <Galho key={f.agente.id} no={f} organiza={organiza} />
          ))}
        </ul>
      )}
    </li>
  )
}

function CartaoAgente({
  agente: a,
  organiza,
  mostraChefe,
}: {
  agente: Agente
  organiza: (a: Agente) => void
  /** na raiz da árvore, diz a quem responde (o chefe está em outra coluna) */
  mostraChefe: boolean
}) {
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const alvo = useAlvo(
    (x) => x.id !== a.id,
    (x) => {
      if (!painel) return
      if (x.tipo === 'setor') {
        const s = painel.setores.find((y) => y.id === x.id)
        if (s) supervisor(ws, s, a)
        return
      }
      const ag = painel.agentes.find((y) => y.id === x.id)
      if (!ag || ag.respondeA === a.id) return
      if (!gerencio(painel, eu, ag)) return avisa(`Só quem cuida de ${ag.nome} muda isso.`, { erro: true })
      if (criaCiclo(ag.id, a.id, painel.agentes))
        return avisa(`Assim ${a.nome} acabaria respondendo a ${ag.nome}, que responde a ele.`, { erro: true })
      mudaEmLote([ag], { respondeA: a.id }, (n) => `${n} agora responde a ${a.nome}.`)
    },
  )
  if (!painel) return null
  const chefe = painel.agentes.find((x) => x.id === a.respondeA)
  const vivo = a.estado === 'trabalhando' || a.estado === 'pensando'
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: arrastar e soltar; pelo teclado, o botão Organizar faz o mesmo
    <div
      className={`org-no org-agente ${alvo.sobre ? 'alvo-drop' : ''} ${a.pausado ? 'pausado' : ''}`}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(TIPO, JSON.stringify({ tipo: 'agente', id: a.id }))
        e.dataTransfer.effectAllowed = 'move'
      }}
      {...alvo.props}
    >
      <button type="button" className="org-agente-abre" onClick={() => vai(`/w/${ws}/a/${a.id}`)}>
        <Broto
          cor={a.cor}
          agenteId={a.id}
          expressao={a.expressao}
          estado={a.pausado ? 'dormindo' : a.estado}
          tamanho={28}
        />
        <span className="org-textos">
          <strong>{a.nome}</strong>
          <span className="discreto pequeno">{a.funcao || 'Agente'}</span>
          {chefe && mostraChefe && <span className="org-responde pequeno">responde a {chefe.nome}</span>}
        </span>
      </button>
      <span
        className={`ponto-estado ${a.pausado ? 'ponto-neutro' : vivo ? 'ponto-ao-vivo' : 'ponto-pronto'}`}
      />
      <button
        type="button"
        className="botao-icone org-organiza"
        aria-label={`Organizar ${a.nome}`}
        data-dica="Responsável, setor e a quem responde"
        onClick={() => organiza(a)}
      >
        <Icone nome="alca" tamanho={14} />
      </button>
    </div>
  )
}

async function supervisor(ws: string, s: Setor, a: Agente) {
  const antes = s.supervisorId
  try {
    await api.mudaSetor(ws, s.id, { supervisorId: a.id })
    avisa(`Os agentes de ${s.nome} agora respondem a ${a.nome}.`, {
      desfazer: () => api.mudaSetor(ws, s.id, { supervisorId: antes }).then(() => {}),
    })
  } catch (e) {
    avisaErro(e)
  }
}

function PorSetor({ organiza }: { organiza: (a: Agente) => void }) {
  const painel = useEstado((e) => e.painel)
  if (!painel) return null
  const sem = painel.agentes.filter((a) => !painel.setores.some((s) => s.id === a.setorId))
  return (
    <div className="org-colunas">
      {painel.setores.map((s) => (
        <ColunaSetor
          key={s.id}
          setor={s}
          agentes={painel.agentes.filter((a) => a.setorId === s.id)}
          organiza={organiza}
        />
      ))}
      <ColunaSetor setor={null} agentes={sem} organiza={organiza} />
    </div>
  )
}

function ColunaSetor({
  setor: s,
  agentes,
  organiza,
}: {
  setor: Setor | null
  agentes: Agente[]
  organiza: (a: Agente) => void
}) {
  const painel = useEstado((e) => e.painel)
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const alvo = useAlvo(
    (a) => a.tipo === 'agente',
    (a) => {
      const ag = painel?.agentes.find((x) => x.id === a.id)
      if (!ag || !painel || ag.setorId === (s?.id ?? null)) return
      if (!gerencio(painel, eu, ag))
        return avisa(`Só quem cuida de ${ag.nome} muda o setor dele.`, { erro: true })
      mudaEmLote([ag], { setorId: s?.id ?? null }, (n) =>
        s ? `${n} foi para ${s.nome}.` : `${n} ficou sem setor.`,
      )
    },
  )
  if (!painel) return null
  const nome = (id: string | null) => painel.membros.find((m) => m.id === id)?.nome
  const resp = [nome(s?.responsavelId ?? null), nome(s?.substitutoId ?? null)].filter(Boolean)
  const sup = painel.agentes.find((a) => a.id === s?.supervisorId)
  return (
    <div className="org-coluna">
      {/* biome-ignore lint/a11y/noStaticElementInteractions: arrastar e soltar; pelo teclado, a página Setores faz o mesmo */}
      <div
        className={`org-no org-setor ${alvo.sobre ? 'alvo-drop' : ''} ${s ? '' : 'sem-setor'}`}
        draggable={!!s}
        onDragStart={(e) => {
          if (!s) return
          e.dataTransfer.setData(TIPO, JSON.stringify({ tipo: 'setor', id: s.id }))
        }}
        {...alvo.props}
      >
        <span className="org-textos">
          <span className="org-rotulo">Setor</span>
          <strong>
            {s ? <MarcaSetor setor={s} /> : null} {s?.nome ?? 'Sem setor'}
          </strong>
          <span className="discreto pequeno">
            {agentes.length} {agentes.length === 1 ? 'agente' : 'agentes'}
            {resp.length ? ` · Responsáveis: ${resp.join(', ')}` : s ? ' · sem responsável' : ''}
          </span>
          {sup && <span className="org-responde pequeno">Supervisor: {sup.nome}</span>}
        </span>
      </div>
      <div className="org-galhos">
        {agentes.length ? (
          <Arvore agentes={agentes} organiza={organiza} />
        ) : (
          <p className="discreto pequeno org-vazio">
            {s ? 'Arraste agentes para cá.' : 'Todos os agentes têm setor.'}
          </p>
        )}
      </div>
    </div>
  )
}

import type { Aprovacao, Aviso, Entrega, Execucao, Id } from '@broto/tipos'

/** O que uma pessoa vê no workspace, para filtrar o tempo real com a mesma regra das rotas. */
export interface VisaoDoAviso {
  pessoaId: Id
  /** escopo 'tudo': vê todos os agentes e setores */
  tudo: boolean
  ve: (agenteId: Id) => boolean
  setores: ReadonlySet<Id>
  /** tem auditoria.ver: vê todas as mudanças */
  auditoria: boolean
  /** pode decidir os pedidos de ok deste agente (vê o pedido inteiro mesmo fora da conversa) */
  decide: (agenteId: Id) => boolean
}

/**
 * Participa da conversa? `true`/`false` pela lista de participantes (pessoas); `null` quando a
 * conversa já não existe (foi apagada).
 */
export type Participa = (conversaId: Id) => boolean | null

/**
 * A execução como esta pessoa a vê (#662): de conversa em que ela não está, só id, estado, agente
 * e números; sem pedido, título, passos, erro nem a conversa. Sem conversa (rotina, tarefa), inteira.
 */
export function execucaoPara(e: Execucao, participa: Participa): Execucao {
  if (!e.conversaId || participa(e.conversaId) === true) return e
  return {
    ...e,
    conversaId: null,
    threadId: null,
    pessoaId: null,
    pedido: '',
    titulo: '',
    passos: [],
    erro: null,
    reservada: true,
  }
}

/**
 * O pedido de ok como esta pessoa o vê (#662): quem participa da conversa ou decide o pedido vê
 * inteiro; os outros, só id, estado e agente.
 */
export function aprovacaoPara(
  ap: Aprovacao,
  participa: Participa,
  decide: (agenteId: Id) => boolean,
): Aprovacao {
  if (!ap.conversaId || participa(ap.conversaId) === true || decide(ap.agenteId)) return ap
  const { versao: _versao, ...resto } = ap
  return {
    ...resto,
    conversaId: null,
    ferramenta: '',
    argumentos: {},
    titulo: '',
    resumo: '',
    motivo: '',
    reservada: true,
  }
}

/**
 * A conversa da execução: o id, null quando ela não tem conversa e undefined quando a execução
 * não existe mais (apagada; entrega não tem chave estrangeira para ela).
 */
export type ConversaDaExecucao = (execucaoId: Id) => Id | null | undefined

/**
 * A entrega é para esta pessoa (#675)? Vê o agente e, se o arquivo saiu de uma conversa, participa
 * dela ou decide os pedidos do agente. A mesma regra no arquivo, na lista, no fixar e no /eventos.
 * Se a execução foi apagada, não dá para saber de que conversa veio: só quem decide os pedidos vê.
 */
export function entregaVisivel(
  e: Pick<Entrega, 'agenteId' | 'execucaoId'>,
  v: Pick<VisaoDoAviso, 've' | 'decide'>,
  participa: Participa,
  conversaDaExecucao: ConversaDaExecucao,
): boolean {
  if (!v.ve(e.agenteId)) return false
  if (!e.execucaoId) return true
  const conversa = conversaDaExecucao(e.execucaoId)
  if (conversa === undefined) return v.decide(e.agenteId)
  return !conversa || participa(conversa) === true || v.decide(e.agenteId)
}

/**
 * O aviso que esta pessoa pode receber pelo /eventos (#593), ou null. Segue a regra da rota REST
 * de cada coisa: conversa e mensagem só para quem participa; o resto pelo escopo de agentes e
 * setores. Tipo novo de aviso precisa entrar aqui (o `never` no fim quebra o typecheck).
 */
export function avisoVisivel(
  a: Aviso,
  v: VisaoDoAviso,
  participa: Participa,
  conversaDaExecucao: ConversaDaExecucao = () => null,
): Aviso | null {
  const ou = (ok: boolean) => (ok ? a : null)
  const doAgente = (id: Id | null) => id === null || v.ve(id)
  switch (a.tipo) {
    case 'mensagem':
    case 'mensagem-alterada':
      return ou(participa(a.conversaId) === true)
    // escopo da conversa mudou: só quem participa dela e vê o agente
    case 'escopo':
      return ou(participa(a.conversaId) === true && v.ve(a.agenteId))
    case 'conversa': {
      const p = participa(a.conversa.id)
      if (p === true) return a
      // canal apagado: todos tiram da lista, mas sem nome nem descrição
      if (p === null && a.removida) {
        const c = a.conversa
        return {
          tipo: 'conversa',
          removida: true,
          conversa: {
            id: c.id,
            workspaceId: c.workspaceId,
            tipo: c.tipo,
            nome: '',
            descricao: '',
            agenteId: null,
            criadoEm: c.criadoEm,
          },
        }
      }
      return null
    }
    case 'agente':
      return ou(v.ve(a.agente.id))
    case 'execucao':
      if (!v.ve(a.execucao.agenteId)) return null
      return { ...a, execucao: execucaoPara(a.execucao, participa) }
    case 'aprovacao':
      // quem decide o pedido recebe mesmo sem ver o agente (é a ele que o pedido vai)
      if (!v.ve(a.aprovacao.agenteId) && !v.decide(a.aprovacao.agenteId)) return null
      return { ...a, aprovacao: aprovacaoPara(a.aprovacao, participa, v.decide) }
    case 'delegacao':
      return ou(v.ve(a.delegacao.deAgenteId) || v.ve(a.delegacao.paraAgenteId))
    case 'tarefa':
      return ou(doAgente(a.tarefa.agenteId))
    case 'rotina':
      return ou(v.ve(a.rotina.agenteId))
    case 'memoria':
      return ou(v.ve(a.memoria.agenteId))
    case 'habilidade':
      return ou(doAgente(a.habilidade.agenteId))
    case 'entrega':
      return ou(entregaVisivel(a.entrega, v, participa, conversaDaExecucao))
    case 'pagina':
      return ou(v.tudo || !a.pagina.setorId || v.setores.has(a.pagina.setorId))
    case 'tela':
      return ou(v.ve(a.tela.agenteId))
    case 'tela_uso':
      return ou(v.ve(a.agenteId))
    case 'setor':
      // setor apagado: todos tiram da lista, só com o id
      if (a.removido) {
        const x = a.setor
        return {
          tipo: 'setor',
          removido: true,
          setor: {
            id: x.id,
            workspaceId: x.workspaceId,
            nome: '',
            cor: '',
            responsavelId: null,
            substitutoId: null,
            supervisorId: null,
            autonomia: {} as typeof x.autonomia,
            ordem: 0,
            criadoEm: x.criadoEm,
          },
        }
      }
      return ou(v.tudo || v.setores.has(a.setor.id))
    case 'proposta':
      return ou(v.ve(a.proposta.agenteId))
    case 'mudanca': {
      const m = a.mudanca
      return ou(
        v.auditoria ||
          (m.alvoTipo === 'agente' && v.ve(m.alvoId)) ||
          m.alvoTipo === 'rotina' ||
          (m.alvoTipo === 'pessoa' && m.alvoId === v.pessoaId),
      )
    }
    // sem dono: a lista é a mesma para todo o workspace (GET /cofre, /conexoes, /maquinas...)
    case 'cofre':
    case 'conexao':
    case 'maquina':
    case 'contas_ia':
    case 'cargoTime':
    case 'membros':
    case 'workspace':
      return a
    default: {
      // tipo fora da lista (um cast, dado antigo): não entrega
      const _nunca: never = a
      return null
    }
  }
}

/** Avisos que mudam o que a pessoa vê (escopo, setores, agentes das conversas dela). */
export const MUDA_VISAO: ReadonlySet<Aviso['tipo']> = new Set([
  'membros',
  'workspace',
  'agente',
  'setor',
  'conversa',
])

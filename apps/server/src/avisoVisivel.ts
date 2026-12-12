import type { Aviso, Id } from '@broto/tipos'

/** O que uma pessoa vê no workspace, para filtrar o tempo real com a mesma regra das rotas. */
export interface VisaoDoAviso {
  pessoaId: Id
  /** escopo 'tudo': vê todos os agentes e setores */
  tudo: boolean
  ve: (agenteId: Id) => boolean
  setores: ReadonlySet<Id>
  /** tem auditoria.ver: vê todas as mudanças */
  auditoria: boolean
}

/**
 * Participa da conversa? `true`/`false` pela lista de participantes (pessoas); `null` quando a
 * conversa já não existe (foi apagada).
 */
export type Participa = (conversaId: Id) => boolean | null

/**
 * O aviso que esta pessoa pode receber pelo /eventos (#593), ou null. Segue a regra da rota REST
 * de cada coisa: conversa e mensagem só para quem participa; o resto pelo escopo de agentes e
 * setores. Tipo novo de aviso precisa entrar aqui (o `never` no fim quebra o typecheck).
 */
export function avisoVisivel(a: Aviso, v: VisaoDoAviso, participa: Participa): Aviso | null {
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
      return ou(v.ve(a.execucao.agenteId))
    case 'aprovacao':
      return ou(v.ve(a.aprovacao.agenteId))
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
      return ou(v.ve(a.entrega.agenteId))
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

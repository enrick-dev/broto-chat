/**
 * Aplicar e desfazer mudanças de gestão (ver `@broto/tipos` gestao). É o mesmo caminho para o
 * agente principal (pela ferramenta), para uma proposta aprovada e para desfazer pela tela:
 * confere a permissão de quem responde pela mudança, aplica, grava antes e depois no histórico e
 * registra na auditoria.
 */
import type { Banco } from '@broto/db'
import {
  ACESSOS_PADRAO,
  type Agente,
  type Aviso,
  descreveItem,
  type Id,
  type ItemGestao,
  type Mudanca,
  NOME_CAMPO,
  type Permissao,
  permissoesDe,
  permissoesDoItem,
  type Workspace,
} from '@broto/tipos'
import { proxima, valida } from './cron'

export interface Autor {
  tipo: 'pessoa' | 'agente'
  id: Id | null
  /** quem responde pela mudança: a própria pessoa, ou por quem o agente trabalhava */
  emNomeDe: Id | null
  execucaoId?: Id | null
  propostaId?: Id | null
  motivo?: string
}

export function permissoesDaPessoa(db: Banco, ws: Workspace, pessoaId: Id | null): Set<Permissao> {
  if (!pessoaId) return new Set()
  const m = db.membro(ws.id, pessoaId)
  if (!m) return new Set()
  return permissoesDe({
    cargo: m.cargo,
    cargos: m.cargos,
    todos: ws.ajustes.permissoesTodos,
    cargosTime: db.cargosTime(ws.id),
  })
}

const nomeDe = (db: Banco) => (id: Id) => db.agente(id)?.nome ?? 'agente desconhecido'

/** Confere se dá para aplicar: permissão de quem responde e os dados fazem sentido no workspace. */
export function confereItem(db: Banco, ws: Workspace, item: ItemGestao, pessoaId: Id | null) {
  if (!pessoaId) throw new Error('não há uma pessoa por quem fazer esta mudança; proponha em vez de aplicar')
  const perms = permissoesDaPessoa(db, ws, pessoaId)
  const exige = [...permissoesDoItem(item)]
  // dar a gestão do time a outro agente é dar poder sobre o time: pede o mesmo que mudar ajustes
  if (item.tipo !== 'alterar_ajustes' && item.tipo !== 'criar_rotina' && item.dados.acessos?.gestao)
    exige.push('workspace.ajustes')
  const falta = exige.filter((p) => !perms.has(p))
  // quem cuida de um agente pode mexer nele mesmo sem "editar agentes"
  if (item.tipo === 'alterar_agente' && falta.length === 1 && falta[0] === 'agentes.editar') {
    const a = db.agente(item.agenteId)
    if (a?.responsavelId === pessoaId) falta.length = 0
  }
  if (falta.length) throw new Error(`quem pediu não tem permissão para isto (${falta.join(', ')})`)
  confereDados(db, ws, item)
}

/** Os dados fazem sentido no workspace (sem olhar permissão): agente existe, nome livre, cron válido. */
export function confereDados(db: Banco, ws: Workspace, item: ItemGestao) {
  if (item.tipo === 'criar_agente' || item.tipo === 'alterar_agente') {
    const d = item.dados
    if (item.tipo === 'alterar_agente') {
      const a = db.agente(item.agenteId)
      if (!a || a.workspaceId !== ws.id || a.arquivado) throw new Error('agente não encontrado')
    }
    if (d.nome) {
      const outro = db.agentePorNome(ws.id, d.nome)
      if (outro && (item.tipo === 'criar_agente' || outro.id !== item.agenteId))
        throw new Error(`já existe um agente chamado ${d.nome}`)
    }
    if (d.setorId && !db.setores(ws.id).some((s) => s.id === d.setorId))
      throw new Error('setor não encontrado')
    if (d.responsavelId && !db.membro(ws.id, d.responsavelId))
      throw new Error('o responsável não está no time')
  }
  if (item.tipo === 'criar_rotina') {
    const a = db.agente(item.agenteId)
    if (!a || a.workspaceId !== ws.id || a.arquivado) throw new Error('agente não encontrado')
    const erro = valida(item.dados.quando)
    if (erro) throw new Error(`quando: ${erro}`)
  }
}

const so = (o: Record<string, unknown>, chaves: string[]) =>
  Object.fromEntries(chaves.filter((k) => k in o).map((k) => [k, o[k]]))

/** Aplica um item já conferido. Devolve a linha do histórico. */
export function aplicaItem(
  db: Banco,
  ws: Workspace,
  item: ItemGestao,
  autor: Autor,
  avisa: (a: Aviso) => void,
): Mudanca {
  const base = {
    workspaceId: ws.id,
    autorTipo: autor.tipo,
    autorId: autor.id,
    emNomeDe: autor.emNomeDe,
    execucaoId: autor.execucaoId ?? null,
    propostaId: autor.propostaId ?? null,
    motivo: autor.motivo ?? '',
  }
  let m: Mudanca
  if (item.tipo === 'criar_agente') {
    const d = item.dados
    const cerebro = ws.ajustes.cerebroPadrao
    const a = db.criaAgente(ws.id, {
      nome: d.nome,
      funcao: d.funcao ?? '',
      cor: d.cor ?? 'ouro',
      instrucoes: d.instrucoes ?? '',
      provedor: d.provedor ?? cerebro?.provedor ?? 'demo',
      modelo: d.modelo ?? cerebro?.modelo ?? 'demo',
      ...(d.esforco ? { esforco: d.esforco } : {}),
      acessos: { ...ACESSOS_PADRAO, ...(d.acessos ?? {}) },
      responsavelId: d.responsavelId ?? autor.emNomeDe,
      criadoPor: autor.emNomeDe,
      setorId: d.setorId ?? null,
    })
    const resto = so(d, ['autonomia', 'pausado', 'limiteMensal'])
    const final = Object.keys(resto).length
      ? (db.atualizaAgente(a.id, {
          ...(d.autonomia ? { autonomia: { ...a.autonomia, ...d.autonomia } } : {}),
          ...(d.pausado !== undefined ? { pausado: d.pausado } : {}),
          ...(d.limiteMensal !== undefined ? { limiteMensal: d.limiteMensal } : {}),
        }) as Agente)
      : a
    m = db.registraMudanca({
      ...base,
      alvoTipo: 'agente',
      alvoId: a.id,
      alvoNome: a.nome,
      acao: 'criar',
      antes: null,
      depois: d,
    })
    avisa({ tipo: 'agente', agente: final })
  } else if (item.tipo === 'alterar_agente') {
    const a = db.agente(item.agenteId) as Agente
    const d = { ...item.dados } as Record<string, unknown>
    // acessos e autonomia juntam com o que já existe: mudar um grupo não apaga os outros
    if (item.dados.acessos) d.acessos = { ...a.acessos, ...item.dados.acessos }
    if (item.dados.autonomia) d.autonomia = { ...a.autonomia, ...item.dados.autonomia }
    const antes = so(a as unknown as Record<string, unknown>, Object.keys(d))
    const novo = db.atualizaAgente(a.id, d as Partial<Agente>) as Agente
    m = db.registraMudanca({
      ...base,
      alvoTipo: 'agente',
      alvoId: a.id,
      alvoNome: a.nome,
      acao: 'alterar',
      antes,
      depois: d,
    })
    avisa({ tipo: 'agente', agente: novo })
  } else if (item.tipo === 'alterar_ajustes') {
    const d = { ...item.dados }
    if (d.autonomia) d.autonomia = { ...ws.ajustes.autonomia, ...(d.autonomia as object) }
    const antes = so(ws.ajustes as unknown as Record<string, unknown>, Object.keys(d))
    const novo = db.atualizaWorkspace(ws.id, { ajustes: d })
    if (novo) avisa({ tipo: 'workspace' })
    m = db.registraMudanca({
      ...base,
      alvoTipo: 'workspace',
      alvoId: ws.id,
      alvoNome: ws.nome,
      acao: 'alterar',
      antes,
      depois: d,
    })
    avisa({ tipo: 'workspace' } as Aviso)
  } else {
    const d = item.dados
    const r = db.criaRotina({
      workspaceId: ws.id,
      agenteId: item.agenteId,
      nome: d.nome.slice(0, 80),
      quando: d.quando,
      instrucao: d.instrucao.slice(0, 8000),
      conversaId: d.conversaId ?? null,
      proximaEm: proxima(d.quando, Date.now(), ws.ajustes.fuso),
    })
    m = db.registraMudanca({
      ...base,
      alvoTipo: 'rotina',
      alvoId: r.id,
      alvoNome: r.nome,
      acao: 'criar',
      antes: null,
      depois: d,
    })
    avisa({ tipo: 'rotina', rotina: r })
  }
  avisa({ tipo: 'mudanca', mudanca: m })
  db.registra({
    workspaceId: ws.id,
    tipo: `gestao.${item.tipo}`,
    atorTipo: autor.tipo,
    atorId: autor.id,
    resumo: descreveItem(item, nomeDe(db)),
    dados: {
      mudancaId: m.id,
      emNomeDe: autor.emNomeDe,
      execucaoId: autor.execucaoId ?? null,
      propostaId: autor.propostaId ?? null,
    },
  })
  return m
}

/**
 * Desfaz uma mudança: alterações voltam ao valor de antes; um agente criado vai para o arquivo
 * (as conversas dele ficam); uma rotina criada é apagada. Se o mesmo campo mudou de novo
 * depois, pede para desfazer a mais nova primeiro.
 */
export function desfaz(db: Banco, mudancaId: Id, pessoaId: Id, avisa: (a: Aviso) => void): Mudanca {
  const m = db.mudanca(mudancaId)
  if (!m) throw new Error('mudança não encontrada')
  if (m.desfeitaEm) throw new Error('esta mudança já foi desfeita')
  if (m.acao === 'desfazer') throw new Error('para voltar, desfaça a mudança original de novo pela tela')
  const ws = db.workspace(m.workspaceId) as Workspace
  const depois = db
    .mudancas(ws.id, { alvoId: m.alvoId, limite: 200 })
    .filter((x) => x.criadoEm > m.criadoEm && !x.desfeitaEm && x.acao !== 'desfazer')
  const mexeu = depois.find((x) => Object.keys(x.depois).some((k) => k in m.depois))
  if (mexeu) throw new Error('este campo mudou de novo depois; desfaça a mudança mais nova primeiro')
  const base = {
    workspaceId: ws.id,
    alvoTipo: m.alvoTipo,
    alvoId: m.alvoId,
    alvoNome: m.alvoNome,
    acao: 'desfazer' as const,
    autorTipo: 'pessoa' as const,
    autorId: pessoaId,
    emNomeDe: pessoaId,
    execucaoId: null,
    propostaId: null,
    motivo: `desfez a mudança de ${new Date(m.criadoEm).toLocaleString('pt-BR')}`,
  }
  let volta: Mudanca
  if (m.alvoTipo === 'agente') {
    const a = db.agente(m.alvoId)
    if (!a) throw new Error('o agente não existe mais')
    if (m.acao === 'criar') {
      const x = db.atualizaAgente(a.id, { arquivado: true, estado: 'dormindo' }) as Agente
      volta = db.registraMudanca({ ...base, antes: { arquivado: false }, depois: { arquivado: true } })
      avisa({ tipo: 'agente', agente: x })
    } else {
      const atual = so(a as unknown as Record<string, unknown>, Object.keys(m.antes ?? {}))
      const x = db.atualizaAgente(a.id, (m.antes ?? {}) as Partial<Agente>) as Agente
      volta = db.registraMudanca({ ...base, antes: atual, depois: m.antes ?? {} })
      avisa({ tipo: 'agente', agente: x })
    }
  } else if (m.alvoTipo === 'workspace') {
    const atual = so(ws.ajustes as unknown as Record<string, unknown>, Object.keys(m.antes ?? {}))
    const novo = db.atualizaWorkspace(ws.id, { ajustes: m.antes ?? {} })
    if (novo) avisa({ tipo: 'workspace' })
    volta = db.registraMudanca({ ...base, antes: atual, depois: m.antes ?? {} })
  } else {
    if (db.rotina(m.alvoId)) db.apagaRotina(m.alvoId)
    volta = db.registraMudanca({ ...base, antes: m.depois, depois: { apagada: true } })
  }
  db.marcaDesfeita(m.id, pessoaId)
  avisa({ tipo: 'mudanca', mudanca: db.mudanca(m.id) as Mudanca })
  avisa({ tipo: 'mudanca', mudanca: volta })
  db.registra({
    workspaceId: ws.id,
    tipo: 'gestao.desfeita',
    atorTipo: 'pessoa',
    atorId: pessoaId,
    resumo: `Desfez: ${resumoMudanca(m)}`,
    dados: { mudancaId: m.id, desfazId: volta.id },
  })
  return volta
}

export function resumoMudanca(m: Pick<Mudanca, 'acao' | 'alvoTipo' | 'alvoNome' | 'depois'>) {
  const campos = Object.keys(m.depois)
    .map((k) => NOME_CAMPO[k] ?? k)
    .join(', ')
  if (m.acao === 'criar')
    return m.alvoTipo === 'agente' ? `criou o agente ${m.alvoNome}` : `criou a rotina ${m.alvoNome}`
  if (m.acao === 'desfazer') return `desfez ${campos} de ${m.alvoNome}`
  return m.alvoTipo === 'workspace' ? `mudou ${campos} do workspace` : `mudou ${campos} de ${m.alvoNome}`
}

/**
 * Aplicar e desfazer mudanças de gestão (ver `@broto/tipos` gestao). É o mesmo caminho para o
 * agente principal (pela ferramenta), para uma proposta aprovada e para desfazer pela tela:
 * confere a permissão de quem responde pela mudança, aplica, grava antes e depois no histórico e
 * registra na auditoria.
 *
 * Além de agentes, ajustes e rotinas, cobre pessoas (convite, cargos, setores e o que veem),
 * cargos do time, setores, o cofre (só nome, descrição, quem usa e validade), apps (nome, ligar e
 * desligar) e máquinas (nome). Segredo nunca passa por aqui: valor do cofre, token de app e
 * endereço de servidor só mudam pela tela, por uma pessoa.
 */
import type { Banco } from '@broto/db'
import {
  ACESSOS_PADRAO,
  type Agente,
  type AlvoMudanca,
  type Aviso,
  type CargoTime,
  type Conexao,
  type Conversa,
  type Convite,
  chaveApp,
  descreveItem,
  type Id,
  type ItemGestao,
  type Maquina,
  type MembroEquipe,
  type Mudanca,
  type Participante,
  type Permissao,
  permissoesDe,
  permissoesDoItem,
  podeNoCanal,
  resumoDaMudanca,
  type Setor,
  type Workspace,
} from '@broto/tipos'
import { proxima, valida } from '@broto/tipos/cron'

/**
 * O que acontece fora do banco quando a gestão muda algo: mandar o e-mail do convite, fechar e
 * testar um app, desligar uma máquina. O servidor preenche; nos testes fica vazio.
 */
export interface GanchosGestao {
  convidou?: (convite: Convite, ws: Workspace, quem: Id | null) => void
  conexaoMudou?: (conexao: Conexao, ligar: boolean | undefined) => void
  conexaoApagada?: (conexao: Conexao) => void
  maquinaApagada?: (maquina: Maquina) => void
}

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

function canalDoWs(db: Banco, ws: Workspace, id: Id): Conversa {
  const c = doWs(db.conversa(id), ws, 'canal')
  if (c.tipo !== 'canal') throw new Error('canal não encontrado')
  return c
}

/** Como uma pessoa ou agente aparece no histórico do canal ("@Lia" é agente). */
function quemEntra(db: Banco, p: Participante): string {
  return p.tipo === 'agente' ? `@${db.agente(p.id)?.nome ?? '?'}` : (db.pessoa(p.id)?.nome ?? '?')
}

const nomeDe = (db: Banco) => (id: Id) => db.agente(id)?.nome ?? 'agente desconhecido'

const doWs = <T extends { workspaceId: Id }>(x: T | null, ws: Workspace, o: string): T => {
  if (!x || x.workspaceId !== ws.id) throw new Error(`${o} não encontrado`)
  return x
}

/** Confere se dá para aplicar: permissão de quem responde e os dados fazem sentido no workspace. */
export function confereItem(db: Banco, ws: Workspace, item: ItemGestao, pessoaId: Id | null) {
  if (!pessoaId) throw new Error('não há uma pessoa por quem fazer esta mudança; proponha em vez de aplicar')
  const perms = permissoesDaPessoa(db, ws, pessoaId)
  const exige = [...permissoesDoItem(item)]
  // dar a gestão do time a outro agente é dar poder sobre o time: pede o mesmo que mudar ajustes
  if ((item.tipo === 'criar_agente' || item.tipo === 'alterar_agente') && item.dados.acessos?.gestao)
    exige.push('workspace.ajustes')
  const falta = exige.filter((p) => !perms.has(p))
  // quem cuida de um agente pode mexer nele mesmo sem "editar agentes"
  if (item.tipo === 'alterar_agente' && falta.length === 1 && falta[0] === 'agentes.editar') {
    if (db.agente(item.agenteId)?.responsavelId === pessoaId) falta.length = 0
  }
  // quem lidera um setor (ou cobre quem lidera) mexe nele sem "organizar o time"
  if (item.tipo === 'alterar_setor' && falta.length === 1 && falta[0] === 'equipe.organizar') {
    const st = db.setor(item.setorId)
    if (st && (st.responsavelId === pessoaId || st.substitutoId === pessoaId)) falta.length = 0
  }
  // num canal, as exceções dele (por cargo ou pessoa) valem acima do padrão
  if ((item.tipo === 'alterar_canal' || item.tipo === 'apagar_canal') && falta.length) {
    const conv = db.conversa(item.conversaId)
    const m = db.membro(ws.id, pessoaId)
    if (conv && m) {
      const ctxPerm = {
        cargo: m.cargo,
        cargos: m.cargos,
        todos: ws.ajustes.permissoesTodos,
        cargosTime: db.cargosTime(ws.id),
      }
      if (podeNoCanal('gerenciar', pessoaId, ctxPerm, conv.permissoes ?? []).pode) falta.length = 0
    }
  }
  if (falta.length) throw new Error(`quem pediu não tem permissão para isto (${falta.join(', ')})`)
  confereDados(db, ws, item)
  confereQuemPode(db, ws, item, pessoaId, perms)
}

/** Ninguém dá o que não tem, e o papel de dono não passa pela gestão. */
function confereQuemPode(db: Banco, ws: Workspace, item: ItemGestao, pessoaId: Id, perms: Set<Permissao>) {
  const darSo = (novas: Permissao[], antes: Permissao[] = []) => {
    const falta = novas.filter((p) => !antes.includes(p) && !perms.has(p))
    if (falta.length) throw new Error(`quem pediu não pode dar o que não tem (${falta.join(', ')})`)
  }
  if (item.tipo === 'criar_cargo') darSo(item.dados.permissoes ?? [])
  if (item.tipo === 'alterar_cargo' && item.dados.permissoes)
    darSo(item.dados.permissoes, db.cargoTime(item.cargoId)?.permissoes)
  if (item.tipo === 'alterar_pessoa') {
    const alvo = db.membro(ws.id, item.pessoaId) as MembroEquipe
    if (item.dados.cargo !== undefined && item.dados.cargo !== alvo.cargo) {
      if (db.cargo(ws.id, pessoaId) !== 'dono') throw new Error('só quem é dono muda o papel das pessoas')
      if (alvo.cargo === 'dono') throw new Error('o papel de um dono só muda pela tela')
    }
    const novos = (item.dados.cargos ?? []).filter((id) => !alvo.cargos.includes(id))
    for (const id of novos) darSo(db.cargoTime(id)?.permissoes ?? [])
  }
  if (item.tipo === 'remover_pessoa') {
    if (item.pessoaId === pessoaId) throw new Error('para sair do time, use a tela')
    if (db.cargo(ws.id, item.pessoaId) === 'dono') throw new Error('um dono só sai do time pela tela')
  }
}

/** Os dados fazem sentido no workspace (sem olhar permissão): o alvo existe, nome livre, cron válido. */
export function confereDados(db: Banco, ws: Workspace, item: ItemGestao) {
  const membro = (id: Id | null | undefined, o: string) => {
    if (id && !db.membro(ws.id, id)) throw new Error(`${o} não está no time`)
  }
  switch (item.tipo) {
    case 'criar_agente':
    case 'alterar_agente': {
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
      membro(d.responsavelId, 'o responsável')
      if (d.maquinaId) doWs(db.maquina(d.maquinaId), ws, 'máquina')
      return
    }
    case 'criar_rotina': {
      const a = db.agente(item.agenteId)
      if (!a || a.workspaceId !== ws.id || a.arquivado) throw new Error('agente não encontrado')
      const erro = valida(item.dados.quando)
      if (erro) throw new Error(`quando: ${erro}`)
      return
    }
    case 'alterar_ajustes':
      return
    case 'convidar_pessoa': {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(item.dados.email)) throw new Error('e-mail inválido')
      const ja = db.pessoaPorEmail(item.dados.email)
      if (ja && db.cargo(ws.id, ja.id)) throw new Error(`${ja.nome} já está no time`)
      return
    }
    case 'alterar_pessoa': {
      if (!db.membro(ws.id, item.pessoaId)) throw new Error('essa pessoa não está no time')
      const cargos = new Set(db.cargosTime(ws.id).map((c) => c.id))
      if (item.dados.cargos?.some((id) => !cargos.has(id))) throw new Error('cargo não encontrado')
      const setores = new Set(db.setores(ws.id).map((s) => s.id))
      if (item.dados.setores?.some((id) => !setores.has(id))) throw new Error('setor não encontrado')
      return
    }
    case 'remover_pessoa':
      if (!db.membro(ws.id, item.pessoaId)) throw new Error('essa pessoa não está no time')
      return
    case 'criar_cargo':
    case 'alterar_cargo': {
      const atual = item.tipo === 'alterar_cargo' ? doWs(db.cargoTime(item.cargoId), ws, 'cargo') : null
      const nome = item.dados.nome?.toLowerCase()
      if (nome && db.cargosTime(ws.id).some((c) => c.nome.toLowerCase() === nome && c.id !== atual?.id))
        throw new Error(`já existe o cargo ${item.dados.nome}`)
      return
    }
    case 'apagar_cargo':
      doWs(db.cargoTime(item.cargoId), ws, 'cargo')
      return
    case 'criar_setor':
    case 'alterar_setor': {
      const atual = item.tipo === 'alterar_setor' ? doWs(db.setor(item.setorId), ws, 'setor') : null
      const nome = item.dados.nome?.toLowerCase()
      if (nome && db.setores(ws.id).some((s) => s.nome.toLowerCase() === nome && s.id !== atual?.id))
        throw new Error(`já existe o setor ${item.dados.nome}`)
      membro(item.dados.responsavelId, 'quem lidera')
      membro(item.dados.substitutoId, 'quem cobre')
      return
    }
    case 'apagar_setor':
      doWs(db.setor(item.setorId), ws, 'setor')
      return
    case 'criar_canal':
    case 'alterar_canal': {
      const atual = item.tipo === 'alterar_canal' ? canalDoWs(db, ws, item.conversaId) : null
      const nome = item.dados.nome?.toLowerCase()
      if (nome && db.canais(ws.id).some((c) => c.nome.toLowerCase() === nome && c.id !== atual?.id))
        throw new Error(`já existe o canal #${item.dados.nome}`)
      for (const p of [...(item.dados.entram ?? []), ...(item.dados.saem ?? [])]) {
        if (p.tipo === 'pessoa' ? !db.membro(ws.id, p.id) : db.agente(p.id)?.workspaceId !== ws.id)
          throw new Error('quem entra ou sai do canal não está no time')
      }
      return
    }
    case 'apagar_canal':
      canalDoWs(db, ws, item.conversaId)
      return
    case 'alterar_cofre':
    case 'apagar_cofre': {
      doWs(db.itemCofre(item.itemId), ws, 'item do cofre')
      if (item.tipo === 'alterar_cofre')
        for (const id of item.dados.agentes ?? []) {
          const a = db.agente(id)
          if (!a || a.workspaceId !== ws.id) throw new Error('agente não encontrado')
        }
      return
    }
    case 'alterar_conexao':
    case 'apagar_conexao':
      doWs(db.conexao(item.conexaoId), ws, 'app')
      return
    case 'alterar_maquina':
    case 'apagar_maquina': {
      const m = doWs(db.maquina(item.maquinaId), ws, 'máquina')
      // apagar uma máquina na nuvem apaga a VPS no provedor: só pela tela
      if (item.tipo === 'apagar_maquina' && m.nuvem)
        throw new Error('esta máquina é uma VPS na nuvem; apague pela tela de máquinas')
      return
    }
  }
}

const so = (o: object, chaves: string[]) =>
  Object.fromEntries(chaves.filter((k) => k in o).map((k) => [k, (o as Record<string, unknown>)[k]]))

/** Aplica um item já conferido. Devolve a linha do histórico. */
export function aplicaItem(
  db: Banco,
  ws: Workspace,
  item: ItemGestao,
  autor: Autor,
  avisa: (a: Aviso) => void,
  ganchos: GanchosGestao = {},
): Mudanca {
  const registra = (
    alvoTipo: AlvoMudanca,
    alvoId: Id,
    alvoNome: string,
    acao: Mudanca['acao'],
    antes: Record<string, unknown> | null,
    depois: Record<string, unknown>,
  ) =>
    db.registraMudanca({
      workspaceId: ws.id,
      autorTipo: autor.tipo,
      autorId: autor.id,
      emNomeDe: autor.emNomeDe,
      execucaoId: autor.execucaoId ?? null,
      propostaId: autor.propostaId ?? null,
      motivo: autor.motivo ?? '',
      alvoTipo,
      alvoId,
      alvoNome,
      acao,
      antes,
      depois,
    })
  const m = aplicaNoBanco(db, ws, item, autor, avisa, ganchos, registra)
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

type Registra = (
  alvoTipo: AlvoMudanca,
  alvoId: Id,
  alvoNome: string,
  acao: Mudanca['acao'],
  antes: Record<string, unknown> | null,
  depois: Record<string, unknown>,
) => Mudanca

function aplicaNoBanco(
  db: Banco,
  ws: Workspace,
  item: ItemGestao,
  autor: Autor,
  avisa: (a: Aviso) => void,
  ganchos: GanchosGestao,
  registra: Registra,
): Mudanca {
  switch (item.tipo) {
    case 'criar_agente': {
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
        setorId:
          d.setorId ??
          (d.setorNome
            ? (db.setores(ws.id).find((x) => x.nome.toLowerCase() === d.setorNome?.toLowerCase())?.id ?? null)
            : null),
      })
      const resto = so(d, ['autonomia', 'pausado', 'limiteMensal', 'maquinaId'])
      const final = Object.keys(resto).length
        ? (db.atualizaAgente(a.id, {
            ...(d.autonomia ? { autonomia: { ...a.autonomia, ...d.autonomia } } : {}),
            ...(d.pausado !== undefined ? { pausado: d.pausado } : {}),
            ...(d.limiteMensal !== undefined ? { limiteMensal: d.limiteMensal } : {}),
            ...(d.maquinaId !== undefined ? { maquinaId: d.maquinaId } : {}),
          }) as Agente)
        : a
      avisa({ tipo: 'agente', agente: final })
      return registra('agente', a.id, a.nome, 'criar', null, d)
    }
    case 'alterar_agente': {
      const a = db.agente(item.agenteId) as Agente
      const d = { ...item.dados } as Record<string, unknown>
      // ADR 0028: agente somente local nunca vai para a nuvem; só uma pessoa liga ou desliga isso
      if (
        a.somenteLocal &&
        typeof d.provedor === 'string' &&
        d.provedor !== 'ollama' &&
        d.provedor !== 'demo'
      )
        throw new Error(`${a.nome} é somente local: não dá para trocar para a nuvem (${d.provedor}).`)
      // acessos e autonomia juntam com o que já existe: mudar um grupo não apaga os outros
      if (item.dados.acessos) d.acessos = { ...a.acessos, ...item.dados.acessos }
      if (item.dados.autonomia) d.autonomia = { ...a.autonomia, ...item.dados.autonomia }
      const antes = so(a, Object.keys(d))
      const novo = db.atualizaAgente(a.id, d as Partial<Agente>) as Agente
      avisa({ tipo: 'agente', agente: novo })
      return registra('agente', a.id, a.nome, 'alterar', antes, d)
    }
    case 'alterar_ajustes': {
      const d = { ...item.dados }
      if (d.autonomia) d.autonomia = { ...ws.ajustes.autonomia, ...(d.autonomia as object) }
      const antes = so(ws.ajustes, Object.keys(d))
      db.atualizaWorkspace(ws.id, { ajustes: d })
      avisa({ tipo: 'workspace' })
      return registra('workspace', ws.id, ws.nome, 'alterar', antes, d)
    }
    case 'criar_rotina': {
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
      avisa({ tipo: 'rotina', rotina: r })
      return registra('rotina', r.id, r.nome, 'criar', null, d)
    }
    case 'convidar_pessoa': {
      const c = db.criaConvite({
        workspaceId: ws.id,
        email: item.dados.email,
        cargo: item.dados.cargo,
        criadoPor: autor.emNomeDe,
      })
      ganchos.convidou?.(c, ws, autor.emNomeDe)
      avisa({ tipo: 'membros' })
      return registra('convite', c.id, c.email, 'criar', null, { email: c.email, cargo: c.cargo })
    }
    case 'alterar_pessoa': {
      const alvo = db.membro(ws.id, item.pessoaId) as MembroEquipe
      const d = item.dados
      const antes = so(alvo, Object.keys(d))
      mudaPessoa(db, ws.id, alvo.id, { ...d })
      avisa({ tipo: 'membros' })
      return registra('pessoa', alvo.id, alvo.nome, 'alterar', antes, { ...d })
    }
    case 'remover_pessoa': {
      const alvo = db.membro(ws.id, item.pessoaId) as MembroEquipe
      db.removeMembro(ws.id, alvo.id)
      avisa({ tipo: 'membros' })
      const antes = so(alvo, ['nome', 'email', 'cargo', 'cargos', 'setores', 'escopo'])
      return registra('pessoa', alvo.id, alvo.nome, 'apagar', antes, { removida: true })
    }
    case 'criar_cargo': {
      const ct = db.criaCargoTime(ws.id, {
        nome: item.dados.nome,
        cor: item.dados.cor ?? 'bleu',
        descricao: item.dados.descricao ?? '',
        permissoes: item.dados.permissoes ?? [],
      })
      avisa({ tipo: 'cargoTime', cargo: ct })
      return registra('cargo', ct.id, ct.nome, 'criar', null, { ...item.dados })
    }
    case 'alterar_cargo': {
      const ct = db.cargoTime(item.cargoId) as CargoTime
      const antes = so(ct, Object.keys(item.dados))
      const novo = db.atualizaCargoTime(ct.id, item.dados) as CargoTime
      avisa({ tipo: 'cargoTime', cargo: novo })
      avisa({ tipo: 'membros' })
      return registra('cargo', ct.id, ct.nome, 'alterar', antes, { ...item.dados })
    }
    case 'apagar_cargo': {
      const ct = db.cargoTime(item.cargoId) as CargoTime
      const membros = db
        .membros(ws.id)
        .filter((x) => x.cargos.includes(ct.id))
        .map((x) => x.id)
      db.apagaCargoTime(ws.id, ct.id)
      avisa({ tipo: 'cargoTime', cargo: ct, removido: true })
      avisa({ tipo: 'membros' })
      return registra('cargo', ct.id, ct.nome, 'apagar', { cargo: ct, membros }, { apagado: true })
    }
    case 'criar_setor': {
      const d = item.dados
      let st = db.criaSetor(ws.id, {
        nome: d.nome,
        cor: d.cor ?? 'ouro',
        responsavelId: d.responsavelId === undefined ? autor.emNomeDe : d.responsavelId,
      })
      if (d.substitutoId !== undefined || d.autonomia)
        st = db.atualizaSetor(st.id, {
          ...(d.substitutoId !== undefined ? { substitutoId: d.substitutoId } : {}),
          ...(d.autonomia ? { autonomia: { ...st.autonomia, ...d.autonomia } } : {}),
        }) as Setor
      avisa({ tipo: 'setor', setor: st })
      return registra('setor', st.id, st.nome, 'criar', null, { ...d })
    }
    case 'alterar_setor': {
      const st = db.setor(item.setorId) as Setor
      const d = { ...item.dados } as Record<string, unknown>
      if (item.dados.autonomia) d.autonomia = { ...st.autonomia, ...item.dados.autonomia }
      const antes = so(st, Object.keys(d))
      const novo = db.atualizaSetor(st.id, d as Partial<Setor>) as Setor
      avisa({ tipo: 'setor', setor: novo })
      return registra('setor', st.id, st.nome, 'alterar', antes, d)
    }
    case 'apagar_setor': {
      const st = db.setor(item.setorId) as Setor
      const agentes = db.agentes(ws.id, true).filter((a) => a.setorId === st.id)
      const membros = db
        .membros(ws.id)
        .filter((x) => x.setores.includes(st.id))
        .map((x) => x.id)
      db.apagaSetor(st.id)
      for (const a of agentes) {
        const x = db.agente(a.id)
        if (x) avisa({ tipo: 'agente', agente: x })
      }
      avisa({ tipo: 'setor', setor: st, removido: true })
      const antes = { setor: st, agentes: agentes.map((a) => a.id), membros }
      return registra('setor', st.id, st.nome, 'apagar', antes, { apagado: true })
    }
    case 'criar_canal': {
      const d = item.dados
      const pessoas = d.entram?.some((p) => p.tipo === 'pessoa')
        ? []
        : db.membros(ws.id).map((x) => ({ tipo: 'pessoa' as const, id: x.id }))
      const entram = [...pessoas, ...(d.entram ?? [])]
      const conv = db.criaConversa(ws.id, 'canal', d.nome, entram, { descricao: d.descricao ?? '' })
      avisa({ tipo: 'conversa', conversa: conv })
      return registra('canal', conv.id, conv.nome, 'criar', null, {
        nome: conv.nome,
        ...(conv.descricao ? { descricao: conv.descricao } : {}),
        entram: entram.map((p) => quemEntra(db, p)),
      })
    }
    case 'alterar_canal': {
      const conv = canalDoWs(db, ws, item.conversaId)
      const d = item.dados
      const jaEsta = (p: Participante) =>
        db.participantes(conv.id).some((x) => x.tipo === p.tipo && x.id === p.id)
      const entram = (d.entram ?? []).filter((p) => !jaEsta(p))
      const saem = (d.saem ?? []).filter(jaEsta)
      const antes: Record<string, unknown> = {}
      const depois: Record<string, unknown> = {}
      if (d.nome !== undefined && d.nome !== conv.nome) [antes.nome, depois.nome] = [conv.nome, d.nome]
      if (d.descricao !== undefined && d.descricao !== conv.descricao)
        [antes.descricao, depois.descricao] = [conv.descricao, d.descricao]
      if (entram.length) {
        depois.entram = entram.map((p) => quemEntra(db, p))
        antes.saem = depois.entram
      }
      if (saem.length) {
        depois.saem = saem.map((p) => quemEntra(db, p))
        antes.entram = depois.saem
      }
      if (!Object.keys(depois).length) throw new Error('nada muda: o canal já está assim')
      db.atualizaConversa(conv.id, {
        ...(depois.nome ? { nome: String(depois.nome) } : {}),
        ...(depois.descricao !== undefined ? { descricao: String(depois.descricao) } : {}),
      })
      for (const p of entram) db.adicionaParticipante(conv.id, p)
      for (const p of saem) db.removeParticipante(conv.id, p)
      avisa({ tipo: 'conversa', conversa: db.conversa(conv.id) as Conversa })
      return registra('canal', conv.id, conv.nome, 'alterar', antes, depois)
    }
    case 'apagar_canal': {
      const conv = canalDoWs(db, ws, item.conversaId)
      const antes = {
        nome: conv.nome,
        descricao: conv.descricao,
        membros: db.participantes(conv.id).map((p) => quemEntra(db, p)),
      }
      db.apagaConversa(conv.id)
      avisa({ tipo: 'conversa', conversa: conv, removida: true })
      return registra('canal', conv.id, conv.nome, 'apagar', antes, { apagado: true })
    }
    case 'alterar_cofre': {
      const it = db.itemCofre(item.itemId)
      if (!it) throw new Error('item do cofre não encontrado')
      const antes = so(it, Object.keys(item.dados))
      const novo = db.atualizaItemCofre(it.id, item.dados)
      if (novo) avisa({ tipo: 'cofre', item: novo })
      return registra('cofre', it.id, it.nome, 'alterar', antes, { ...item.dados })
    }
    case 'apagar_cofre': {
      const it = db.itemCofre(item.itemId)
      if (!it) throw new Error('item do cofre não encontrado')
      db.apagaItemCofre(it.id)
      avisa({ tipo: 'cofre', item: it, removido: true })
      const antes = so(it, ['tipo', 'nome', 'site', 'usuario', 'descricao', 'agentes'])
      return registra('cofre', it.id, it.nome, 'apagar', antes, { apagado: true })
    }
    case 'alterar_conexao': {
      const c = db.conexao(item.conexaoId) as Conexao
      const antes = {
        ...('nome' in item.dados ? { nome: c.nome } : {}),
        ...('ligada' in item.dados ? { ligada: c.estado !== 'desligada' } : {}),
      }
      const novo = mudaConexao(db, c, item.dados, ganchos)
      avisa({ tipo: 'conexao', conexao: novo })
      return registra('conexao', c.id, c.nome, 'alterar', antes, { ...item.dados })
    }
    case 'apagar_conexao': {
      const c = db.conexao(item.conexaoId) as Conexao
      db.apagaConexao(c.id)
      for (const a of db.agentes(ws.id, true)) {
        if (!(chaveApp(c.id) in a.acessos)) continue
        const { [chaveApp(c.id)]: _, ...resto } = a.acessos
        const novo = db.atualizaAgente(a.id, { acessos: resto })
        if (novo) avisa({ tipo: 'agente', agente: novo })
      }
      ganchos.conexaoApagada?.(c)
      avisa({ tipo: 'conexao', conexao: c, removida: true })
      return registra('conexao', c.id, c.nome, 'apagar', { nome: c.nome, app: c.app }, { apagada: true })
    }
    case 'alterar_maquina': {
      const mq = db.maquina(item.maquinaId) as Maquina
      const novo = db.atualizaMaquina(mq.id, { nome: item.dados.nome }) as Maquina
      avisa({ tipo: 'maquina', maquina: novo })
      return registra('maquina', mq.id, mq.nome, 'alterar', { nome: mq.nome }, { nome: item.dados.nome })
    }
    case 'apagar_maquina': {
      const mq = db.maquina(item.maquinaId) as Maquina
      const usam = db.agentes(ws.id, true).filter((a) => a.maquinaId === mq.id)
      db.apagaMaquina(mq.id)
      db.apagaSegredo(ws.id, `maquina:${mq.id}`)
      ganchos.maquinaApagada?.(mq)
      for (const a of usam) {
        const x = db.agente(a.id)
        if (x) avisa({ tipo: 'agente', agente: x })
      }
      avisa({ tipo: 'maquina', maquina: mq, removida: true })
      const antes = { nome: mq.nome, tipo: mq.tipo, agentes: usam.map((a) => a.id) }
      return registra('maquina', mq.id, mq.nome, 'apagar', antes, { apagada: true })
    }
  }
}

function mudaPessoa(db: Banco, wsId: Id, pessoaId: Id, d: Record<string, unknown>) {
  if (typeof d.cargo === 'string') db.mudaCargo(wsId, pessoaId, d.cargo as MembroEquipe['cargo'])
  if (Array.isArray(d.cargos)) db.mudaCargosDoMembro(wsId, pessoaId, d.cargos as Id[])
  if ('setores' in d || 'escopo' in d)
    db.mudaVisaoDoMembro(wsId, pessoaId, {
      ...(Array.isArray(d.setores) ? { setores: d.setores as Id[] } : {}),
      ...('escopo' in d ? { escopo: (d.escopo as MembroEquipe['escopo']) ?? null } : {}),
    })
}

function mudaConexao(
  db: Banco,
  c: Conexao,
  d: { nome?: string | undefined; ligada?: boolean | undefined },
  ganchos: GanchosGestao,
): Conexao {
  const novo = db.atualizaConexao(c.id, {
    ...(d.nome ? { nome: d.nome } : {}),
    ...(d.ligada === false ? { estado: 'desligada' as const } : {}),
    ...(d.ligada === true && c.estado === 'desligada' ? { estado: 'nova' as const } : {}),
  }) as Conexao
  // fechar e testar de novo é com o servidor (fala com o app de verdade)
  if (d.ligada !== undefined) ganchos.conexaoMudou?.(novo, d.ligada)
  return novo
}

/** A permissão que desfazer pede: a mesma de fazer. */
export function permissaoParaDesfazer(m: Mudanca): Permissao {
  const por: Record<AlvoMudanca, Permissao> = {
    workspace: 'workspace.ajustes',
    rotina: 'rotinas.criar',
    agente: m.acao === 'criar' ? 'agentes.criar' : 'agentes.editar',
    pessoa: 'pessoas.gerenciar',
    convite: 'pessoas.convidar',
    cargo: 'cargos.gerenciar',
    setor: 'equipe.organizar',
    cofre: 'cofre.gerenciar',
    conexao: 'apps.conectar',
    maquina: 'maquinas.gerenciar',
    canal: m.acao === 'criar' ? 'canais.criar' : 'canais.gerenciar',
  }
  return por[m.alvoTipo]
}

/**
 * Desfazer também não dá o que quem desfaz não tem: voltar um cargo com mais permissões, ou
 * devolver a uma pessoa cargos que dão mais do que quem clica pode, pede essas permissões.
 */
export function confereDesfazer(db: Banco, ws: Workspace, m: Mudanca, pessoaId: Id) {
  const perms = permissoesDaPessoa(db, ws, pessoaId)
  const darSo = (novas: Permissao[]) => {
    const falta = novas.filter((p) => !perms.has(p))
    if (falta.length) throw new Error(`você não pode dar o que não tem (${falta.join(', ')})`)
  }
  const antes = (m.antes ?? {}) as Record<string, unknown>
  if (m.alvoTipo === 'cargo') {
    const p = (antes.permissoes ?? (antes.cargo as CargoTime | undefined)?.permissoes) as
      | Permissao[]
      | undefined
    if (p) darSo(p)
  }
  if (m.alvoTipo === 'pessoa') {
    if (typeof antes.cargo === 'string' && db.cargo(ws.id, pessoaId) !== 'dono')
      throw new Error('só quem é dono muda o papel das pessoas')
    for (const id of (antes.cargos as Id[] | undefined) ?? []) darSo(db.cargoTime(id)?.permissoes ?? [])
  }
}

/**
 * Desfaz uma mudança: alterações voltam ao valor de antes; um agente criado vai para o arquivo
 * (as conversas dele ficam); uma rotina, um cargo ou um setor criados são apagados; um convite
 * ainda não aceito é cancelado; quem saiu do time volta com os mesmos cargos e setores; um cargo
 * ou setor apagado volta (com outro id) e de volta para quem tinha. Cofre, app e máquina
 * apagados não voltam: o segredo e a ligação se foram com eles. Se o mesmo campo mudou de novo
 * depois, pede para desfazer a mais nova primeiro.
 */
export function desfaz(
  db: Banco,
  mudancaId: Id,
  pessoaId: Id,
  avisa: (a: Aviso) => void,
  ganchos: GanchosGestao = {},
): Mudanca {
  const m = db.mudanca(mudancaId)
  if (!m) throw new Error('mudança não encontrada')
  if (m.desfeitaEm) throw new Error('esta mudança já foi desfeita')
  if (m.acao === 'desfazer') throw new Error('para voltar, desfaça a mudança original de novo pela tela')
  const ws = db.workspace(m.workspaceId) as Workspace
  const depois = db
    .mudancas(ws.id, { alvoId: m.alvoId, limite: 200 })
    .filter((x) => x.criadoEm > m.criadoEm && !x.desfeitaEm && x.acao !== 'desfazer')
  const mexeu = depois.find((x) => x.acao === 'apagar' || Object.keys(x.depois).some((k) => k in m.depois))
  if (mexeu) throw new Error('isto mudou de novo depois; desfaça a mudança mais nova primeiro')
  const registra = (antes: Record<string, unknown> | null, dep: Record<string, unknown>, alvoId = m.alvoId) =>
    db.registraMudanca({
      workspaceId: ws.id,
      alvoTipo: m.alvoTipo,
      alvoId,
      alvoNome: m.alvoNome,
      acao: 'desfazer',
      autorTipo: 'pessoa',
      autorId: pessoaId,
      emNomeDe: pessoaId,
      execucaoId: null,
      propostaId: null,
      motivo: `desfez a mudança de ${new Date(m.criadoEm).toLocaleString('pt-BR')}`,
      antes,
      depois: dep,
    })
  const antes = (m.antes ?? {}) as Record<string, unknown>
  const atualDe = (o: object | null) => so(o ?? {}, Object.keys(antes))
  let volta: Mudanca
  switch (m.alvoTipo) {
    case 'agente': {
      const a = db.agente(m.alvoId)
      if (!a) throw new Error('o agente não existe mais')
      if (m.acao === 'criar') {
        const x = db.atualizaAgente(a.id, { arquivado: true, estado: 'dormindo' }) as Agente
        volta = registra({ arquivado: false }, { arquivado: true })
        avisa({ tipo: 'agente', agente: x })
      } else {
        const atual = atualDe(a)
        const x = db.atualizaAgente(a.id, antes as Partial<Agente>) as Agente
        volta = registra(atual, antes)
        avisa({ tipo: 'agente', agente: x })
      }
      break
    }
    case 'workspace': {
      const atual = atualDe(ws.ajustes)
      db.atualizaWorkspace(ws.id, { ajustes: antes })
      avisa({ tipo: 'workspace' })
      volta = registra(atual, antes)
      break
    }
    case 'rotina':
      if (db.rotina(m.alvoId)) db.apagaRotina(m.alvoId)
      volta = registra(m.depois, { apagada: true })
      break
    case 'convite': {
      if (!db.convites(ws.id).some((c) => c.id === m.alvoId))
        throw new Error('o convite já foi aceito ou cancelado; se for o caso, tire a pessoa do time')
      db.apagaConvite(ws.id, m.alvoId)
      avisa({ tipo: 'membros' })
      volta = registra(m.depois, { cancelado: true })
      break
    }
    case 'pessoa': {
      if (m.acao === 'apagar') {
        if (!db.pessoa(m.alvoId)) throw new Error('essa pessoa não existe mais')
        if (db.membro(ws.id, m.alvoId)) throw new Error('essa pessoa já voltou para o time')
        db.adicionaMembro(ws.id, m.alvoId, (antes.cargo as MembroEquipe['cargo']) ?? 'membro')
        const cargos = new Set(db.cargosTime(ws.id).map((c) => c.id))
        const setores = new Set(db.setores(ws.id).map((s) => s.id))
        mudaPessoa(db, ws.id, m.alvoId, {
          cargos: ((antes.cargos as Id[]) ?? []).filter((id) => cargos.has(id)),
          setores: ((antes.setores as Id[]) ?? []).filter((id) => setores.has(id)),
          escopo: antes.escopo ?? null,
        })
        volta = registra({ removida: true }, { voltou: true })
      } else {
        const alvo = db.membro(ws.id, m.alvoId)
        if (!alvo) throw new Error('essa pessoa não está mais no time')
        const atual = atualDe(alvo)
        mudaPessoa(db, ws.id, alvo.id, antes)
        volta = registra(atual, antes)
      }
      avisa({ tipo: 'membros' })
      break
    }
    case 'cargo': {
      if (m.acao === 'criar') {
        const ct = db.cargoTime(m.alvoId)
        if (ct) db.apagaCargoTime(ws.id, ct.id)
        if (ct) avisa({ tipo: 'cargoTime', cargo: ct, removido: true })
        volta = registra(m.depois, { apagado: true })
      } else if (m.acao === 'apagar') {
        const velho = antes.cargo as CargoTime
        if (db.cargosTime(ws.id).some((c) => c.nome.toLowerCase() === velho.nome.toLowerCase()))
          throw new Error(`já existe outro cargo ${velho.nome}`)
        const ct = db.criaCargoTime(ws.id, velho)
        for (const id of (antes.membros as Id[]) ?? []) {
          const x = db.membro(ws.id, id)
          if (x) db.mudaCargosDoMembro(ws.id, id, [...x.cargos, ct.id])
        }
        avisa({ tipo: 'cargoTime', cargo: ct })
        volta = registra({ apagado: true }, { voltou: true, novoId: ct.id }, ct.id)
      } else {
        const ct = db.cargoTime(m.alvoId)
        if (!ct) throw new Error('o cargo não existe mais')
        const atual = atualDe(ct)
        const x = db.atualizaCargoTime(ct.id, antes) as CargoTime
        avisa({ tipo: 'cargoTime', cargo: x })
        volta = registra(atual, antes)
      }
      avisa({ tipo: 'membros' })
      break
    }
    case 'setor': {
      if (m.acao === 'criar') {
        const st = db.setor(m.alvoId)
        if (st) {
          for (const a of db.agentes(ws.id, true).filter((x) => x.setorId === st.id)) {
            db.atualizaAgente(a.id, { setorId: null })
          }
          db.apagaSetor(st.id)
          avisa({ tipo: 'setor', setor: st, removido: true })
        }
        volta = registra(m.depois, { apagado: true })
      } else if (m.acao === 'apagar') {
        const velho = antes.setor as Setor
        if (db.setores(ws.id).some((s) => s.nome.toLowerCase() === velho.nome.toLowerCase()))
          throw new Error(`já existe outro setor ${velho.nome}`)
        const novo = db.criaSetor(ws.id, {
          nome: velho.nome,
          cor: velho.cor,
          responsavelId: velho.responsavelId,
        })
        const st = db.atualizaSetor(novo.id, {
          substitutoId: velho.substitutoId,
          supervisorId: velho.supervisorId,
          autonomia: velho.autonomia,
        }) as Setor
        for (const id of (antes.agentes as Id[]) ?? []) {
          const a = db.agente(id)
          if (a && !a.setorId) {
            const x = db.atualizaAgente(id, { setorId: st.id })
            if (x) avisa({ tipo: 'agente', agente: x })
          }
        }
        for (const id of (antes.membros as Id[]) ?? []) {
          const x = db.membro(ws.id, id)
          if (x) db.mudaVisaoDoMembro(ws.id, id, { setores: [...x.setores, st.id] })
        }
        avisa({ tipo: 'setor', setor: st })
        avisa({ tipo: 'membros' })
        volta = registra({ apagado: true }, { voltou: true, novoId: st.id }, st.id)
      } else {
        const st = db.setor(m.alvoId)
        if (!st) throw new Error('o setor não existe mais')
        const atual = atualDe(st)
        const x = db.atualizaSetor(st.id, antes as Partial<Setor>) as Setor
        avisa({ tipo: 'setor', setor: x })
        volta = registra(atual, antes)
      }
      break
    }
    case 'canal': {
      if (m.acao === 'apagar') throw new Error('um canal apagado não volta, nem as mensagens dele')
      const conv = db.conversa(m.alvoId)
      if (!conv) throw new Error('o canal não existe mais')
      if (m.acao === 'criar') {
        if (db.mensagens(conv.id).length)
          throw new Error('o canal já tem mensagens; apagar é com uma pessoa, pela tela')
        db.apagaConversa(conv.id)
        avisa({ tipo: 'conversa', conversa: conv, removida: true })
        volta = registra(m.depois, { apagado: true })
        break
      }
      const atual = so(
        conv,
        Object.keys(antes).filter((k) => k === 'nome' || k === 'descricao'),
      )
      const quem = (nomes: unknown): Participante[] =>
        ((nomes as string[]) ?? []).flatMap<Participante>((n) => {
          const ag = n.startsWith('@') ? db.agentePorNome(ws.id, n.slice(1)) : null
          const pe = n.startsWith('@') ? null : db.membros(ws.id).find((x) => x.nome === n)
          return ag
            ? [{ tipo: 'agente' as const, id: ag.id }]
            : pe
              ? [{ tipo: 'pessoa' as const, id: pe.id }]
              : []
        })
      db.atualizaConversa(conv.id, {
        ...(typeof antes.nome === 'string' ? { nome: antes.nome } : {}),
        ...(typeof antes.descricao === 'string' ? { descricao: antes.descricao } : {}),
      })
      for (const p of quem(antes.entram)) db.adicionaParticipante(conv.id, p)
      for (const p of quem(antes.saem)) db.removeParticipante(conv.id, p)
      avisa({ tipo: 'conversa', conversa: db.conversa(conv.id) as Conversa })
      volta = registra(
        {
          ...atual,
          ...(m.depois.entram ? { saem: m.depois.entram } : {}),
          ...(m.depois.saem ? { entram: m.depois.saem } : {}),
        },
        antes,
      )
      break
    }
    case 'cofre':
    case 'conexao':
    case 'maquina': {
      if (m.acao === 'apagar')
        throw new Error(
          'o que foi apagado do cofre, dos apps ou das máquinas não volta; cadastre de novo pela tela',
        )
      if (m.alvoTipo === 'cofre') {
        const it = db.itemCofre(m.alvoId)
        if (!it) throw new Error('o item do cofre não existe mais')
        const atual = atualDe(it)
        const x = db.atualizaItemCofre(it.id, antes)
        if (x) avisa({ tipo: 'cofre', item: x })
        volta = registra(atual, antes)
      } else if (m.alvoTipo === 'conexao') {
        const c = db.conexao(m.alvoId)
        if (!c) throw new Error('o app não existe mais')
        const atual = {
          ...('nome' in antes ? { nome: c.nome } : {}),
          ...('ligada' in antes ? { ligada: c.estado !== 'desligada' } : {}),
        }
        const x = mudaConexao(db, c, antes as { nome?: string; ligada?: boolean }, ganchos)
        avisa({ tipo: 'conexao', conexao: x })
        volta = registra(atual, antes)
      } else {
        const mq = db.maquina(m.alvoId)
        if (!mq) throw new Error('a máquina não existe mais')
        const x = db.atualizaMaquina(mq.id, { nome: String(antes.nome ?? mq.nome) }) as Maquina
        avisa({ tipo: 'maquina', maquina: x })
        volta = registra({ nome: mq.nome }, antes)
      }
      break
    }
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

export const resumoMudanca = resumoDaMudanca

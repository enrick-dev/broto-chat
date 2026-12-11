/**
 * As ferramentas do braço direito: ver o time, criar e mudar agentes, ajustes e rotinas, propor
 * mudanças e mandar trabalho. Ficam no grupo "gestao" (do agente principal por padrão) e na
 * categoria de autonomia "gestão do time", que pede ok no padrão do workspace.
 *
 * O agente age em nome de quem pediu (numa rotina, de quem cuida dele) e nunca passa do que essa
 * pessoa poderia fazer na tela. Tudo vira histórico de mudanças, com antes, depois e desfazer.
 */
import {
  type Agente,
  type CargoBase,
  type DadosCanal,
  descreveItem,
  type Id,
  ITENS_SEM_VOLTA,
  type ItemGestao,
  limpaAjustes,
  limpaDadosAgente,
  limpaDadosCargo,
  limpaDadosCofre,
  limpaDadosPessoa,
  limpaDadosSetor,
  NOME_ALVO,
  NOME_CAMPO,
  nomeModo,
  type Parte,
  type Participante,
  PERMISSOES,
  resumoPolitica,
  valorLegivel,
  type Workspace,
} from '@broto/tipos'
import type { Contexto, Ferramenta } from './ferramentas'
import { aplicaItem, confereDados, confereItem, resumoMudanca } from './gestao'
import { itensDoModelo, MODELOS_TIME } from './modelosTime'

const obj = (props: Record<string, unknown>, obrigatorios: string[] = []) => ({
  type: 'object',
  properties: props,
  required: obrigatorios,
})
const str = (description: string) => ({ type: 'string', description })
const txt = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v))

const wsDe = (ctx: Contexto) => ctx.db.workspace(ctx.agente.workspaceId) as Workspace
/** Em nome de quem o agente age: quem pediu, ou quem cuida dele (rotinas, webhooks). */
const emNomeDe = (ctx: Contexto) => ctx.execucao.pessoaId ?? ctx.agente.responsavelId

function achaAgente(ctx: Contexto, nome: string): Agente {
  const a = ctx.db.agentePorNome(ctx.agente.workspaceId, nome.replace(/^@/, '').trim())
  if (!a || a.arquivado) {
    const nomes = ctx.db
      .agentes(ctx.agente.workspaceId)
      .map((x) => x.nome)
      .join(', ')
    throw new Error(`não há agente "${nome}". Agentes: ${nomes}`)
  }
  return a
}

/** Nome do setor → id (a gestão fala em nomes; o banco guarda ids). */
function resolveSetor(ctx: Contexto, d: Record<string, unknown>) {
  if (!('setor' in d)) return d
  const { setor, ...resto } = d
  if (setor === null || setor === '') return { ...resto, setorId: null }
  const s = ctx.db
    .setores(ctx.agente.workspaceId)
    .find((x) => x.nome.toLowerCase() === txt(setor).toLowerCase())
  if (!s) throw new Error(`não há setor "${txt(setor)}"`)
  return { ...resto, setorId: s.id }
}

const igual = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** Uma pessoa do time pelo nome ou e-mail. */
function achaPessoa(ctx: Contexto, ref: string) {
  const todas = ctx.db.membros(ctx.agente.workspaceId)
  const p = todas.find((x) => igual(x.email, ref) || igual(x.nome, ref.replace(/^@/, '')))
  if (!p) throw new Error(`não há "${ref}" no time. Pessoas: ${todas.map((x) => x.nome).join(', ')}`)
  return p
}

function acha<T extends { nome: string }>(lista: T[], ref: string, o: string): T {
  const x = lista.find((i) => igual(i.nome, ref))
  if (!x) throw new Error(`não há ${o} "${ref}". Existem: ${lista.map((i) => i.nome).join(', ') || 'nenhum'}`)
  return x
}

const achaCargo = (ctx: Contexto, ref: string) =>
  acha(ctx.db.cargosTime(ctx.agente.workspaceId), ref, 'cargo')
const achaSetorPorNome = (ctx: Contexto, ref: string) =>
  acha(ctx.db.setores(ctx.agente.workspaceId), ref, 'setor')
const achaCofre = (ctx: Contexto, ref: string) =>
  acha(ctx.db.cofre(ctx.agente.workspaceId), ref, 'item no cofre')
const achaApp = (ctx: Contexto, ref: string) => {
  const lista = ctx.db.conexoes(ctx.agente.workspaceId)
  return lista.find((c) => igual(c.slug, ref)) ?? acha(lista, ref, 'app')
}
/** Nome de canal como a tela grava: sem #, minúsculo, hífen no lugar de espaço. */
const nomeCanal = (v: unknown) =>
  txt(v).trim().replace(/^#/, '').toLowerCase().replace(/\s+/g, '-').slice(0, 60)

function achaCanal(ctx: Contexto, ref: string) {
  const nome = nomeCanal(ref)
  const todos = ctx.db.canais(ctx.agente.workspaceId)
  const c = todos.find((x) => x.nome.toLowerCase() === nome)
  if (!c)
    throw new Error(`não há canal "${ref}". Canais: ${todos.map((x) => `#${x.nome}`).join(', ') || 'nenhum'}`)
  return c
}

/** "@Lia" é agente; um nome ou e-mail é pessoa (e, sem @, cai para agente se não achar a pessoa). */
function achaMembro(ctx: Contexto, ref: string): Participante {
  const r = ref.trim()
  if (r.startsWith('@')) return { tipo: 'agente', id: achaAgente(ctx, r).id }
  const pessoa = ctx.db.membros(ctx.agente.workspaceId).find((x) => igual(x.email, r) || igual(x.nome, r))
  if (pessoa) return { tipo: 'pessoa', id: pessoa.id }
  return { tipo: 'agente', id: achaAgente(ctx, r).id }
}

const achaMaquina = (ctx: Contexto, ref: string) =>
  acha(ctx.db.maquinas(ctx.agente.workspaceId), ref, 'máquina')

/** Uma lista de nomes (texto separado por vírgula ou lista) em ids, pelo resolvedor. */
const lista = (v: unknown): string[] =>
  (Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : [])
    .map(txt)
    .map((x) => x.trim())
    .filter(Boolean)

/** Pessoas por nome ou e-mail (líder, substituto) viram ids; o resto passa igual. */
function resolvePessoas(ctx: Contexto, d: Record<string, unknown>, mapa: Record<string, string>) {
  const r = { ...d }
  for (const [de, para] of Object.entries(mapa)) {
    if (!(de in r)) continue
    const v = r[de]
    delete r[de]
    r[para] = v === null || v === '' ? null : achaPessoa(ctx, txt(v)).id
  }
  return r
}

/** O modo de autonomia vem como texto simples ("automatico"); vira a política parcial. */
function resolveModo(d: Record<string, unknown>) {
  if (!('modo_autonomia' in d)) return d
  const { modo_autonomia, ...resto } = d
  return { ...resto, autonomia: { ...((resto.autonomia as object) ?? {}), modo: modo_autonomia || null } }
}

function aplica(ctx: Contexto, item: ItemGestao, motivo: string): string {
  if (ITENS_SEM_VOLTA.includes(item.tipo))
    throw new Error(
      'isto apaga algo sem volta; não faço direto. Use propor_mudancas para uma pessoa aplicar pelo botão',
    )
  const ws = wsDe(ctx)
  const pessoa = emNomeDe(ctx)
  confereItem(ctx.db, ws, item, pessoa)
  const m = aplicaItem(
    ctx.db,
    ws,
    item,
    { tipo: 'agente', id: ctx.agente.id, emNomeDe: pessoa, execucaoId: ctx.execucao.id, motivo },
    ctx.avisa,
    ctx.ganchos ?? {},
  )
  const chaves = Object.keys(m.depois)
  const linha = (o: Record<string, unknown> | null) =>
    !o
      ? '—'
      : chaves.length === 1
        ? valorLegivel(o[chaves[0] as string])
        : chaves.map((k) => `${NOME_CAMPO[k] ?? k}: ${valorLegivel(o[k])}`).join('\n')
  const alvo = `${NOME_ALVO[m.alvoTipo].replace(/^(o|a) /, '').replace(/ para$/, '')} ${m.alvoNome}`.trim()
  const parte: Parte = {
    tipo: 'mudanca',
    // o cartão já diz "Mudou:"; aqui só o quê
    titulo:
      m.acao === 'criar'
        ? alvo
        : m.acao === 'apagar'
          ? alvo
          : `${chaves.map((k) => NOME_CAMPO[k] ?? k).join(', ')} ${m.alvoTipo === 'workspace' ? 'do workspace' : `de ${m.alvoNome}`}`,
    antes: m.acao === 'criar' ? '—' : m.acao === 'apagar' ? m.alvoNome : linha(m.antes),
    depois: m.acao === 'criar' ? alvo : m.acao === 'apagar' ? '—' : linha(m.depois),
    motivo,
    mudancaId: m.id,
    acao: m.acao === 'desfazer' ? 'alterar' : m.acao,
  }
  ctx.partes.push(parte)
  return `Mudança aplicada: ${descreveItem(item, (id) => ctx.db.agente(id)?.nome ?? '?')}. Fica no histórico de mudanças e dá para desfazer.`
}

/** Monta e limpa um item a partir do que o modelo mandou (nomes no lugar de ids). */
function itemDe(ctx: Contexto, bruto: Record<string, unknown>): ItemGestao {
  const tipo = txt(bruto.tipo)
  const cru = (bruto.dados ?? bruto.mudancas ?? {}) as Record<string, unknown>
  const outro = itemNovo(ctx, tipo, bruto, cru)
  if (outro) return outro
  const dados = resolveMaquina(ctx, resolveModo(resolveSetor(ctx, cru)))
  if (tipo === 'criar_agente') {
    const d = limpaDadosAgente(dados)
    if (!d.nome) throw new Error('criar_agente: diga o nome')
    return { tipo, dados: { ...d, nome: d.nome } }
  }
  if (tipo === 'alterar_agente') {
    const a = achaAgente(ctx, txt(bruto.agente))
    const d = limpaDadosAgente(dados)
    if (!Object.keys(d).length) throw new Error('alterar_agente: diga o que mudar')
    return { tipo, agenteId: a.id, dados: d }
  }
  if (tipo === 'alterar_ajustes') {
    const d = limpaAjustes(dados)
    if (!Object.keys(d).length) throw new Error('alterar_ajustes: diga o que mudar')
    return { tipo, dados: d }
  }
  if (tipo === 'criar_rotina') {
    const a = achaAgente(ctx, txt(bruto.agente))
    const nome = txt(dados.nome).trim()
    const quando = txt(dados.quando).trim()
    const instrucao = txt(dados.instrucao).trim()
    if (!nome || !quando || !instrucao) throw new Error('criar_rotina: nome, quando (cron) e instrucao')
    return { tipo, agenteId: a.id, dados: { nome, quando, instrucao } }
  }
  throw new Error(`tipo: um de ${TIPOS.join(', ')}`)
}

const TIPOS: ItemGestao['tipo'][] = [
  'criar_agente',
  'alterar_agente',
  'alterar_ajustes',
  'criar_rotina',
  'convidar_pessoa',
  'alterar_pessoa',
  'remover_pessoa',
  'criar_cargo',
  'alterar_cargo',
  'apagar_cargo',
  'criar_setor',
  'alterar_setor',
  'apagar_setor',
  'alterar_cofre',
  'apagar_cofre',
  'alterar_conexao',
  'apagar_conexao',
  'alterar_maquina',
  'apagar_maquina',
  'criar_canal',
  'alterar_canal',
  'apagar_canal',
]

/** "maquina": nome vira maquinaId (null tira a máquina). */
function resolveMaquina(ctx: Contexto, d: Record<string, unknown>) {
  if (!('maquina' in d)) return d
  const { maquina, ...resto } = d
  return {
    ...resto,
    maquinaId: maquina === null || maquina === '' ? null : achaMaquina(ctx, txt(maquina)).id,
  }
}

/** Os itens de pessoas, cargos, setores, cofre, apps e máquinas; null para os de agente. */
function itemNovo(
  ctx: Contexto,
  tipo: string,
  bruto: Record<string, unknown>,
  d: Record<string, unknown>,
): ItemGestao | null {
  const ref = (campo: string) => {
    const v = txt(bruto[campo] ?? d[campo]).trim()
    if (!v) throw new Error(`${tipo}: diga ${campo}`)
    return v
  }
  const semVazio = <T extends object>(x: T, o: string): T => {
    if (!Object.keys(x).length) throw new Error(`${o}: diga o que mudar`)
    return x
  }
  const nomesCargos = (v: unknown) => lista(v).map((n) => achaCargo(ctx, n).id)
  const nomesSetores = (v: unknown) => lista(v).map((n) => achaSetorPorNome(ctx, n).id)
  switch (tipo) {
    case 'convidar_pessoa': {
      const email = ref('email').toLowerCase()
      const cargo = (txt(d.cargo ?? bruto.cargo) || 'membro') as CargoBase
      if (cargo !== 'admin' && cargo !== 'membro') throw new Error('papel do convite: admin ou membro')
      return { tipo, dados: { email, cargo } }
    }
    case 'alterar_pessoa': {
      const p = achaPessoa(ctx, ref('pessoa'))
      const { pessoa: _, papel, ...resto } = d
      const dados = limpaDadosPessoa({
        ...resto,
        ...(papel !== undefined ? { cargo: papel } : {}),
        ...('cargos' in resto ? { cargos: nomesCargos(resto.cargos) } : {}),
        ...('setores' in resto ? { setores: nomesSetores(resto.setores) } : {}),
      })
      return { tipo, pessoaId: p.id, alvo: p.nome, dados: semVazio(dados, tipo) }
    }
    case 'remover_pessoa': {
      const p = achaPessoa(ctx, ref('pessoa'))
      return { tipo, pessoaId: p.id, alvo: p.nome }
    }
    case 'criar_cargo': {
      const dados = limpaDadosCargo(d)
      if (!dados.nome) throw new Error('criar_cargo: diga o nome')
      return { tipo, dados: { ...dados, nome: dados.nome } }
    }
    case 'alterar_cargo':
    case 'apagar_cargo': {
      const c = achaCargo(ctx, ref('cargo'))
      if (tipo === 'apagar_cargo') return { tipo, cargoId: c.id, alvo: c.nome }
      const { cargo: _, ...resto } = d
      return { tipo, cargoId: c.id, alvo: c.nome, dados: semVazio(limpaDadosCargo(resto), tipo) }
    }
    case 'criar_setor':
    case 'alterar_setor':
    case 'apagar_setor': {
      const st = tipo === 'criar_setor' ? null : achaSetorPorNome(ctx, ref('setor'))
      if (tipo === 'apagar_setor' && st) return { tipo, setorId: st.id, alvo: st.nome }
      const { setor: _, ...resto } = d
      const dados = limpaDadosSetor(
        resolveModo(resolvePessoas(ctx, resto, { lider: 'responsavelId', substituto: 'substitutoId' })),
      )
      if (tipo === 'criar_setor') {
        if (!dados.nome) throw new Error('criar_setor: diga o nome')
        return { tipo, dados: { ...dados, nome: dados.nome } }
      }
      const s = st as NonNullable<typeof st>
      return { tipo: 'alterar_setor', setorId: s.id, alvo: s.nome, dados: semVazio(dados, tipo) }
    }
    case 'alterar_cofre':
    case 'apagar_cofre': {
      const it = achaCofre(ctx, ref('item'))
      if (tipo === 'apagar_cofre') return { tipo, itemId: it.id, alvo: it.nome }
      const { item: _, agentes, validade, ...resto } = d
      const dados = limpaDadosCofre({
        ...resto,
        ...(agentes !== undefined
          ? {
              agentes:
                agentes === null || txt(agentes) === 'todos'
                  ? null
                  : lista(agentes).map((n) => achaAgente(ctx, n).id),
            }
          : {}),
        ...(validade !== undefined
          ? { expiraEm: validade === null || validade === '' ? null : dataDe(txt(validade)) }
          : {}),
      })
      return { tipo, itemId: it.id, alvo: it.nome, dados: semVazio(dados, tipo) }
    }
    case 'alterar_conexao':
    case 'apagar_conexao': {
      const c = achaApp(ctx, ref('app'))
      if (tipo === 'apagar_conexao') return { tipo, conexaoId: c.id, alvo: c.nome }
      const dados: { nome?: string; ligada?: boolean } = {}
      if (d.nome !== undefined) {
        const n = txt(d.nome).trim().slice(0, 60)
        if (!n) throw new Error('nome vazio')
        dados.nome = n
      }
      if (d.ligada !== undefined) dados.ligada = Boolean(d.ligada)
      for (const k of Object.keys(d))
        if (!['app', 'nome', 'ligada'].includes(k))
          throw new Error('de um app só mudam o nome e ligar/desligar; endereço e token só pela tela')
      return { tipo, conexaoId: c.id, alvo: c.nome, dados: semVazio(dados, tipo) }
    }
    case 'criar_canal':
    case 'alterar_canal': {
      const dados: DadosCanal = {}
      const v = (k: string) => d[k] ?? bruto[k]
      if (v('nome') !== undefined && txt(v('nome')).trim()) dados.nome = nomeCanal(v('nome'))
      const tema = v('tema') ?? v('descricao')
      if (tema !== undefined) dados.descricao = txt(tema).trim().slice(0, 300)
      if (v('entram') !== undefined) dados.entram = lista(v('entram')).map((n) => achaMembro(ctx, n))
      if (v('saem') !== undefined) dados.saem = lista(v('saem')).map((n) => achaMembro(ctx, n))
      if (tipo === 'criar_canal') {
        if (!dados.nome) throw new Error('criar_canal: diga o nome')
        if (dados.saem) throw new Error('criar_canal: não há quem tirar num canal novo')
        return { tipo, dados: { ...dados, nome: dados.nome } }
      }
      const c = achaCanal(ctx, ref('canal'))
      semVazio(dados, 'alterar_canal')
      return { tipo, conversaId: c.id, alvo: c.nome, dados }
    }
    case 'apagar_canal': {
      const c = achaCanal(ctx, ref('canal'))
      return { tipo, conversaId: c.id, alvo: c.nome }
    }
    case 'alterar_maquina':
    case 'apagar_maquina': {
      const mq = achaMaquina(ctx, ref('maquina'))
      if (tipo === 'apagar_maquina') return { tipo, maquinaId: mq.id, alvo: mq.nome }
      const nome = txt(d.nome).trim().slice(0, 60)
      if (!nome) throw new Error('alterar_maquina: diga o nome novo')
      return { tipo, maquinaId: mq.id, alvo: mq.nome, dados: { nome } }
    }
  }
  return null
}

function dataDe(v: string): number {
  const t = Date.parse(v)
  if (Number.isNaN(t)) throw new Error('validade: uma data como 2027-03-31')
  return t
}

const CAMPOS_TEXTO =
  'Campos: nome, funcao, instrucoes (o texto inteiro, não um trecho), cor, provedor (anthropic, openai, ollama, claude-code, demo), modelo, esforco (baixo, medio, alto), setor (nome; null tira), maquina (nome; null tira), responsavelId, acessos ({grupo: nenhum|ler|escrever}), modo_autonomia (tudo, escrita, arriscado, automatico, autonomo; null herda), pausado, limiteMensal (US$ ou null).'

/** Uma ferramenta de gestão que aplica um item montado por itemDe. */
function gerir(
  nome: string,
  descricao: string,
  props: Record<string, unknown>,
  monta: (a: Record<string, unknown>) => Record<string, unknown>,
  titulo: (a: Record<string, unknown>) => string,
): Ferramenta {
  return {
    nome,
    grupo: 'gestao',
    nivel: 'escrever',
    categoria: 'gestao',
    descricao,
    parametros: obj({ ...props, motivo: str('por que (vai para o histórico)') }, ['acao', 'motivo']),
    risco: () => 'alto',
    titulo,
    async executa(ctx, a) {
      return aplica(ctx, itemDe(ctx, monta(a)), txt(a.motivo))
    },
  }
}

const acaoEm = (a: Record<string, unknown>, mapa: Record<string, string>) => {
  const t = mapa[txt(a.acao)]
  if (!t) throw new Error(`acao: uma de ${Object.keys(mapa).join(', ')}`)
  return t
}

const SEM_VOLTA =
  ' Apagar não tem volta: não faço direto; mande em propor_mudancas para uma pessoa aplicar pelo botão.'

/** Grava a proposta (nada muda antes de uma pessoa aplicar) e a mostra na conversa. */
function propoe(ctx: Contexto, titulo: string, porque: string, itens: ItemGestao[]) {
  const p = ctx.db.criaProposta({
    workspaceId: ctx.agente.workspaceId,
    agenteId: ctx.agente.id,
    execucaoId: ctx.execucao.id,
    conversaId: ctx.execucao.conversaId,
    titulo: titulo.trim() || 'Proposta',
    porque,
    itens,
  })
  ctx.avisa({ tipo: 'proposta', proposta: p })
  ctx.partes.push({ tipo: 'proposta', propostaId: p.id })
  ctx.db.registra({
    workspaceId: p.workspaceId,
    tipo: 'gestao.proposta',
    atorTipo: 'agente',
    atorId: ctx.agente.id,
    resumo: `${ctx.agente.nome} propôs: ${p.titulo} (${itens.length} ${itens.length === 1 ? 'mudança' : 'mudanças'})`,
    dados: { propostaId: p.id },
  })
  return `Proposta criada com ${itens.length} ${itens.length === 1 ? 'mudança' : 'mudanças'}. Ela aparece na conversa para uma pessoa aplicar ou recusar.`
}

export const FERRAMENTAS_GESTAO: Ferramenta[] = [
  {
    nome: 'ver_time',
    grupo: 'gestao',
    nivel: 'ler',
    // ler o time não pede ok (a regra "gestão do time → perguntar" é para mudar)
    categoria: 'agentes',
    descricao:
      'Mostra o time inteiro: agentes (função, setor, cérebro, autonomia, estado, quem cuida), setores, ajustes principais do workspace e propostas abertas. Comece por aqui antes de mudar algo.',
    parametros: obj({}),
    risco: () => 'baixo',
    titulo: () => 'Ver o time',
    async executa(ctx) {
      const ws = wsDe(ctx)
      const setores = ctx.db.setores(ws.id)
      const pessoas = ctx.db.membros(ws.id)
      const nomeSetor = (id: Id | null) => setores.find((s) => s.id === id)?.nome ?? 'sem setor'
      const nomePessoa = (id: Id | null) => pessoas.find((p) => p.id === id)?.nome ?? 'ninguém'
      const rotinas = ctx.db.rotinas(ws.id)
      const agentes = ctx.db
        .agentes(ws.id)
        .filter((a) => !a.arquivado)
        .map(
          (a) =>
            `- ${a.nome}${a.id === ws.ajustes.principalId ? ' (principal)' : ''}: ${a.funcao || 'sem função'} · ${nomeSetor(a.setorId)} · ${a.provedor}/${a.modelo} · autonomia ${resumoPolitica(a.autonomia)} · ${a.pausado ? 'pausado' : a.estado} · cuida: ${nomePessoa(a.responsavelId)} · ${rotinas.filter((r) => r.agenteId === a.id).length} rotinas`,
        )
      const abertas = ctx.db.propostas(ws.id, 'aberta')
      return [
        `Workspace ${ws.nome}: autonomia ${nomeModo(ws.ajustes.autonomia.modo)} (teto ${nomeModo(ws.ajustes.autonomia.teto)}), visibilidade ${ws.ajustes.visibilidade}, linguagem ${ws.ajustes.linguagem}, teto do mês ${ws.ajustes.tetoMensal ?? 'sem teto'}, fuso ${ws.ajustes.fuso}.`,
        `Agentes (${agentes.length}):\n${agentes.join('\n')}`,
        setores.length
          ? `Setores: ${setores.map((s) => `${s.nome} (lidera: ${nomePessoa(s.responsavelId)})`).join(', ')}`
          : 'Sem setores.',
        `Pessoas: ${pessoas.map((p) => `${p.nome} (${p.cargo})`).join(', ')}`,
        abertas.length ? `Propostas abertas: ${abertas.map((p) => p.titulo).join('; ')}` : '',
      ]
        .filter(Boolean)
        .join('\n\n')
    },
  },
  {
    nome: 'ver_agente',
    grupo: 'gestao',
    nivel: 'ler',
    // ler o time não pede ok (a regra "gestão do time → perguntar" é para mudar)
    categoria: 'agentes',
    descricao:
      'Mostra a configuração completa de um agente: instruções, cérebro, acessos, autonomia, rotinas e o trabalho recente.',
    parametros: obj({ agente: str('nome do agente') }, ['agente']),
    risco: () => 'baixo',
    titulo: (a) => `Ver ${txt(a.agente)}`,
    async executa(ctx, a) {
      const ag = achaAgente(ctx, txt(a.agente))
      const ws = wsDe(ctx)
      const rotinas = ctx.db.rotinas(ws.id).filter((r) => r.agenteId === ag.id)
      const execs = ctx.db
        .execucoes(ws.id, { limite: 60 })
        .filter((x) => x.agenteId === ag.id)
        .slice(0, 5)
      return [
        `${ag.nome} · ${ag.funcao || 'sem função'} · ${ag.provedor}/${ag.modelo} (esforço ${ag.esforco})${ag.pausado ? ' · PAUSADO' : ''}`,
        `Setor: ${ctx.db.setores(ws.id).find((s) => s.id === ag.setorId)?.nome ?? 'nenhum'} · limite do mês: ${ag.limiteMensal ?? 'sem'}`,
        `Autonomia própria: ${resumoPolitica(ag.autonomia)}`,
        `Acessos: ${Object.entries(ag.acessos)
          .map(([g, n]) => `${g}=${n}`)
          .join(', ')}`,
        `Instruções:\n${ag.instrucoes || '(vazias)'}`,
        rotinas.length
          ? `Rotinas:\n${rotinas.map((r) => `- ${r.nome} (${r.quando}${r.ativa ? '' : ', desligada'})`).join('\n')}`
          : 'Sem rotinas.',
        execs.length
          ? `Trabalho recente:\n${execs.map((x) => `- ${x.titulo} (${x.estado})`).join('\n')}`
          : '',
        `Memória: ${ctx.db.memorias(ag.id, 'ativa').length} lembranças`,
      ]
        .filter(Boolean)
        .join('\n')
    },
  },
  {
    nome: 'historico_de_mudancas',
    grupo: 'gestao',
    nivel: 'ler',
    // ler o time não pede ok (a regra "gestão do time → perguntar" é para mudar)
    categoria: 'agentes',
    descricao:
      'Lista as últimas mudanças de configuração (de pessoas e de agentes), de um agente ou do time todo.',
    parametros: obj({ agente: str('nome do agente; vazio para o time todo') }),
    risco: () => 'baixo',
    titulo: (a) => (a.agente ? `Histórico de ${txt(a.agente)}` : 'Histórico de mudanças'),
    async executa(ctx, a) {
      const alvo = a.agente ? achaAgente(ctx, txt(a.agente)).id : undefined
      const ms = ctx.db.mudancas(ctx.agente.workspaceId, { ...(alvo ? { alvoId: alvo } : {}), limite: 25 })
      if (!ms.length) return 'Nenhuma mudança registrada.'
      const quem = (tipo: string, id: Id | null) =>
        (id && (tipo === 'agente' ? ctx.db.agente(id)?.nome : ctx.db.pessoa(id)?.nome)) || '?'
      return ms
        .map(
          (m) =>
            `- ${new Date(m.criadoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })} · ${quem(m.autorTipo, m.autorId)}: ${resumoMudanca(m)}${m.desfeitaEm ? ' (desfeita)' : ''}${m.motivo ? ` — ${m.motivo}` : ''}`,
        )
        .join('\n')
    },
  },
  {
    nome: 'criar_agente',
    grupo: 'gestao',
    nivel: 'escrever',
    categoria: 'gestao',
    descricao: `Cria um agente no time. ${CAMPOS_TEXTO} Escreva instruções claras: papel, o que faz sozinho, o que nunca faz, como responde.`,
    parametros: obj(
      {
        dados: { type: 'object', description: 'os campos do agente; nome é obrigatório' },
        motivo: str('por que este agente (vai para o histórico)'),
      },
      ['dados', 'motivo'],
    ),
    risco: () => 'alto',
    titulo: (a) => `Criar o agente ${txt((a.dados as Record<string, unknown> | undefined)?.nome)}`,
    async executa(ctx, a) {
      return aplica(ctx, itemDe(ctx, { tipo: 'criar_agente', dados: a.dados }), txt(a.motivo))
    },
  },
  {
    nome: 'alterar_agente',
    grupo: 'gestao',
    nivel: 'escrever',
    categoria: 'gestao',
    descricao: `Muda a configuração de um agente (pode ser você mesmo). ${CAMPOS_TEXTO} Leia antes com ver_agente: instruções vão inteiras, não só o trecho novo.`,
    parametros: obj(
      {
        agente: str('nome do agente'),
        mudancas: { type: 'object', description: 'só os campos que mudam' },
        motivo: str('por que (vai para o histórico)'),
      },
      ['agente', 'mudancas', 'motivo'],
    ),
    risco: () => 'alto',
    titulo: (a) =>
      `Mudar ${Object.keys((a.mudancas as object) ?? {})
        .map((k) => NOME_CAMPO[k] ?? k)
        .join(', ')} de ${txt(a.agente)}`,
    async executa(ctx, a) {
      return aplica(
        ctx,
        itemDe(ctx, { tipo: 'alterar_agente', agente: a.agente, mudancas: a.mudancas }),
        txt(a.motivo),
      )
    },
  },
  {
    nome: 'alterar_ajustes',
    grupo: 'gestao',
    nivel: 'escrever',
    categoria: 'gestao',
    descricao:
      'Muda ajustes do workspace: autonomia ({modo, teto, regras}), linguagem (simples ou tecnica), tetoMensal (US$ ou null), visibilidade (tudo, setores, proprio) e fuso.',
    parametros: obj(
      {
        mudancas: { type: 'object', description: 'só os ajustes que mudam' },
        motivo: str('por que (vai para o histórico)'),
      },
      ['mudancas', 'motivo'],
    ),
    risco: () => 'alto',
    titulo: (a) =>
      `Mudar ${Object.keys((a.mudancas as object) ?? {})
        .map((k) => NOME_CAMPO[k] ?? k)
        .join(', ')} do workspace`,
    async executa(ctx, a) {
      return aplica(ctx, itemDe(ctx, { tipo: 'alterar_ajustes', mudancas: a.mudancas }), txt(a.motivo))
    },
  },
  {
    nome: 'agendar_rotina_para',
    grupo: 'gestao',
    nivel: 'escrever',
    categoria: 'gestao',
    descricao:
      'Cria uma rotina agendada para outro agente: ele faz a instrução no horário (cron de 5 campos, no fuso do workspace).',
    parametros: obj(
      {
        agente: str('nome do agente'),
        nome: str('nome curto da rotina'),
        quando: str('cron: "0 9 * * 1-5" = dias úteis às 9h'),
        instrucao: str('o que ele faz a cada vez'),
        motivo: str('por que'),
      },
      ['agente', 'nome', 'quando', 'instrucao', 'motivo'],
    ),
    risco: () => 'medio',
    titulo: (a) => `Rotina "${txt(a.nome)}" para ${txt(a.agente)}`,
    async executa(ctx, a) {
      return aplica(
        ctx,
        itemDe(ctx, {
          tipo: 'criar_rotina',
          agente: a.agente,
          dados: { nome: a.nome, quando: a.quando, instrucao: a.instrucao },
        }),
        txt(a.motivo),
      )
    },
  },
  {
    nome: 'ver_acessos',
    grupo: 'gestao',
    nivel: 'ler',
    // ler o time não pede ok (a regra "gestão do time → perguntar" é para mudar)
    categoria: 'agentes',
    descricao:
      'Mostra quem pode o quê: pessoas (papel, cargos, setores, o que veem), cargos do time e suas permissões, convites abertos, itens do cofre (nome, quem usa, validade; nunca o valor), apps conectados e máquinas.',
    parametros: obj({}),
    risco: () => 'baixo',
    titulo: () => 'Ver pessoas, cargos e acessos',
    async executa(ctx) {
      const ws = wsDe(ctx)
      const cargos = ctx.db.cargosTime(ws.id)
      const setores = ctx.db.setores(ws.id)
      const agentes = ctx.db.agentes(ws.id)
      const nomes = (ids: Id[], de: { id: Id; nome: string }[]) =>
        ids.map((id) => de.find((x) => x.id === id)?.nome ?? '?').join(', ') || 'nenhum'
      const pessoas = ctx.db
        .membros(ws.id)
        .map(
          (p) =>
            `- ${p.nome} <${p.email}>: ${p.cargo} · cargos: ${nomes(p.cargos, cargos)} · setores: ${nomes(p.setores, setores)} · vê: ${p.escopo ?? 'padrão do workspace'}`,
        )
      const convites = ctx.db.convites(ws.id)
      const cofre = ctx.db.cofre(ws.id)
      const apps = ctx.db.conexoes(ws.id)
      const maquinas = ctx.db.maquinas(ws.id)
      return [
        `Pessoas:\n${pessoas.join('\n')}`,
        convites.length
          ? `Convites abertos: ${convites.map((c) => `${c.email} (${c.cargo})`).join(', ')}`
          : '',
        cargos.length
          ? `Cargos do time:\n${cargos.map((c) => `- ${c.nome}: ${c.permissoes.join(', ') || 'nenhuma permissão a mais'}`).join('\n')}`
          : 'Sem cargos do time.',
        cofre.length
          ? `Cofre (só nomes):\n${cofre.map((i) => `- ${i.nome} (${i.tipo}) · usa: ${i.agentes ? nomes(i.agentes, agentes) : 'todos os agentes'}${i.expiraEm ? ` · vence ${new Date(i.expiraEm).toLocaleDateString('pt-BR')}` : ''}`).join('\n')}`
          : 'Cofre vazio.',
        apps.length
          ? `Apps: ${apps.map((c) => `${c.nome} (${c.estado}, ${c.ferramentas.length} ferramentas)`).join(', ')}`
          : 'Nenhum app conectado.',
        maquinas.length
          ? `Máquinas: ${maquinas
              .map(
                (m) =>
                  `${m.nome} (${m.tipo}, ${m.estado}; usam: ${
                    agentes
                      .filter((a) => a.maquinaId === m.id)
                      .map((a) => a.nome)
                      .join(', ') || 'ninguém'
                  })`,
              )
              .join(', ')}`
          : 'Nenhuma máquina.',
        `Permissões que um cargo pode dar: ${PERMISSOES.map((p) => `${p.id} (${p.titulo.toLowerCase()})`).join(', ')}`,
      ]
        .filter(Boolean)
        .join('\n\n')
    },
  },
  gerir(
    'gerir_pessoas',
    'Convida uma pessoa (admin ou membro), muda o papel (admin ou membro; dono só pela tela), os cargos do time, os setores e o que ela vê (tudo, setores, proprio, null = padrão), ou tira alguém do time. Nunca dá a ninguém o que quem pediu não tem.',
    {
      acao: str('convidar, alterar ou remover'),
      pessoa: str('nome ou e-mail (alterar, remover)'),
      email: str('convidar: o e-mail'),
      papel: str('admin ou membro'),
      cargos: {
        type: 'array',
        items: { type: 'string' },
        description: 'nomes dos cargos do time (a lista inteira)',
      },
      setores: {
        type: 'array',
        items: { type: 'string' },
        description: 'nomes dos setores (a lista inteira)',
      },
      escopo: str('tudo, setores, proprio, ou null para o padrão'),
    },
    (a) => {
      const tipo = acaoEm(a, {
        convidar: 'convidar_pessoa',
        alterar: 'alterar_pessoa',
        remover: 'remover_pessoa',
      })
      const { acao: _, motivo: __, email, pessoa, papel, ...resto } = a
      if (tipo === 'convidar_pessoa') return { tipo, dados: { email, cargo: papel } }
      return { tipo, pessoa, dados: { ...resto, ...(papel !== undefined ? { papel } : {}) } }
    },
    (a) =>
      txt(a.acao) === 'convidar'
        ? `Convidar ${txt(a.email)}`
        : txt(a.acao) === 'remover'
          ? `Tirar ${txt(a.pessoa)} do time`
          : `Mudar o acesso de ${txt(a.pessoa)}`,
  ),
  gerir(
    'gerir_cargos',
    `Cria, muda ou apaga um cargo do time (Vendas, Financeiro…): nome, cor, descricao e permissoes (ids; veja ver_acessos). Ninguém dá permissão que não tem.`,
    {
      acao: str('criar, alterar ou apagar'),
      cargo: str('nome do cargo (alterar, apagar)'),
      dados: { type: 'object', description: '{nome, cor, descricao, permissoes: [...]}' },
    },
    (a) => ({
      tipo: acaoEm(a, { criar: 'criar_cargo', alterar: 'alterar_cargo', apagar: 'apagar_cargo' }),
      cargo: a.cargo,
      dados: a.dados ?? {},
    }),
    (a) =>
      `${txt(a.acao) === 'apagar' ? 'Apagar' : txt(a.acao) === 'criar' ? 'Criar' : 'Mudar'} o cargo ${txt(a.cargo) || txt((a.dados as Record<string, unknown>)?.nome)}`,
  ),
  gerir(
    'gerir_setores',
    'Cria, muda ou apaga um setor: nome, cor, lider e substituto (nome ou e-mail de uma pessoa), modo_autonomia do setor. Apagar deixa os agentes sem setor (dá para desfazer).',
    {
      acao: str('criar, alterar ou apagar'),
      setor: str('nome do setor (alterar, apagar)'),
      dados: { type: 'object', description: '{nome, cor, lider, substituto, modo_autonomia}' },
    },
    (a) => ({
      tipo: acaoEm(a, { criar: 'criar_setor', alterar: 'alterar_setor', apagar: 'apagar_setor' }),
      setor: a.setor,
      dados: a.dados ?? {},
    }),
    (a) =>
      `${txt(a.acao) === 'apagar' ? 'Apagar' : txt(a.acao) === 'criar' ? 'Criar' : 'Mudar'} o setor ${txt(a.setor) || txt((a.dados as Record<string, unknown>)?.nome)}`,
  ),
  gerir(
    'gerir_canais',
    `Cria ou muda um canal: nome, tema, quem entra e quem sai (pessoas por nome ou e-mail; agentes com @, como @Lia). Num canal novo, todas as pessoas entram, mais os agentes que você listar. Dá para desfazer.${SEM_VOLTA}`,
    {
      acao: str('criar ou alterar'),
      canal: str('alterar: o nome do canal de hoje'),
      nome: str('criar: o nome; alterar: o nome novo (opcional)'),
      tema: str('o tema do canal, em uma frase'),
      entram: { type: 'array', items: { type: 'string' }, description: 'quem entra (@Agente ou pessoa)' },
      saem: { type: 'array', items: { type: 'string' }, description: 'quem sai (só ao alterar)' },
    },
    (a) => {
      const { acao: _, motivo: __, ...resto } = a
      return {
        tipo: acaoEm(a, { criar: 'criar_canal', alterar: 'alterar_canal', apagar: 'apagar_canal' }),
        ...resto,
      }
    },
    (a) =>
      txt(a.acao) === 'criar'
        ? `Criar o canal #${nomeCanal(a.nome)}`
        : txt(a.acao) === 'apagar'
          ? `Apagar o canal #${nomeCanal(a.canal)}`
          : `Mudar o canal #${nomeCanal(a.canal)}`,
  ),
  gerir(
    'gerir_cofre',
    `Muda um item do cofre sem tocar no segredo: nome, descricao, agentes (nomes, ou "todos") que podem usar e validade (data, ou null). O valor, o login e o site só mudam pela tela.${SEM_VOLTA}`,
    {
      acao: str('alterar'),
      item: str('nome do item no cofre'),
      dados: { type: 'object', description: '{nome, descricao, agentes, validade}' },
    },
    (a) => ({
      tipo: acaoEm(a, { alterar: 'alterar_cofre', apagar: 'apagar_cofre' }),
      item: a.item,
      dados: a.dados ?? {},
    }),
    (a) => `Mudar ${txt(a.item)} no cofre`,
  ),
  gerir(
    'gerir_apps',
    `Renomeia, liga ou desliga um app conectado. Endereço e token só pela tela.${SEM_VOLTA}`,
    {
      acao: str('renomear, ligar ou desligar'),
      app: str('nome do app'),
      nome: str('renomear: o nome novo'),
    },
    (a) => {
      const t = acaoEm(a, { renomear: 'r', ligar: 'l', desligar: 'd', apagar: 'x' })
      if (t === 'x') return { tipo: 'apagar_conexao', app: a.app }
      return {
        tipo: 'alterar_conexao',
        app: a.app,
        dados: t === 'r' ? { nome: a.nome } : { ligada: t === 'l' },
      }
    },
    (a) => `${txt(a.acao).replace(/^./, (x) => x.toUpperCase())} o app ${txt(a.app)}`,
  ),
  gerir(
    'gerir_maquinas',
    `Renomeia uma máquina. Para pôr um agente numa máquina, use alterar_agente com maquina.${SEM_VOLTA}`,
    { acao: str('renomear'), maquina: str('nome da máquina'), nome: str('o nome novo') },
    (a) => {
      const t = acaoEm(a, { renomear: 'alterar_maquina', apagar: 'apagar_maquina' })
      return { tipo: t, maquina: a.maquina, dados: { nome: a.nome } }
    },
    (a) => `Renomear a máquina ${txt(a.maquina)}`,
  ),
  {
    nome: 'propor_time',
    grupo: 'gestao',
    nivel: 'escrever',
    categoria: 'tarefas',
    descricao: `Monta um time pronto numa proposta só (setor e agentes com nome, função, instruções e acessos), para uma pessoa aplicar ou recusar. Modelos: ${MODELOS_TIME.map((m) => `${m.id} (${m.membros.map((x) => `${x.nome}, ${x.funcao}`).join('; ')})`).join(' | ')}. Quem já existe fica de fora. Para um time diferente, use propor_mudancas.`,
    parametros: obj(
      {
        modelo: str(`um de: ${MODELOS_TIME.map((m) => m.id).join(', ')}`),
        setor: str('nome do setor (opcional; o padrão é o do modelo)'),
      },
      ['modelo'],
    ),
    risco: () => 'baixo',
    titulo: (a) => `Propor o time de ${txt(a.modelo)}`,
    async executa(ctx, a) {
      const m = MODELOS_TIME.find((x) => igual(x.id, txt(a.modelo)))
      if (!m) throw new Error(`modelo: um de ${MODELOS_TIME.map((x) => x.id).join(', ')}`)
      const ws = wsDe(ctx)
      const setor = txt(a.setor).trim().slice(0, 40) || m.setor.nome
      const itens = itensDoModelo(
        m,
        {
          setor: (n) => ctx.db.setores(ws.id).some((s) => igual(s.nome, n)),
          agente: (n) => Boolean(ctx.db.agentePorNome(ws.id, n)),
        },
        setor,
      )
      if (!itens.length) throw new Error('esse time já existe por inteiro')
      for (const [i, item] of itens.entries()) {
        try {
          confereDados(ctx.db, ws, item)
        } catch (erro) {
          throw new Error(`item ${i + 1}: ${(erro as Error).message}`)
        }
      }
      return propoe(ctx, m.titulo, m.porque, itens)
    },
  },
  {
    nome: 'propor_mudancas',
    grupo: 'gestao',
    nivel: 'escrever',
    categoria: 'tarefas',
    descricao:
      'Propõe um conjunto de mudanças para uma pessoa aplicar ou recusar de uma vez (nada muda antes disso). Use para reorganizações, mudanças grandes, ou quando quem pediu não pode aplicar. Cada item: {tipo, dados: {...}} mais a referência ao alvo por nome (agente, pessoa, cargo, setor, item, app ou maquina). Tipos: criar_agente, alterar_agente, alterar_ajustes, criar_rotina, convidar_pessoa (dados: email, cargo), alterar_pessoa (pessoa; dados: papel, cargos, setores, escopo), remover_pessoa, criar_cargo, alterar_cargo, apagar_cargo, criar_setor, alterar_setor, apagar_setor, alterar_cofre, apagar_cofre, alterar_conexao (app; dados: nome, ligada), apagar_conexao, alterar_maquina (dados: nome), apagar_maquina, criar_canal (dados: nome, tema, entram), alterar_canal (canal; dados: nome, tema, entram, saem), apagar_canal (canal). Apagar canal, cofre, app ou máquina só vai por aqui.',
    parametros: obj(
      {
        titulo: str('título curto da proposta'),
        porque: str('o problema e o que melhora, em poucas frases'),
        itens: { type: 'array', items: { type: 'object' }, description: 'as mudanças' },
      },
      ['titulo', 'porque', 'itens'],
    ),
    risco: () => 'baixo',
    titulo: (a) => `Propor: ${txt(a.titulo)}`,
    async executa(ctx, a) {
      const brutos = Array.isArray(a.itens) ? (a.itens as Record<string, unknown>[]) : []
      if (!brutos.length) throw new Error('mande ao menos um item')
      if (brutos.length > 30) throw new Error('no máximo 30 itens por proposta')
      const ws = wsDe(ctx)
      const itens = brutos.map((b, i) => {
        try {
          const item = itemDe(ctx, b)
          confereDados(ctx.db, ws, item)
          return item
        } catch (erro) {
          throw new Error(`item ${i + 1}: ${(erro as Error).message}`)
        }
      })
      return propoe(ctx, txt(a.titulo), txt(a.porque), itens)
    },
  },
  {
    nome: 'mandar_fazer',
    grupo: 'gestao',
    nivel: 'escrever',
    categoria: 'agentes',
    descricao:
      'Manda trabalho para um ou mais agentes sem esperar a resposta: vira uma tarefa no quadro, atribuída e já começada. Para esperar o resultado e continuar daqui, use chamar_agente.',
    parametros: obj(
      {
        agentes: { type: 'array', items: { type: 'string' }, description: 'nomes dos agentes' },
        titulo: str('título curto da tarefa'),
        pedido: str('o que fazer, com o contexto e o resultado esperado'),
      },
      ['agentes', 'titulo', 'pedido'],
    ),
    risco: () => 'baixo',
    titulo: (a) => `Mandar "${txt(a.titulo)}" para ${(Array.isArray(a.agentes) ? a.agentes : []).join(', ')}`,
    async executa(ctx, a) {
      const nomes = (Array.isArray(a.agentes) ? a.agentes : []).map(txt).filter(Boolean).slice(0, 20)
      if (!nomes.length) throw new Error('diga para quais agentes')
      if (!ctx.recebe) throw new Error('não dá para mandar trabalho daqui')
      const feitos: string[] = []
      for (const nome of nomes) {
        const alvo = achaAgente(ctx, nome)
        if (alvo.pausado) {
          feitos.push(`${alvo.nome} está pausado (não mandei)`)
          continue
        }
        // o resultado aparece na conversa direta de quem pediu com o agente
        const pessoa = emNomeDe(ctx)
        const conversaId = pessoa && ctx.direta ? ctx.direta(pessoa, alvo) : null
        const t = ctx.db.criaTarefa({
          workspaceId: ctx.agente.workspaceId,
          titulo: txt(a.titulo).slice(0, 200),
          descricao: `${txt(a.pedido)}\n\nPedido por ${ctx.agente.nome}.`,
          agenteId: alvo.id,
          conversaId,
        })
        const x = ctx.db.atualizaTarefa(t.id, { estado: 'fazendo' })
        if (x) ctx.avisa({ tipo: 'tarefa', tarefa: x })
        ctx.recebe({
          workspaceId: ctx.agente.workspaceId,
          agenteId: alvo.id,
          tipo: 'tarefa',
          chave: `tarefa:${t.id}`,
          tarefaId: t.id,
          conversaId,
          pessoaId: emNomeDe(ctx),
          texto: `Tarefa #${t.numero}: ${t.titulo}\n\n${txt(a.pedido)}\n\n(Pedido por ${ctx.agente.nome}.)`,
          titulo: t.titulo,
        })
        feitos.push(`#${t.numero} para ${alvo.nome}`)
      }
      return `Mandei: ${feitos.join('; ')}. Acompanhe no quadro de tarefas.`
    },
  },
]

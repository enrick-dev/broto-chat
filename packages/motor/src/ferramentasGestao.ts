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
  descreveItem,
  type Id,
  type ItemGestao,
  limpaAjustes,
  limpaDadosAgente,
  NOME_CAMPO,
  nomeModo,
  type Parte,
  resumoPolitica,
  valorLegivel,
  type Workspace,
} from '@broto/tipos'
import type { Contexto, Ferramenta } from './ferramentas'
import { aplicaItem, confereDados, confereItem, resumoMudanca } from './gestao'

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

/** O modo de autonomia vem como texto simples ("automatico"); vira a política parcial. */
function resolveModo(d: Record<string, unknown>) {
  if (!('modo_autonomia' in d)) return d
  const { modo_autonomia, ...resto } = d
  return { ...resto, autonomia: { ...((resto.autonomia as object) ?? {}), modo: modo_autonomia || null } }
}

function aplica(ctx: Contexto, item: ItemGestao, motivo: string): string {
  const ws = wsDe(ctx)
  const pessoa = emNomeDe(ctx)
  confereItem(ctx.db, ws, item, pessoa)
  const m = aplicaItem(
    ctx.db,
    ws,
    item,
    { tipo: 'agente', id: ctx.agente.id, emNomeDe: pessoa, execucaoId: ctx.execucao.id, motivo },
    ctx.avisa,
  )
  const chaves = Object.keys(m.depois)
  const linha = (o: Record<string, unknown> | null) =>
    !o
      ? '—'
      : chaves.length === 1
        ? valorLegivel(o[chaves[0] as string])
        : chaves.map((k) => `${NOME_CAMPO[k] ?? k}: ${valorLegivel(o[k])}`).join('\n')
  const parte: Parte = {
    tipo: 'mudanca',
    // o cartão já diz "Mudou:"; aqui só o quê
    titulo:
      m.acao === 'criar'
        ? `${m.alvoTipo === 'agente' ? 'agente' : 'rotina'} ${m.alvoNome}`
        : `${chaves.map((k) => NOME_CAMPO[k] ?? k).join(', ')} ${m.alvoTipo === 'workspace' ? 'do workspace' : `de ${m.alvoNome}`}`,
    antes: m.acao === 'criar' ? '—' : linha(m.antes),
    depois:
      m.acao === 'criar'
        ? m.alvoTipo === 'agente'
          ? `agente ${m.alvoNome}`
          : `rotina ${m.alvoNome}`
        : linha(m.depois),
    motivo,
    mudancaId: m.id,
  }
  ctx.partes.push(parte)
  return `Feito: ${descreveItem(item, (id) => ctx.db.agente(id)?.nome ?? '?')}. Fica no histórico de mudanças e dá para desfazer.`
}

/** Monta e limpa um item a partir do que o modelo mandou (nomes no lugar de ids). */
function itemDe(ctx: Contexto, bruto: Record<string, unknown>): ItemGestao {
  const tipo = txt(bruto.tipo)
  const dados = resolveModo(
    resolveSetor(ctx, (bruto.dados ?? bruto.mudancas ?? {}) as Record<string, unknown>),
  )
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
  throw new Error('tipo: criar_agente, alterar_agente, alterar_ajustes ou criar_rotina')
}

const CAMPOS_TEXTO =
  'Campos: nome, funcao, instrucoes (o texto inteiro, não um trecho), cor, provedor (anthropic, openai, ollama, claude-code, demo), modelo, esforco (baixo, medio, alto), setor (nome; null tira), responsavelId, acessos ({grupo: nenhum|ler|escrever}), modo_autonomia (tudo, escrita, arriscado, automatico, autonomo; null herda), pausado, limiteMensal (US$ ou null).'

export const FERRAMENTAS_GESTAO: Ferramenta[] = [
  {
    nome: 'ver_time',
    grupo: 'gestao',
    nivel: 'ler',
    categoria: 'gestao',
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
    categoria: 'gestao',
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
    categoria: 'gestao',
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
    nome: 'propor_mudancas',
    grupo: 'gestao',
    nivel: 'escrever',
    categoria: 'tarefas',
    descricao:
      'Propõe um conjunto de mudanças para uma pessoa aplicar ou recusar de uma vez (nada muda antes disso). Use para reorganizações, mudanças grandes, ou quando quem pediu não pode aplicar. Cada item: {tipo: criar_agente|alterar_agente|alterar_ajustes|criar_rotina, agente?: nome, dados: {...}}.',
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
      const p = ctx.db.criaProposta({
        workspaceId: ctx.agente.workspaceId,
        agenteId: ctx.agente.id,
        execucaoId: ctx.execucao.id,
        conversaId: ctx.execucao.conversaId,
        titulo: txt(a.titulo).trim() || 'Proposta',
        porque: txt(a.porque),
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

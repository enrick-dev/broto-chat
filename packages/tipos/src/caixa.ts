import type { Proposta } from './gestao'
import type {
  Agente,
  Aprovacao,
  Conversa,
  Entrega,
  Execucao,
  Id,
  Mensagem,
  PaginaWiki,
  Tarefa,
} from './index'

/**
 * Um item da caixa de entrada: algo que aconteceu e pode precisar de você. A chave é estável
 * (o mesmo fato gera a mesma chave), para lidas e arquivadas não voltarem.
 */
export interface ItemCaixa {
  chave: string
  tipo: 'aprovacao' | 'proposta' | 'mencao' | 'falha' | 'entrega' | 'revisao' | 'wiki' | 'servidor'
  titulo: string
  texto: string
  em: number
  /** quem fez: um agente (Broto) ou uma pessoa (iniciais) */
  agenteId: Id | null
  autor: string
  /** para onde o item leva */
  alvo:
    | { tela: 'conversa'; conversaId: Id; threadId?: Id | null }
    | { tela: 'aprovar'; aprovacaoId: Id }
    | { tela: 'tarefa'; tarefaId: Id }
    | { tela: 'entrega'; entregaId: Id }
    | { tela: 'wiki'; paginaId: Id }
    | { tela: 'servidor' }
  /** pede uma ação sua (aprovar, revisar) e não some ao ler */
  pendente: boolean
}

export interface DadosCaixa {
  pessoa: { id: Id; nome: string }
  agentes: Agente[]
  conversas: Conversa[]
  pessoas: { id: Id; nome: string }[]
  aprovacoes: Aprovacao[]
  mensagens: Mensagem[]
  execucoes: Execucao[]
  entregas: Entrega[]
  tarefas: Tarefa[]
  paginas: PaginaWiki[]
  /** propostas do braço direito que esta pessoa decide */
  propostas?: Proposta[]
  /** problemas de saúde do servidor, só para quem cuida dos ajustes */
  avisosServidor?: { chave: string; titulo: string; texto: string; em: number }[]
  /** só o que aconteceu depois disto (aprovações e revisões pendentes entram sempre) */
  desde: number
}

const corta = (s: string, n = 160) => {
  const t = s.replace(/\s+/g, ' ').trim()
  return t.length > n ? `${t.slice(0, n - 1)}…` : t
}

/** Monta a caixa de entrada de uma pessoa, do mais novo para o mais antigo. */
export function montaCaixa(d: DadosCaixa): ItemCaixa[] {
  const agente = (id: Id | null) => d.agentes.find((a) => a.id === id)
  const nomeDe = (tipo: string, id: Id | null) =>
    tipo === 'agente'
      ? (agente(id)?.nome ?? 'Agente')
      : (d.pessoas.find((p) => p.id === id)?.nome ?? 'Alguém')
  const itens: ItemCaixa[] = []

  for (const p of d.propostas ?? []) {
    if (p.estado !== 'aberta' || !p.conversaId) continue
    itens.push({
      chave: `pr:${p.id}`,
      tipo: 'proposta',
      titulo: p.titulo,
      texto: corta(p.porque || `${p.itens.length} mudanças`),
      em: p.criadoEm,
      agenteId: p.agenteId,
      autor: agente(p.agenteId)?.nome ?? 'Agente',
      alvo: { tela: 'conversa', conversaId: p.conversaId },
      pendente: true,
    })
  }

  for (const ap of d.aprovacoes) {
    if (ap.estado !== 'pendente') continue
    itens.push({
      chave: `ap:${ap.id}`,
      tipo: 'aprovacao',
      titulo: ap.titulo,
      texto: corta(ap.resumo),
      em: ap.criadoEm,
      agenteId: ap.agenteId,
      autor: agente(ap.agenteId)?.nome ?? 'Agente',
      alvo: { tela: 'aprovar', aprovacaoId: ap.id },
      pendente: true,
    })
  }

  for (const t of d.tarefas) {
    if (t.estado !== 'revisao') continue
    itens.push({
      chave: `rv:${t.id}:${t.atualizadoEm}`,
      tipo: 'revisao',
      titulo: `#${t.numero} ${t.titulo}`,
      texto: 'Pronta para a sua revisão',
      em: t.atualizadoEm,
      agenteId: t.agenteId,
      autor: agente(t.agenteId)?.nome ?? 'Alguém',
      alvo: { tela: 'tarefa', tarefaId: t.id },
      pendente: true,
    })
  }

  // @menções: pelo primeiro nome ou pelo nome inteiro, em qualquer conversa do workspace
  const nomes = [d.pessoa.nome, d.pessoa.nome.split(' ')[0] ?? '']
    .filter(Boolean)
    .map((n) => n.toLowerCase().replace(/\s+/g, ''))
  const conversa = (id: Id) => d.conversas.find((c) => c.id === id)
  for (const m of d.mensagens) {
    if (m.criadoEm < d.desde || (m.autorTipo === 'pessoa' && m.autorId === d.pessoa.id)) continue
    const citados = [...m.texto.matchAll(/@([\p{L}\d_-]+)/gu)].map((x) => (x[1] ?? '').toLowerCase())
    if (!citados.some((c) => nomes.includes(c))) continue
    const c = conversa(m.conversaId)
    itens.push({
      chave: `mn:${m.id}`,
      tipo: 'mencao',
      titulo: `${nomeDe(m.autorTipo, m.autorId)} mencionou você${c?.tipo === 'canal' ? ` em #${c.nome}` : ''}`,
      texto: corta(m.texto),
      em: m.criadoEm,
      agenteId: m.autorTipo === 'agente' ? m.autorId : null,
      autor: nomeDe(m.autorTipo, m.autorId),
      alvo: { tela: 'conversa', conversaId: m.conversaId, threadId: m.threadId },
      pendente: false,
    })
  }

  for (const e of d.execucoes) {
    if (e.estado !== 'falhou' || e.atualizadoEm < d.desde) continue
    itens.push({
      chave: `fl:${e.id}`,
      tipo: 'falha',
      titulo: `${agente(e.agenteId)?.nome ?? 'Um agente'} não conseguiu terminar`,
      texto: corta(`${e.titulo}${e.erro ? `: ${e.erro}` : ''}`),
      em: e.atualizadoEm,
      agenteId: e.agenteId,
      autor: agente(e.agenteId)?.nome ?? 'Agente',
      alvo: e.conversaId
        ? { tela: 'conversa', conversaId: e.conversaId, threadId: e.threadId }
        : { tela: 'tarefa', tarefaId: e.tarefaId ?? '' },
      pendente: false,
    })
  }

  for (const en of d.entregas) {
    if (en.criadoEm < d.desde) continue
    itens.push({
      chave: `en:${en.id}`,
      tipo: 'entrega',
      titulo: en.titulo,
      texto: `${agente(en.agenteId)?.nome ?? 'Um agente'} entregou um arquivo ${en.formato.toUpperCase()}`,
      em: en.criadoEm,
      agenteId: en.agenteId,
      autor: agente(en.agenteId)?.nome ?? 'Agente',
      alvo: { tela: 'entrega', entregaId: en.id },
      pendente: false,
    })
  }

  // a wiki só entra quando um agente mexe; o que as pessoas escrevem elas já sabem
  for (const p of d.paginas) {
    if (p.editorTipo !== 'agente' || p.atualizadoEm < d.desde) continue
    const nome = agente(p.editorId)?.nome ?? 'Um agente'
    itens.push({
      chave: `wk:${p.id}:${p.atualizadoEm}`,
      tipo: 'wiki',
      titulo: p.titulo,
      texto: `${nome} ${p.criadoEm === p.atualizadoEm ? 'criou' : 'atualizou'} esta página da wiki`,
      em: p.atualizadoEm,
      agenteId: p.editorId,
      autor: nome,
      alvo: { tela: 'wiki', paginaId: p.id },
      pendente: false,
    })
  }

  for (const a of d.avisosServidor ?? []) {
    itens.push({
      ...a,
      tipo: 'servidor',
      agenteId: null,
      autor: 'Servidor',
      alvo: { tela: 'servidor' },
      pendente: true,
    })
  }

  return itens.sort((a, b) => Number(b.pendente) - Number(a.pendente) || b.em - a.em)
}

/** Estado de uma linha da saúde do servidor. */
export type EstadoSaude = 'ok' | 'atencao' | 'problema'

export interface LinhaSaude {
  id: 'versao' | 'atualizacao' | 'copia' | 'https' | 'disco' | `maquina:${string}`
  titulo: string
  /** o valor em uma frase curta: "0.1.0, canal estável" */
  detalhe: string
  estado: EstadoSaude
  /** o que fazer, ao lado da linha; null quando está tudo certo */
  acao: { id: 'copiar' | 'atualizar' | 'https' | 'liberar-disco' | 'ver-maquina'; rotulo: string } | null
}

export interface SaudeServidor {
  geradoEm: number
  /** o pior estado entre as linhas */
  estado: EstadoSaude
  linhas: LinhaSaude[]
}

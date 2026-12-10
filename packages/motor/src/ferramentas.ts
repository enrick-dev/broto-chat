import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { dirname, extname, join, relative, resolve } from 'node:path'
import type { Banco } from '@broto/db'
import type { Acesso, Agente, AjustesWorkspace, Aviso, Execucao, Parte, Risco } from '@broto/tipos'
import type { DefinicaoFerramenta } from './historico'

export interface Contexto {
  db: Banco
  agente: Agente
  execucao: Execucao
  pasta: string
  avisa: (aviso: Aviso) => void
  /** partes que a execução acumula para a mensagem final (entregas…) */
  partes: Parte[]
  /** pede outra execução (chamar outro agente) */
  enfileira: (e: Execucao) => void
}

export interface Ferramenta extends DefinicaoFerramenta {
  grupo: string
  /** ler: precisa de acesso "ler"; escrever: precisa de "escrever" */
  nivel: 'ler' | 'escrever'
  /** risco desta chamada; decide se pede aprovação */
  risco: (args: Record<string, unknown>) => Risco
  /** frase curta para o passo e para a aprovação */
  titulo: (args: Record<string, unknown>) => string
  executa: (ctx: Contexto, args: Record<string, unknown>) => Promise<string>
}

const texto = (v: unknown, padrao = '') => (typeof v === 'string' ? v : padrao)
const LIMITE = 20_000

/** Caminho dentro da pasta do agente; nunca fora dela. */
export function dentro(pasta: string, caminho: string) {
  const alvo = resolve(pasta, caminho || '.')
  const rel = relative(pasta, alvo)
  if (rel.startsWith('..') || resolve(pasta, rel) !== alvo) throw new Error('caminho fora da pasta do agente')
  return alvo
}

const obj = (props: Record<string, unknown>, obrigatorios: string[] = []) => ({
  type: 'object',
  properties: props,
  required: obrigatorios,
})
const str = (descricao: string) => ({ type: 'string', description: descricao })

export const FERRAMENTAS: Ferramenta[] = [
  {
    nome: 'listar_arquivos',
    grupo: 'arquivos',
    nivel: 'ler',
    descricao: 'Lista os arquivos de uma pasta do seu computador (a sua pasta de trabalho).',
    parametros: obj({ pasta: str('subpasta, opcional') }),
    risco: () => 'baixo',
    titulo: (a) => `Listar ${texto(a.pasta, 'a pasta')}`,
    async executa(ctx, a) {
      const alvo = dentro(ctx.pasta, texto(a.pasta, '.'))
      await mkdir(alvo, { recursive: true })
      const itens = await readdir(alvo, { withFileTypes: true })
      if (!itens.length) return '(pasta vazia)'
      return itens.map((i) => (i.isDirectory() ? `${i.name}/` : i.name)).join('\n')
    },
  },
  {
    nome: 'ler_arquivo',
    grupo: 'arquivos',
    nivel: 'ler',
    descricao: 'Lê um arquivo de texto do seu computador.',
    parametros: obj({ caminho: str('caminho relativo à sua pasta') }, ['caminho']),
    risco: () => 'baixo',
    titulo: (a) => `Ler ${texto(a.caminho)}`,
    async executa(ctx, a) {
      const conteudo = await readFile(dentro(ctx.pasta, texto(a.caminho)), 'utf8')
      return conteudo.length > LIMITE ? `${conteudo.slice(0, LIMITE)}\n…(cortado)` : conteudo
    },
  },
  {
    nome: 'escrever_arquivo',
    grupo: 'arquivos',
    nivel: 'escrever',
    descricao: 'Cria ou substitui um arquivo de texto no seu computador.',
    parametros: obj({ caminho: str('caminho relativo à sua pasta'), conteudo: str('conteúdo completo') }, [
      'caminho',
      'conteudo',
    ]),
    risco: () => 'baixo',
    titulo: (a) => `Escrever ${texto(a.caminho)}`,
    async executa(ctx, a) {
      const alvo = dentro(ctx.pasta, texto(a.caminho))
      await mkdir(dirname(alvo), { recursive: true })
      await writeFile(alvo, texto(a.conteudo))
      return `Escrevi ${texto(a.caminho)} (${texto(a.conteudo).length} caracteres).`
    },
  },
  {
    nome: 'entregar',
    grupo: 'arquivos',
    nivel: 'escrever',
    descricao:
      'Entrega um arquivo que você criou: ele aparece como cartão na conversa para a pessoa abrir. Use ao terminar um documento, relatório ou planilha.',
    parametros: obj({ caminho: str('arquivo já escrito na sua pasta'), titulo: str('título curto') }, [
      'caminho',
      'titulo',
    ]),
    risco: () => 'baixo',
    titulo: (a) => `Entregar ${texto(a.titulo, texto(a.caminho))}`,
    async executa(ctx, a) {
      const caminho = texto(a.caminho)
      const alvo = dentro(ctx.pasta, caminho)
      const info = await stat(alvo)
      const formato = extname(caminho).slice(1).toLowerCase() || 'txt'
      const e = ctx.db.criaEntrega({
        workspaceId: ctx.agente.workspaceId,
        agenteId: ctx.agente.id,
        execucaoId: ctx.execucao.id,
        titulo: texto(a.titulo, caminho),
        formato,
        caminho,
        tamanho: info.size,
      })
      const inicio = (await readFile(alvo, 'utf8').catch(() => '')).replace(/\s+/g, ' ').slice(0, 140)
      ctx.partes.push({ tipo: 'entrega', entregaId: e.id, titulo: e.titulo, formato, resumo: inicio })
      ctx.avisa({ tipo: 'entrega', entrega: e })
      return `Entrega criada: ${e.titulo}.`
    },
  },
  {
    nome: 'rodar_comando',
    grupo: 'comandos',
    nivel: 'escrever',
    descricao: 'Roda um comando de terminal (sh) na sua pasta, com limite de 60 segundos.',
    parametros: obj({ comando: str('o comando') }, ['comando']),
    risco: () => 'alto',
    titulo: (a) => `Rodar \`${texto(a.comando).slice(0, 80)}\``,
    async executa(ctx, a) {
      await mkdir(ctx.pasta, { recursive: true })
      const proc = Bun.spawn(['sh', '-c', texto(a.comando)], {
        cwd: ctx.pasta,
        stdout: 'pipe',
        stderr: 'pipe',
        timeout: 60_000,
      })
      const [saida, erro, codigo] = await Promise.all([
        new Response(proc.stdout).text(),
        new Response(proc.stderr).text(),
        proc.exited,
      ])
      const tudo = `${saida}${erro ? `\n[stderr]\n${erro}` : ''}`.slice(0, LIMITE)
      return `código de saída ${codigo}\n${tudo || '(sem saída)'}`
    },
  },
  {
    nome: 'abrir_pagina',
    grupo: 'web',
    nivel: 'ler',
    descricao: 'Abre uma página ou API pública (GET) e devolve o texto.',
    parametros: obj({ url: str('endereço https') }, ['url']),
    risco: () => 'baixo',
    titulo: (a) =>
      `Abrir ${texto(a.url)
        .replace(/^https?:\/\//, '')
        .slice(0, 60)}`,
    async executa(_ctx, a) {
      const url = texto(a.url)
      if (!/^https?:\/\//.test(url)) throw new Error('use um endereço http ou https')
      const r = await fetch(url, {
        signal: AbortSignal.timeout(20_000),
        headers: { 'user-agent': 'broto.chat' },
      })
      const corpo = await r.text()
      const limpo = (r.headers.get('content-type') ?? '').includes('html')
        ? corpo
            .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, '')
            .replace(/<[^>]+>/g, ' ')
            .replace(/\s+/g, ' ')
        : corpo
      return `HTTP ${r.status}\n${limpo.slice(0, LIMITE)}`
    },
  },
  {
    nome: 'chamar_api',
    grupo: 'web',
    nivel: 'escrever',
    descricao: 'Envia dados para uma API (POST, PUT, PATCH ou DELETE).',
    parametros: obj(
      {
        url: str('endereço https'),
        metodo: str('POST, PUT, PATCH ou DELETE'),
        corpo: str('corpo JSON, opcional'),
      },
      ['url', 'metodo'],
    ),
    risco: () => 'medio',
    titulo: (a) =>
      `${texto(a.metodo, 'POST').toUpperCase()} ${texto(a.url)
        .replace(/^https?:\/\//, '')
        .slice(0, 60)}`,
    async executa(_ctx, a) {
      const metodo = texto(a.metodo, 'POST').toUpperCase()
      if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(metodo)) throw new Error('método inválido')
      const r = await fetch(texto(a.url), {
        method: metodo,
        headers: { 'content-type': 'application/json' },
        ...(a.corpo ? { body: texto(a.corpo) } : {}),
        signal: AbortSignal.timeout(20_000),
      })
      return `HTTP ${r.status}\n${(await r.text()).slice(0, 4000)}`
    },
  },
  {
    nome: 'criar_tarefa',
    grupo: 'tarefas',
    nivel: 'escrever',
    descricao: 'Cria uma tarefa no quadro do time, opcionalmente para um agente pelo nome.',
    parametros: obj(
      { titulo: str('título curto'), descricao: str('detalhes'), agente: str('nome do agente, opcional') },
      ['titulo'],
    ),
    risco: () => 'baixo',
    titulo: (a) => `Criar tarefa "${texto(a.titulo).slice(0, 60)}"`,
    async executa(ctx, a) {
      const alvo = a.agente ? ctx.db.agentePorNome(ctx.agente.workspaceId, texto(a.agente)) : null
      const t = ctx.db.criaTarefa({
        workspaceId: ctx.agente.workspaceId,
        titulo: texto(a.titulo),
        descricao: texto(a.descricao),
        agenteId: alvo?.id ?? null,
        conversaId: ctx.execucao.conversaId,
      })
      ctx.avisa({ tipo: 'tarefa', tarefa: t })
      return `Tarefa #${t.numero} criada${alvo ? ` para ${alvo.nome}` : ''}.`
    },
  },
  {
    nome: 'agendar_retorno',
    grupo: 'tarefas',
    nivel: 'escrever',
    descricao:
      'Marca um retorno: você volta a trabalhar neste assunto daqui a alguns minutos, nesta mesma conversa.',
    parametros: obj(
      {
        em_minutos: { type: 'number', description: 'daqui a quantos minutos' },
        motivo: str('o que fazer na volta'),
      },
      ['em_minutos', 'motivo'],
    ),
    risco: () => 'baixo',
    titulo: (a) => `Marcar retorno em ${Number(a.em_minutos) || 60} min`,
    async executa(ctx, a) {
      const minutos = Math.max(1, Math.min(60 * 24 * 30, Number(a.em_minutos) || 60))
      const quando = Date.now() + minutos * 60_000
      const r = ctx.db.criaRotina({
        workspaceId: ctx.agente.workspaceId,
        agenteId: ctx.agente.id,
        nome: `Retorno: ${texto(a.motivo).slice(0, 60)}`,
        quando: 'uma vez',
        instrucao: texto(a.motivo),
        conversaId: ctx.execucao.conversaId,
        proximaEm: quando,
      })
      ctx.avisa({ tipo: 'rotina', rotina: r })
      const hora = new Date(quando).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
      return `Volto às ${hora}.`
    },
  },
  {
    nome: 'chamar_agente',
    grupo: 'conversas',
    nivel: 'escrever',
    descricao: 'Pede algo a outro agente do time. Ele responde nesta mesma conversa.',
    parametros: obj({ agente: str('nome do agente'), pedido: str('o que ele deve fazer') }, [
      'agente',
      'pedido',
    ]),
    risco: () => 'baixo',
    titulo: (a) => `Chamar ${texto(a.agente)}`,
    async executa(ctx, a) {
      const alvo = ctx.db.agentePorNome(ctx.agente.workspaceId, texto(a.agente))
      if (!alvo) throw new Error(`não existe agente chamado ${texto(a.agente)}`)
      if (alvo.id === ctx.agente.id) throw new Error('você não pode chamar a si mesmo')
      if (ctx.execucao.conversaId)
        ctx.db.adicionaParticipante(ctx.execucao.conversaId, { tipo: 'agente', id: alvo.id })
      const e = ctx.db.criaExecucao({
        workspaceId: ctx.agente.workspaceId,
        agenteId: alvo.id,
        conversaId: ctx.execucao.conversaId,
        threadId: ctx.execucao.threadId,
        pedido: `${ctx.agente.nome} pediu: ${texto(a.pedido)}`,
      })
      ctx.enfileira(e)
      return `${alvo.nome} vai cuidar disso e responder aqui.`
    },
  },
]

/** Endereço de página da wiki: como o nome de habilidade, mas pode ser mais longo. */
export const nomeDeSlug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60)

/** Um slug que ainda não existe no workspace: guia, guia-2, guia-3… */
export function slugLivre(db: Banco, ws: string, base: string) {
  let s = base
  for (let i = 2; db.paginaPorSlug(ws, s); i++) s = `${base}-${i}`
  return s
}

/** Nome de habilidade como vai depois da barra: minúsculas, sem acento, com hífens. */
export const nomeDeHabilidade = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/^\/+/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40)

FERRAMENTAS.push(
  {
    nome: 'memorizar',
    grupo: 'memoria',
    nivel: 'escrever',
    descricao:
      'Guarda algo para lembrar nas próximas conversas: uma preferência, um fato sobre o trabalho ou um jeito de fazer. Use quando a pessoa pedir para lembrar, ou quando ela corrigir você de um jeito que vale para sempre. Uma frase curta.',
    parametros: obj({ texto: str('o que lembrar, numa frase') }, ['texto']),
    risco: () => 'baixo',
    titulo: () => 'Guardar na memória',
    async executa(ctx, a) {
      const t = texto(a.texto).trim().slice(0, 500)
      if (!t) throw new Error('nada para guardar')
      const m = ctx.db.criaMemoria({
        workspaceId: ctx.agente.workspaceId,
        agenteId: ctx.agente.id,
        texto: t,
        origem: 'agente',
      })
      ctx.avisa({ tipo: 'memoria', memoria: m })
      ctx.partes.push({ tipo: 'memoria', memoriaId: m.id, texto: m.texto })
      return 'Guardado.'
    },
  },
  {
    nome: 'usar_habilidade',
    grupo: 'memoria',
    nivel: 'ler',
    descricao: 'Lê os passos de uma habilidade salva do time, para seguir à risca.',
    parametros: obj({ nome: str('nome da habilidade, sem a barra') }, ['nome']),
    risco: () => 'baixo',
    titulo: (a) => `Seguir /${nomeDeHabilidade(texto(a.nome))}`,
    async executa(ctx, a) {
      const h = ctx.db.habilidadePorNome(ctx.agente.workspaceId, nomeDeHabilidade(texto(a.nome)))
      if (!h || (h.agenteId && h.agenteId !== ctx.agente.id)) throw new Error('habilidade não encontrada')
      ctx.db.usaHabilidade(h.id)
      return `${h.titulo}\n\n${h.instrucao}`
    },
  },
  {
    nome: 'salvar_habilidade',
    grupo: 'memoria',
    nivel: 'escrever',
    descricao:
      'Salva um jeito de fazer como habilidade do time, para repetir depois com /nome ou numa rotina. Use quando a pessoa ensinar um passo a passo e pedir para guardar.',
    parametros: obj(
      {
        nome: str('nome curto, vira /nome'),
        titulo: str('título legível'),
        instrucao: str('os passos, claros o bastante para outro agente seguir'),
      },
      ['nome', 'titulo', 'instrucao'],
    ),
    risco: () => 'baixo',
    titulo: (a) => `Salvar a habilidade /${nomeDeHabilidade(texto(a.nome))}`,
    async executa(ctx, a) {
      const nome = nomeDeHabilidade(texto(a.nome))
      if (!nome) throw new Error('nome inválido')
      const existe = ctx.db.habilidadePorNome(ctx.agente.workspaceId, nome)
      const h = existe
        ? ctx.db.atualizaHabilidade(existe.id, { titulo: texto(a.titulo), instrucao: texto(a.instrucao) })
        : ctx.db.criaHabilidade({
            workspaceId: ctx.agente.workspaceId,
            nome,
            titulo: texto(a.titulo, nome),
            instrucao: texto(a.instrucao),
            descricao: `Ensinada a ${ctx.agente.nome}`,
          })
      if (h) ctx.avisa({ tipo: 'habilidade', habilidade: h })
      return `Habilidade /${nome} ${existe ? 'atualizada' : 'salva'}.`
    },
  },
  {
    nome: 'ler_wiki',
    grupo: 'wiki',
    nivel: 'ler',
    descricao:
      'Lê a wiki do time. Com pagina, traz o texto dela; com busca, procura nas páginas; sem nada, lista os títulos.',
    parametros: obj({
      pagina: str('endereço da página (slug), como aparece no índice'),
      busca: str('palavras para procurar no título e no texto'),
    }),
    risco: () => 'baixo',
    titulo: (a) =>
      texto(a.pagina)
        ? `Ler a página ${texto(a.pagina)}`
        : texto(a.busca)
          ? `Procurar "${texto(a.busca)}" na wiki`
          : 'Ler a wiki',
    async executa(ctx, a) {
      const ws = ctx.agente.workspaceId
      const slug = nomeDeSlug(texto(a.pagina))
      if (slug) {
        const p = ctx.db.paginaPorSlug(ws, slug)
        if (!p) throw new Error(`a página ${slug} não existe`)
        return `# ${p.titulo}\n\n${p.corpo}`.slice(0, LIMITE)
      }
      const termo = texto(a.busca).trim()
      const ps = termo ? ctx.db.buscaPaginas(ws, termo) : ctx.db.paginas(ws)
      if (!ps.length) return termo ? 'Nada encontrado na wiki.' : 'A wiki está vazia.'
      return ps
        .map((p) => {
          if (!termo) return `- ${p.slug}: ${p.titulo}`
          const i = p.corpo.toLowerCase().indexOf(termo.toLowerCase())
          const trecho = i >= 0 ? p.corpo.slice(Math.max(0, i - 80), i + 160).replace(/\s+/g, ' ') : ''
          return `- ${p.slug}: ${p.titulo}${trecho ? `\n  …${trecho}…` : ''}`
        })
        .join('\n')
    },
  },
  {
    nome: 'escrever_wiki',
    grupo: 'wiki',
    nivel: 'escrever',
    descricao:
      'Cria ou reescreve uma página da wiki do time, em markdown. Para mudar uma página que existe, leia antes com ler_wiki e mande o texto inteiro novo.',
    parametros: obj(
      {
        titulo: str('título da página'),
        corpo: str('o texto inteiro da página, em markdown'),
        pagina: str('endereço (slug) de uma página que existe, para reescrever; vazio cria uma nova'),
      },
      ['titulo', 'corpo'],
    ),
    risco: () => 'baixo',
    titulo: (a) => `Escrever "${texto(a.titulo)}" na wiki`,
    async executa(ctx, a) {
      const ws = ctx.agente.workspaceId
      const titulo = texto(a.titulo).trim().slice(0, 120)
      const corpo = texto(a.corpo).slice(0, 60_000)
      if (!titulo) throw new Error('falta o título')
      const existe = ctx.db.paginaPorSlug(ws, nomeDeSlug(texto(a.pagina)) || nomeDeSlug(titulo))
      const p = existe
        ? ctx.db.atualizaPagina(existe.id, { titulo, corpo, editorTipo: 'agente', editorId: ctx.agente.id })
        : ctx.db.criaPagina({
            workspaceId: ws,
            slug: slugLivre(ctx.db, ws, nomeDeSlug(titulo) || 'pagina'),
            titulo,
            corpo,
            autorTipo: 'agente',
            autorId: ctx.agente.id,
          })
      if (!p) throw new Error('não deu para salvar')
      ctx.avisa({ tipo: 'pagina', pagina: p })
      ctx.partes.push({ tipo: 'pagina', paginaId: p.id, titulo: p.titulo, nova: !existe })
      return `Página ${p.slug} ${existe ? 'atualizada' : 'criada'}.`
    },
  },
)

export const ferramenta = (nome: string) => FERRAMENTAS.find((f) => f.nome === nome)

/** Ferramentas que o agente pode usar, pelo acesso de cada grupo. */
export function disponiveis(acessos: Record<string, Acesso>): Ferramenta[] {
  return FERRAMENTAS.filter((f) => {
    const a = acessos[f.grupo] ?? 'nenhum'
    return a === 'escrever' || (a === 'ler' && f.nivel === 'ler')
  })
}

/** Esta chamada precisa do ok de uma pessoa? */
export function precisaAprovacao(
  f: Ferramenta,
  args: Record<string, unknown>,
  agente: Agente,
  regra: AjustesWorkspace['aprovacoes'],
): boolean {
  if (agente.sempreAprovado.includes(f.nome)) return false
  if (regra === 'nada') return false
  if (regra === 'escrita') return f.nivel === 'escrever'
  return f.risco(args) !== 'baixo'
}

export const pastaDoAgente = (dataDir: string, agenteId: string) => join(dataDir, 'agentes', agenteId)

import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { dirname, extname, join, relative, resolve } from 'node:path'
import type { Banco } from '@broto/db'
import {
  type Acao,
  type Acesso,
  type Agente,
  type Aviso,
  achaSecao,
  ambienteSeguro,
  type CamadasAutonomia,
  type CategoriaAcao,
  categoriaDe,
  completaSecoes,
  confereSensivel,
  cortaNoOrcamento,
  type Execucao,
  type Id,
  linksDe,
  mesmaLembranca,
  type PaginaWiki,
  type Parte,
  type RespostaExec,
  type RespostaPagina,
  type RespostaTela,
  type Risco,
  type Setor,
  secoesDe,
  tipoDe,
  type Workspace,
} from '@broto/tipos'
import { avisoDeEstouro, LIMITES_COMANDO, rodaComLimites } from './comando'
import { htmlParaTexto } from './conteudoDeFora'
import { buscaSegura, type OpcoesRede } from './destinoSeguro'
import { FERRAMENTAS_GESTAO } from './ferramentasGestao'
import type { GanchosGestao } from './gestao'
import type { DefinicaoFerramenta } from './historico'
import type { MaquinasDoMotor, NovoEvento } from './motor'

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
  /** a máquina do agente, quando ele tem uma */
  maquina?: { id: Id; central: MaquinasDoMotor }
  /** o valor de um item do cofre */
  cofre?: (itemId: Id) => Promise<string | null>
  /** a chamada de ferramenta em curso (para ligar uma delegação à resposta que ela espera) */
  chamadaId?: string
  /** aborta quando a execução para ou a ferramenta estoura o tempo: quem roda processo ou rede deve obedecer */
  sinal?: AbortSignal
  /** pede trabalho a outro agente, com ciclo de vida e retorno (o motor cuida) */
  delega?: (p: PedidoDelegacao) => Saida
  /** põe um evento na caixa de entrada de um agente (mandar trabalho sem esperar) */
  recebe?: (d: NovoEvento) => void
  /** a conversa direta entre uma pessoa e um agente, para o resultado ter onde aparecer */
  direta?: (pessoaId: Id, agente: Agente) => Id
  /** o que a gestão faz fora do banco (e-mail de convite, fechar um app, desligar uma máquina) */
  ganchos?: GanchosGestao
  /** limites de tempo e de saída dos comandos (padrão seguro quando falta) */
  comandos?: { segundos: number; maxSaidaKb: number }
  /** busca por similaridade nas lembranças (embedding local); null se desligada ou indisponível */
  /** resolução de nomes, exceções da rede interna e fetch (testes); padrão: DNS do sistema, sem exceção */
  rede?: Omit<OpcoesRede, 'confere'>
  buscaSimilar?: (lembrancas: { id: string; texto: string }[], consulta: string) => Promise<string[] | null>
}

export interface PedidoDelegacao {
  agente: string
  pedido: string
  contexto: string
  /** como a resposta deve voltar */
  formato?: string
  /** o que fica fora do trabalho */
  limites?: string
  esperar: boolean
  prazoMin: number
}

/** O que uma ferramenta devolve: texto, ou texto e uma foto da tela. */
export type Saida = string | { texto: string; imagem?: string; aguarda?: Id; referencias?: string[] }

export interface Ferramenta extends DefinicaoFerramenta {
  grupo: string
  /** ler: precisa de acesso "ler"; escrever: precisa de "escrever" */
  nivel: 'ler' | 'escrever'
  /** risco desta chamada; decide se pede aprovação */
  risco: (args: Record<string, unknown>) => Risco
  /** frase curta para o passo e para a aprovação */
  titulo: (args: Record<string, unknown>) => string
  executa: (ctx: Contexto, args: Record<string, unknown>) => Promise<Saida>
  /** sempre para e pede algo a uma pessoa (não basta aprovar: ela responde no cartão) */
  pedePessoa?: boolean
  /** categoria para a política de autonomia; sem ela, sai do nome e do grupo */
  categoria?: CategoriaAcao
  /**
   * O resultado vem de fora (página, arquivo, API, comando, app): o motor limpa os invisíveis e
   * o entrega num envelope de dado com esta origem (ver conteudoDeFora.ts).
   */
  deFora?: (args: Record<string, unknown>) => string
  /** ferramenta de app: impressão da definição atual (o "liberar sempre" fica preso a ela) */
  impressao?: string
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
    deFora: (a) => `arquivo ${texto(a.caminho)}`,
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
    descricao:
      'Roda um comando de terminal (bash) na sua pasta, com limite de tempo (60 s por padrão) e de saída; passou do limite, o comando é encerrado. Com segredos, as chaves do cofre entram como variáveis de ambiente (você não vê os valores).',
    parametros: obj(
      {
        comando: str('o comando'),
        segredos: {
          type: 'array',
          items: { type: 'string' },
          description: 'nomes de chaves do cofre, como GITHUB_TOKEN',
        },
      },
      ['comando'],
    ),
    risco: () => 'alto',
    titulo: (a) =>
      `Rodar \`${texto(a.comando).slice(0, 80)}\`${Array.isArray(a.segredos) && a.segredos.length ? ` com ${a.segredos.join(', ')}` : ''}`,
    deFora: () => 'saída de comando',
    async executa(ctx, a) {
      // as chaves do cofre viram variáveis; a saída volta com os valores escondidos
      const env: Record<string, string> = {}
      for (const n of Array.isArray(a.segredos) ? a.segredos.map(String) : []) {
        const it = itemDoCofre(ctx, n)
        env[it.tipo === 'chave' ? it.nome : n.toUpperCase().replace(/[^A-Z0-9_]/g, '_')] = await valorDoCofre(
          ctx,
          it.id,
        )
      }
      const esconde = (t: string) =>
        Object.values(env).reduce((x, v) => (v.length >= 4 ? x.split(v).join('••••') : x), t)
      const lim = ctx.comandos ?? LIMITES_COMANDO
      const comando = texto(a.comando)
      const rastro = (
        r: { codigo: number; estouro: 'tempo' | 'saida' | null; ms: number; bytes: number },
        onde: string,
      ) =>
        ctx.db.registra({
          workspaceId: ctx.agente.workspaceId,
          tipo: 'comando.executado',
          atorTipo: 'agente',
          atorId: ctx.agente.id,
          resumo: `${ctx.agente.nome} rodou \`${esconde(comando).slice(0, 80)}\`: ${
            r.estouro ? `encerrado (${r.estouro === 'tempo' ? 'tempo' : 'saída'})` : `saída ${r.codigo}`
          }`,
          dados: {
            execucaoId: ctx.execucao.id,
            comando: esconde(comando).slice(0, 2000),
            segredos: Object.keys(env),
            onde,
            codigo: r.codigo,
            estouro: r.estouro,
            ms: r.ms,
            bytes: r.bytes,
          },
        })
      const mostra = (r: { codigo: number; saida: string; estouro: 'tempo' | 'saida' | null }) => {
        const corpo = esconde(r.saida).slice(0, LIMITE) || '(sem saída)'
        return `${r.estouro ? `${avisoDeEstouro(r.estouro, lim)}\n` : ''}código de saída ${r.codigo}\n${corpo}`
      }
      if (ctx.maquina) {
        const m = ctx.maquina
        if (!m.central.ligada(m.id)) throw new Error('a sua máquina está desligada agora')
        const t0 = Date.now()
        const r = await m.central.pede<RespostaExec>(
          m.id,
          {
            tipo: 'exec',
            agente: ctx.agente.id,
            comando,
            env,
            segundos: lim.segundos,
            maxSaidaKb: lim.maxSaidaKb,
          },
          (lim.segundos + 15) * 1000,
        )
        rastro(
          { codigo: r.codigo, estouro: r.estouro ?? null, ms: Date.now() - t0, bytes: r.saida.length },
          'maquina',
        )
        return mostra({ codigo: r.codigo, saida: r.saida, estouro: r.estouro ?? null })
      }
      await mkdir(ctx.pasta, { recursive: true })
      const r = await rodaComLimites(
        ['sh', '-c', comando],
        {
          cwd: ctx.pasta,
          env: { ...ambienteSeguro(process.env), ...env },
          ...(ctx.sinal ? { sinal: ctx.sinal } : {}),
        },
        lim,
      )
      rastro(r, 'local')
      return mostra(r)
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
    deFora: (a) => `página ${texto(a.url).slice(0, 200)}`,
    async executa(ctx, a) {
      const url = texto(a.url)
      if (!/^https?:\/\//.test(url)) throw new Error('use um endereço http ou https')
      const r = await buscaSegura(
        url,
        {
          signal: ctx.sinal
            ? AbortSignal.any([ctx.sinal, AbortSignal.timeout(20_000)])
            : AbortSignal.timeout(20_000),
          headers: { 'user-agent': 'broto.chat' },
        },
        rede(ctx),
      )
      const corpo = await r.text()
      // só o que uma pessoa veria: sem script, style, comentários nem texto escondido
      const limpo = (r.headers.get('content-type') ?? '').includes('html') ? htmlParaTexto(corpo) : corpo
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
    deFora: (a) => `API ${texto(a.url).slice(0, 200)}`,
    async executa(ctx, a) {
      const metodo = texto(a.metodo, 'POST').toUpperCase()
      if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(metodo)) throw new Error('método inválido')
      const r = await buscaSegura(
        texto(a.url),
        {
          method: metodo,
          headers: { 'content-type': 'application/json' },
          ...(a.corpo ? { body: texto(a.corpo) } : {}),
          signal: ctx.sinal
            ? AbortSignal.any([ctx.sinal, AbortSignal.timeout(20_000)])
            : AbortSignal.timeout(20_000),
        },
        rede(ctx),
      )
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
    nome: 'comentar_tarefa',
    grupo: 'tarefas',
    nivel: 'escrever',
    descricao: 'Deixa um comentário numa tarefa do quadro (pelo número), para quem acompanha.',
    parametros: obj(
      { numero: { type: 'number', description: 'número da tarefa' }, texto: str('o comentário') },
      ['numero', 'texto'],
    ),
    risco: () => 'baixo',
    titulo: (a) => `Comentar na tarefa #${Number(a.numero)}`,
    async executa(ctx, a) {
      const t = ctx.db.tarefas(ctx.agente.workspaceId).find((x) => x.numero === Number(a.numero))
      if (!t) throw new Error(`não há tarefa #${Number(a.numero)}`)
      const x = ctx.db.comentaTarefa(t.id, {
        autorTipo: 'agente',
        autorId: ctx.agente.id,
        texto: texto(a.texto),
      })
      if (x) ctx.avisa({ tipo: 'tarefa', tarefa: x })
      return `Comentei na tarefa #${t.numero}.`
    },
  },
  {
    nome: 'planejar',
    grupo: 'tarefas',
    nivel: 'escrever',
    categoria: 'tarefas',
    descricao:
      'Numa tarefa longa, escreve o plano: itens pequenos e verificáveis, na ordem. Fica salvo na tarefa, e a próxima sessão retoma dele. ' +
      'Um plano já começado não é trocado: use substituir=true só se a pessoa mudou o pedido.',
    parametros: obj(
      {
        itens: { type: 'array', items: { type: 'string' }, description: 'os itens, do primeiro ao último' },
        substituir: { type: 'boolean', description: 'trocar um plano que já existe' },
      },
      ['itens'],
    ),
    risco: () => 'baixo',
    titulo: (a) => `Planejar ${Array.isArray(a.itens) ? a.itens.length : 0} itens`,
    async executa(ctx, a) {
      const t = tarefaDa(ctx)
      const itens = (Array.isArray(a.itens) ? a.itens : [])
        .map((x) => texto(x).trim())
        .filter(Boolean)
        .slice(0, 40)
      if (!itens.length) throw new Error('mande ao menos um item')
      if (t.plano.length && a.substituir !== true)
        throw new Error(
          'esta tarefa já tem plano; siga com marcar_item, ou use substituir=true se o pedido mudou',
        )
      const x = ctx.db.atualizaTarefa(t.id, {
        plano: itens.map((texto, i) => ({
          id: String(i + 1),
          texto: texto.slice(0, 300),
          feito: false,
          verificacao: '',
        })),
      })
      if (x) ctx.avisa({ tipo: 'tarefa', tarefa: x })
      return `Plano salvo com ${itens.length} itens. Trabalhe num item por vez.`
    },
  },
  {
    nome: 'marcar_item',
    grupo: 'tarefas',
    nivel: 'escrever',
    categoria: 'tarefas',
    descricao:
      'Marca um item do plano como feito. Só marque depois de conferir que funciona de verdade (rodou, abriu, o teste passou), e diga como conferiu.',
    parametros: obj(
      {
        numero: { type: 'number', description: 'número do item no plano' },
        verificacao: str('como você conferiu que ficou pronto'),
      },
      ['numero', 'verificacao'],
    ),
    risco: () => 'baixo',
    titulo: (a) => `Concluir o item ${Number(a.numero)}`,
    async executa(ctx, a) {
      const t = tarefaDa(ctx)
      const id = String(Number(a.numero))
      const item = t.plano.find((i) => i.id === id)
      if (!item) throw new Error(`o plano não tem item ${id}`)
      const verificacao = texto(a.verificacao).trim()
      if (verificacao.length < 8) throw new Error('diga como conferiu que o item ficou pronto')
      const plano = t.plano.map((i) =>
        i.id === id ? { ...i, feito: true, verificacao: verificacao.slice(0, 500) } : i,
      )
      const x = ctx.db.atualizaTarefa(t.id, { plano })
      if (x) ctx.avisa({ tipo: 'tarefa', tarefa: x })
      const falta = plano.filter((i) => !i.feito)
      return falta.length
        ? `Feito. Próximo: ${falta[0]?.id}. ${falta[0]?.texto}`
        : 'Feito. Todos os itens do plano estão prontos.'
    },
  },
  {
    nome: 'registrar_progresso',
    grupo: 'tarefas',
    nivel: 'escrever',
    categoria: 'tarefas',
    descricao:
      'Escreve no diário da tarefa o que foi feito e o que vem depois. Faça antes de terminar uma sessão: a próxima começa lendo isto, sem o resto da conversa.',
    parametros: obj({ texto: str('o que ficou feito, o que falta, o que a próxima sessão precisa saber') }, [
      'texto',
    ]),
    risco: () => 'baixo',
    titulo: () => 'Registrar progresso',
    async executa(ctx, a) {
      const t = tarefaDa(ctx)
      const linha = texto(a.texto).trim().slice(0, 1500)
      if (!linha) throw new Error('nada para registrar')
      const x = ctx.db.atualizaTarefa(t.id, { progresso: [...t.progresso, { em: Date.now(), texto: linha }] })
      if (x) ctx.avisa({ tipo: 'tarefa', tarefa: x })
      return 'Registrado.'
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
    nome: 'buscar_na_conversa',
    grupo: 'conversas',
    nivel: 'ler',
    categoria: 'conhecimento',
    descricao:
      'Procura nesta conversa mensagens antigas que contêm as palavras dadas: o que alguém disse, decidiu ou pediu antes.',
    parametros: obj({ palavras: str('palavras que a mensagem deve conter') }, ['palavras']),
    risco: () => 'baixo',
    titulo: (a) => `Procurar "${texto(a.palavras)}" na conversa`,
    async executa(ctx, a) {
      if (!ctx.execucao.conversaId) return 'Este trabalho não está numa conversa.'
      const achadas = ctx.db.buscaNaConversa(ctx.execucao.conversaId, texto(a.palavras))
      if (!achadas.length) return 'Nenhuma mensagem com essas palavras nesta conversa.'
      const nome = (tipo: string, id: Id | null) =>
        (id && (tipo === 'agente' ? ctx.db.agente(id)?.nome : ctx.db.pessoa(id)?.nome)) || '?'
      return achadas
        .map(
          (m) =>
            `${new Date(m.criadoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })} — ${nome(m.autorTipo, m.autorId)}: ${m.texto.slice(0, 600)}`,
        )
        .join('\n')
    },
  },
  {
    nome: 'chamar_agente',
    grupo: 'conversas',
    nivel: 'escrever',
    categoria: 'agentes',
    descricao:
      'Pede trabalho a outro agente do time. Por padrão você espera a resposta dele e continua daqui com ela. ' +
      'Ele não vê o que você viu: diga o objetivo, ponha em contexto os dados, decisões e restrições que importam, ' +
      'diga o formato da resposta e o que fica fora do trabalho dele. Dimensione: o que você resolve em poucos passos, ' +
      'faça você; um assunto, um agente; partes independentes, vários agentes chamados na mesma volta. ' +
      'Resultado longo: peça que ele entregue um arquivo e devolva só o resumo e o nome. ' +
      'Use esperar=false só para avisos que não precisam de retorno.',
    parametros: obj(
      {
        agente: str('nome do agente'),
        pedido: str('o que ele deve fazer e o que você espera receber de volta'),
        contexto: str('o que ele precisa saber para fazer sem perguntar'),
        formato: str(
          'como a resposta deve voltar (ex.: lista de 5 itens com link; tabela; sim/não e o porquê)',
        ),
        limites: str('o que ele não deve fazer ou até onde ir (ex.: só ler, não mandar nada para fora)'),
        esperar: { type: 'boolean', description: 'esperar a resposta para continuar (padrão: sim)' },
        prazo_minutos: { type: 'number', description: 'quanto esperar antes de desistir (padrão 30)' },
      },
      ['agente', 'pedido'],
    ),
    risco: () => 'baixo',
    titulo: (a) => `Pedir a ${texto(a.agente)}`,
    async executa(ctx, a) {
      if (!ctx.delega) throw new Error('não dá para chamar outro agente daqui')
      return ctx.delega({
        agente: texto(a.agente),
        pedido: texto(a.pedido),
        contexto: texto(a.contexto),
        formato: texto(a.formato),
        limites: texto(a.limites),
        esperar: a.esperar !== false,
        prazoMin: typeof a.prazo_minutos === 'number' ? a.prazo_minutos : 30,
      })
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
      // curadoria na escrita: o que já está guardado não vira uma segunda linha
      const ja = ctx.db.memorias(ctx.agente.id).find((m) => mesmaLembranca(m.texto, t))
      if (ja) {
        if (t.length > ja.texto.length) {
          const m = ctx.db.atualizaMemoria(ja.id, { texto: t })
          if (m) ctx.avisa({ tipo: 'memoria', memoria: m })
          return 'Já sabia disso; atualizei com o texto novo.'
        }
        return 'Já estava guardado.'
      }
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
    nome: 'buscar_memoria',
    grupo: 'memoria',
    nivel: 'ler',
    descricao:
      'Procura na sua memória lembranças que não estão no topo (as mais antigas). Use antes de agir num assunto em que você pode ter uma regra guardada.',
    parametros: obj({ busca: str('palavras do assunto') }, ['busca']),
    risco: () => 'baixo',
    titulo: (a) => `Buscar na memória: ${texto(a.busca)}`,
    async executa(ctx, a) {
      const termos = normaliza(texto(a.busca))
        .split(' ')
        .filter((x) => x.length > 2)
      if (!termos.length) throw new Error('diga o que buscar')
      const todas = ctx.db.memorias(ctx.agente.id, 'ativa')
      // similaridade local primeiro; sem modelo local (ou com erro), cai na busca por palavras
      const ids = (await ctx.buscaSimilar?.(todas, texto(a.busca))) ?? null
      if (ids?.length) {
        const porId = new Map(todas.map((m) => [m.id, m]))
        return ids.map((id) => `- ${porId.get(id)?.texto}`).join('\n')
      }
      const achadas = todas
        .map((m) => ({ m, n: termos.filter((t) => normaliza(m.texto).includes(t)).length }))
        .filter((x) => x.n > 0)
        .sort((x, y) => y.n - x.n)
        .slice(0, 12)
      if (!achadas.length) return 'Nada na memória sobre isso.'
      return achadas.map((x) => `- ${x.m.texto}`).join('\n')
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
      const existe = ctx.db.habilidadePorNome(ctx.agente.workspaceId, nome, true)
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
    nome: 'buscar_cerebro',
    grupo: 'wiki',
    nivel: 'ler',
    descricao:
      'Busca no cérebro do time (regras, processos, decisões, como fazer). Devolve as notas mais relevantes com o resumo e um trecho. Busque antes de perguntar algo que o time pode ter registrado.',
    parametros: obj(
      {
        consulta: str('palavras do assunto, como "aprovação de pedido" ou "deploy produção"'),
        tipo: str('opcional: só um tipo de nota (o id que aparece no índice)'),
      },
      ['consulta'],
    ),
    risco: () => 'baixo',
    titulo: (a) => `Buscar "${texto(a.consulta)}" no cérebro`,
    async executa(ctx, a) {
      const ws = ctx.db.workspace(ctx.agente.workspaceId)
      if (!ws) throw new Error('workspace sumiu')
      const tipo = texto(a.tipo).trim()
      const achados = ctx.db
        .buscaCerebro(ws.id, texto(a.consulta), { ...(tipo ? { tipo } : {}), limite: 12 })
        .filter((x) => visivel(x.nota, ctx.agente))
        .slice(0, 6)
      if (!achados.length)
        return 'Nada no cérebro sobre isso. Se você descobrir e for algo que vale para o time, registre com escrever_nota.'
      const linhas = achados.map(({ nota: n, trecho }) => {
        const t = tipoDe(ws.ajustes.cerebro, n.tipo)
        return `- ${n.slug} [${t.id}] ${n.titulo}${n.resumo ? ` — ${n.resumo}` : ''}${trecho ? `\n  ${trecho}` : ''}`
      })
      const { texto: saida, cortou } = cortaNoOrcamento(
        linhas.join('\n'),
        Math.min(2400, ws.ajustes.cerebro.orcamento),
      )
      return `${saida}${cortou ? '\n(mais resultados cortados; refine a busca)' : ''}\nLeia uma com ler_nota (de preferência só a seção que interessa).`
    },
  },
  {
    nome: 'ler_nota',
    grupo: 'wiki',
    nivel: 'ler',
    descricao:
      'Lê uma nota do cérebro. Com secao, traz só aquela parte (mais barato). Nota longa vem com o sumário das seções para você pedir a que precisa.',
    parametros: obj(
      {
        nota: str('endereço da nota (slug), como aparece na busca ou no índice'),
        secao: str('opcional: o título (ou parte) de uma seção, como "Passo a passo"'),
      },
      ['nota'],
    ),
    risco: () => 'baixo',
    titulo: (a) => `Ler ${texto(a.nota)}${texto(a.secao) ? ` › ${texto(a.secao)}` : ''}`,
    async executa(ctx, a) {
      const ws = ctx.db.workspace(ctx.agente.workspaceId)
      if (!ws) throw new Error('workspace sumiu')
      const n = ctx.db.paginaPorSlug(ws.id, nomeDeSlug(texto(a.nota)))
      if (!n || n.estado === 'arquivada' || !visivel(n, ctx.agente))
        throw new Error(`a nota ${texto(a.nota)} não existe`)
      const t = tipoDe(ws.ajustes.cerebro, n.tipo)
      const cab = `# ${n.titulo} [${t.nome}]${n.estado === 'sugerida' ? ' (sugestão, ainda não aprovada)' : ''}${n.resumo ? `\n${n.resumo}` : ''}`
      const orc = ws.ajustes.cerebro.orcamento
      const pedida = texto(a.secao).trim()
      if (pedida) {
        const s = achaSecao(n.corpo, pedida)
        if (!s)
          return `${cab}\nNão há seção "${pedida}". Seções: ${secoesDe(n.corpo)
            .map((x) => x.titulo)
            .join(' · ')}`
        const { texto: c, cortou } = cortaNoOrcamento(s.texto || '(vazia)', orc)
        return `${cab}\n\n## ${s.titulo}\n${c}${cortou ? '\n(cortado no limite)' : ''}`
      }
      const ligacoes = linksDe(n.corpo)
      const { texto: c, cortou } = cortaNoOrcamento(n.corpo, orc)
      const sumario = cortou
        ? `\n(cortado no limite; peça uma seção: ${secoesDe(n.corpo)
            .map((x) => x.titulo)
            .join(' · ')})`
        : ''
      return `${cab}\n\n${c}${sumario}${ligacoes.length ? `\n\nLigações: ${ligacoes.join(', ')}` : ''}`
    },
  },
  {
    nome: 'escrever_nota',
    grupo: 'wiki',
    nivel: 'escrever',
    descricao:
      'Registra no cérebro algo que vale para o time: uma regra, um processo, uma decisão, um problema resolvido. Use o tipo certo e as seções dele; o resumo é uma linha. Para mudar uma nota, leia antes e mande o corpo inteiro novo. Nunca escreva senhas, chaves, documentos ou dados pessoais.',
    parametros: obj(
      {
        tipo: str('id do tipo de nota, como aparece no índice do cérebro'),
        titulo: str('título curto'),
        resumo: str('uma linha: o que a nota diz, para quem só ler a busca'),
        corpo: str(
          'o texto em markdown, com as seções do tipo em títulos ##; ligue outras notas com [[endereço]]',
        ),
        nota: str('opcional: endereço de uma nota que existe, para atualizar'),
        motivo: str('por que registrar (aparece para quem revisa)'),
      },
      ['tipo', 'titulo', 'resumo', 'corpo'],
    ),
    risco: () => 'baixo',
    titulo: (a) => `Registrar "${texto(a.titulo)}" no cérebro`,
    async executa(ctx, a) {
      const ws = ctx.db.workspace(ctx.agente.workspaceId)
      if (!ws) throw new Error('workspace sumiu')
      const regras = ws.ajustes.cerebro
      const titulo = texto(a.titulo).trim().slice(0, 120)
      const resumo = texto(a.resumo).trim().replace(/\s+/g, ' ').slice(0, 200)
      if (!titulo || !resumo) throw new Error('falta o título ou o resumo')
      const existe = texto(a.nota) ? ctx.db.paginaPorSlug(ws.id, nomeDeSlug(texto(a.nota))) : null
      if (texto(a.nota) && !existe)
        throw new Error(`a nota ${texto(a.nota)} não existe; deixe nota vazio para criar`)
      const t = regras.tipos.find((x) => x.id === (texto(a.tipo).trim() || existe?.tipo))
      if (!t)
        throw new Error(
          `não existe o tipo ${texto(a.tipo)}; os tipos são: ${regras.tipos.map((x) => x.id).join(', ')}`,
        )
      if (t.escrita === 'pessoas')
        throw new Error(`notas do tipo ${t.nome} só pessoas escrevem; sugira na conversa o que mudar`)
      const corpo = completaSecoes(texto(a.corpo).slice(0, 40_000), t)
      const sensivel = confereSensivel(`${titulo}\n${resumo}\n${corpo}`, regras.nuncaGuardar)
      if (sensivel.length)
        throw new Error(
          `não guardei: ${sensivel.join('; ')}. Tire essa parte e tente de novo, ou não registre.`,
        )
      const motivo = texto(a.motivo).trim().slice(0, 300)
      const revisa = t.escrita === 'revisao'
      let n: PaginaWiki | null
      if (existe) {
        n =
          revisa && existe.estado === 'ativa'
            ? ctx.db.atualizaPagina(existe.id, {
                proposta: { titulo, resumo, corpo, motivo, agenteId: ctx.agente.id, em: Date.now() },
                editorTipo: existe.editorTipo,
                editorId: existe.editorId,
                revisadaEm: existe.revisadaEm,
              })
            : ctx.db.atualizaPagina(existe.id, {
                titulo,
                resumo,
                corpo,
                tipo: t.id,
                editorTipo: 'agente',
                editorId: ctx.agente.id,
              })
      } else {
        n = ctx.db.criaPagina({
          workspaceId: ws.id,
          slug: slugLivre(ctx.db, ws.id, nomeDeSlug(titulo) || 'nota'),
          titulo,
          resumo,
          corpo,
          tipo: t.id,
          setorId: ctx.agente.setorId,
          estado: revisa ? 'sugerida' : 'ativa',
          autorTipo: 'agente',
          autorId: ctx.agente.id,
        })
      }
      if (!n) throw new Error('não deu para salvar')
      ctx.db.registra({
        workspaceId: ws.id,
        tipo: revisa ? 'cerebro.sugerido' : existe ? 'cerebro.alterado' : 'cerebro.criado',
        atorTipo: 'agente',
        atorId: ctx.agente.id,
        resumo: `${revisa ? 'Sugeriu' : existe ? 'Atualizou' : 'Registrou'} "${titulo}" no cérebro`,
        dados: { paginaId: n.id, motivo },
      })
      ctx.avisa({ tipo: 'pagina', pagina: n })
      ctx.partes.push({ tipo: 'pagina', paginaId: n.id, titulo: n.titulo, nova: !existe })
      return revisa
        ? `Sugestão registrada em ${n.slug}; uma pessoa do time revisa antes de valer.`
        : `Nota ${n.slug} ${existe ? 'atualizada' : 'criada'}.`
    },
  },
)

/** As notas de um setor só aparecem para os agentes dele. */
const visivel = (n: PaginaWiki, a: Agente) => !n.setorId || n.setorId === a.setorId

export const ferramenta = (nome: string) => FERRAMENTAS.find((f) => f.nome === nome)

/** Ferramentas que o agente pode usar, pelo acesso de cada grupo. */
// ---- computador: a tela, o mouse, o teclado e o navegador da máquina do agente

/** A conversa que manda a ação de tela, para a máquina anotar quem usou (só aviso). */
const conv = (ctx: Contexto) => (ctx.execucao.conversaId ? { conversa: ctx.execucao.conversaId } : {})

/** A máquina do agente, ligada e livre (ninguém assumiu a tela). */
function maquinaLivre(ctx: Contexto) {
  const m = ctx.maquina
  if (!m) throw new Error('você não tem uma máquina; peça para ligarem uma no seu perfil')
  if (!m.central.ligada(m.id)) throw new Error('a sua máquina está desligada agora')
  const quem = m.central.assumidaPor(m.id, ctx.agente.id)
  if (quem) {
    const nome = ctx.db.pessoa(quem)?.nome ?? 'uma pessoa'
    throw new Error(`${nome} assumiu a sua tela agora. Espere ${nome} devolver, ou siga só com comandos.`)
  }
  return m
}

/** Uma foto da tela, para o modelo ver o resultado do que fez. */
async function foto(ctx: Contexto, texto: string): Promise<Saida> {
  const m = maquinaLivre(ctx)
  await Bun.sleep(400)
  const t = await m.central.pede<RespostaTela>(
    m.id,
    { tipo: 'tela', agente: ctx.agente.id, ...conv(ctx) },
    30_000,
  )
  return { texto: `${texto} Tela de ${t.largura}×${t.altura}.`, imagem: t.png }
}

const num = (descricao: string) => ({ type: 'number', description: descricao })

/** As ferramentas que só existem para quem tem máquina. */
export const DA_MAQUINA = new Set([
  'tela_ver',
  'tela_clicar',
  'tela_digitar',
  'tela_tecla',
  'tela_rolar',
  'navegador_abrir',
  'cofre_digitar',
  'navegador_ler',
  'navegador_clicar',
  'navegador_preencher',
])

FERRAMENTAS.push(
  {
    nome: 'tela_ver',
    grupo: 'computador',
    nivel: 'ler',
    descricao:
      'Tira uma foto da tela do seu computador (1280×800). Use antes de clicar, para saber onde estão as coisas.',
    parametros: obj({}),
    risco: () => 'baixo',
    titulo: () => 'Olhar a tela',
    executa: (ctx) => foto(ctx, 'Esta é a sua tela agora.'),
  },
  {
    nome: 'tela_clicar',
    grupo: 'computador',
    nivel: 'escrever',
    descricao:
      'Clica num ponto da tela (em pixels, a partir do canto de cima à esquerda) e devolve a tela depois.',
    parametros: obj(
      {
        x: num('posição horizontal, de 0 a 1279'),
        y: num('posição vertical, de 0 a 799'),
        botao: { type: 'string', enum: ['esquerdo', 'direito'], description: 'padrão: esquerdo' },
        duplo: { type: 'boolean', description: 'clique duplo' },
      },
      ['x', 'y'],
    ),
    risco: () => 'baixo',
    titulo: (a) => `Clicar em ${Math.round(Number(a.x))}, ${Math.round(Number(a.y))}`,
    async executa(ctx, a) {
      const m = maquinaLivre(ctx)
      const acao = a.duplo ? 'duplo' : a.botao === 'direito' ? 'direito' : 'clicar'
      await m.central.pede(m.id, {
        tipo: 'mouse',
        agente: ctx.agente.id,
        ...conv(ctx),
        acao,
        x: Number(a.x),
        y: Number(a.y),
      })
      return foto(ctx, 'Cliquei.')
    },
  },
  {
    nome: 'tela_digitar',
    grupo: 'computador',
    nivel: 'escrever',
    descricao: 'Digita um texto onde o cursor está. Para senhas e chaves, use cofre_digitar.',
    parametros: obj({ texto: str('o texto') }, ['texto']),
    risco: () => 'baixo',
    titulo: (a) => `Digitar "${texto(a.texto).slice(0, 40)}"`,
    async executa(ctx, a) {
      const m = maquinaLivre(ctx)
      await m.central.pede(m.id, {
        tipo: 'teclado',
        agente: ctx.agente.id,
        ...conv(ctx),
        texto: texto(a.texto),
      })
      return foto(ctx, 'Digitei.')
    },
  },
  {
    nome: 'tela_tecla',
    grupo: 'computador',
    nivel: 'escrever',
    descricao:
      'Aperta teclas ou atalhos, separados por espaço, no formato do xdotool: Return, Tab, Escape, BackSpace, ctrl+l, ctrl+a, alt+F4.',
    parametros: obj({ teclas: str('as teclas, como "ctrl+l" ou "Return"') }, ['teclas']),
    risco: () => 'baixo',
    titulo: (a) => `Apertar ${texto(a.teclas)}`,
    async executa(ctx, a) {
      const m = maquinaLivre(ctx)
      await m.central.pede(m.id, {
        tipo: 'teclado',
        agente: ctx.agente.id,
        ...conv(ctx),
        teclas: texto(a.teclas),
      })
      return foto(ctx, 'Apertei.')
    },
  },
  {
    nome: 'tela_rolar',
    grupo: 'computador',
    nivel: 'escrever',
    descricao: 'Rola a tela (ou o que estiver sob o ponto x, y) para cima ou para baixo.',
    parametros: obj(
      {
        direcao: { type: 'string', enum: ['cima', 'baixo'] },
        quantidade: num('quanto rolar, de 1 a 30 (padrão 5)'),
        x: num('opcional: onde rolar'),
        y: num('opcional: onde rolar'),
      },
      ['direcao'],
    ),
    risco: () => 'baixo',
    titulo: (a) => `Rolar para ${texto(a.direcao, 'baixo')}`,
    async executa(ctx, a) {
      const m = maquinaLivre(ctx)
      await m.central.pede(m.id, {
        tipo: 'mouse',
        agente: ctx.agente.id,
        ...conv(ctx),
        acao: 'rolar',
        direcao: a.direcao === 'cima' ? 'cima' : 'baixo',
        quantidade: Number(a.quantidade ?? 5),
        ...(a.x !== undefined && a.y !== undefined ? { x: Number(a.x), y: Number(a.y) } : {}),
      })
      return foto(ctx, 'Rolei.')
    },
  },
  {
    nome: 'navegador_abrir',
    grupo: 'computador',
    nivel: 'escrever',
    descricao:
      'Abre um endereço no seu navegador (na sua tela, com os logins que você já fez nele) e devolve a tela. Use para sites que precisam de login ou de cliques; para só ler uma página pública, abrir_pagina é mais rápido.',
    parametros: obj({ url: str('endereço completo, com https://') }, ['url']),
    risco: () => 'baixo',
    titulo: (a) =>
      `Abrir ${texto(a.url)
        .replace(/^https?:\/\//, '')
        .slice(0, 60)} no navegador`,
    async executa(ctx, a) {
      const m = maquinaLivre(ctx)
      const url = texto(a.url)
      if (!/^https?:\/\//.test(url)) throw new Error('o endereço precisa começar com http:// ou https://')
      confereSite(ctx, url)
      await m.central.pede(m.id, { tipo: 'navegador', agente: ctx.agente.id, ...conv(ctx), url }, 60_000)
      return foto(ctx, `Abri ${url}.`)
    },
  },
  {
    nome: 'navegador_ler',
    grupo: 'computador',
    nivel: 'ler',
    descricao:
      'Lê a página aberta no seu navegador por dentro: endereço, título, texto, links e campos (com os nomes que servem para navegador_clicar e navegador_preencher). Mais preciso que a foto para ler.',
    parametros: obj({}),
    risco: () => 'baixo',
    titulo: () => 'Ler a página aberta',
    deFora: () => 'página aberta no navegador',
    async executa(ctx) {
      const r = await naPagina(ctx, { acao: 'ler' })
      return descrevePagina(r.pagina, 12_000)
    },
  },
  {
    nome: 'navegador_clicar',
    grupo: 'computador',
    nivel: 'escrever',
    descricao:
      'Clica num link ou botão da página aberta pelo texto dele ("Entrar", "Próxima página") ou por um seletor CSS. Devolve a tela e o texto da página depois.',
    parametros: obj({ alvo: str('o texto do botão ou link, ou um seletor CSS') }, ['alvo']),
    risco: () => 'baixo',
    titulo: (a) => `Clicar em "${texto(a.alvo).slice(0, 40)}"`,
    deFora: () => 'página aberta no navegador',
    async executa(ctx, a) {
      const r = await naPagina(ctx, { acao: 'clicar', alvo: texto(a.alvo) })
      return comFoto(ctx, `${r.feito}\n\n${descrevePagina(r.pagina, 3000)}`)
    },
  },
  {
    nome: 'navegador_preencher',
    grupo: 'computador',
    nivel: 'escrever',
    descricao:
      'Preenche um campo da página aberta, achado pelo rótulo, pelo placeholder, pelo nome ou por um seletor CSS. Com enviar, envia o formulário. Nunca use para senhas: para isso há cofre_digitar.',
    parametros: obj(
      {
        alvo: str('rótulo, placeholder, nome do campo ou seletor CSS'),
        texto: str('o que escrever'),
        enviar: { type: 'boolean', description: 'enviar o formulário depois' },
      },
      ['alvo', 'texto'],
    ),
    risco: () => 'baixo',
    titulo: (a) => `Preencher "${texto(a.alvo).slice(0, 30)}"${a.enviar ? ' e enviar' : ''}`,
    deFora: () => 'página aberta no navegador',
    async executa(ctx, a) {
      const r = await naPagina(ctx, {
        acao: 'preencher',
        alvo: texto(a.alvo),
        texto: texto(a.texto),
        enviar: Boolean(a.enviar),
      })
      return comFoto(ctx, `${r.feito}\n\n${descrevePagina(r.pagina, 3000)}`)
    },
  },
)

type AcaoPagina =
  | { acao: 'ler' }
  | { acao: 'clicar'; alvo: string }
  | { acao: 'preencher'; alvo: string; texto: string; enviar?: boolean }

async function naPagina(ctx: Contexto, a: AcaoPagina) {
  const m = maquinaLivre(ctx)
  return m.central.pede<RespostaPagina>(
    m.id,
    { tipo: 'pagina', agente: ctx.agente.id, ...conv(ctx), ...a },
    30_000,
  )
}

/** A página em texto para o modelo: o essencial primeiro, o texto cortado no limite. */
export function descrevePagina(p: RespostaPagina['pagina'], limite: number) {
  const links = p.links
    .filter((l) => l.texto)
    .slice(0, 40)
    .map((l) => `- ${l.texto} → ${l.href}`)
    .join('\n')
  const campos = p.campos
    .slice(0, 40)
    .map((c) => `- ${c.tipo}${c.nome ? ` (${c.nome})` : ''}: ${c.rotulo || 'sem rótulo'}`)
    .join('\n')
  return [
    `${p.titulo || 'Sem título'} · ${p.url}`,
    p.texto.length > limite ? `${p.texto.slice(0, limite)}\n[… cortado]` : p.texto,
    links && `Links:\n${links}`,
    campos && `Campos e botões:\n${campos}`,
  ]
    .filter(Boolean)
    .join('\n\n')
}

/** Texto e uma foto da tela; se a foto falhar, só o texto. */
async function comFoto(ctx: Contexto, t: string): Promise<Saida> {
  try {
    const f = await foto(ctx, '')
    return typeof f === 'string' ? t : { texto: t, ...(f.imagem ? { imagem: f.imagem } : {}) }
  } catch {
    return t
  }
}

// ---- sites: o agente só abre os domínios liberados (se a pessoa restringiu)

/** O domínio está na lista do agente (o próprio ou um subdomínio dele)? */
export function siteLiberado(sites: string[] | null, url: string) {
  if (!sites) return true
  let host = ''
  try {
    host = new URL(url).hostname.toLowerCase()
  } catch {
    return false
  }
  return sites.some((d) => {
    const x = d
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/.*$/, '')
      .replace(/:\d+$/, '')
      .replace(/^\*\./, '')
    return x !== '' && (host === x || host.endsWith(`.${x}`))
  })
}

/**
 * Rede do agente (#527): cada salto passa pela lista de sites e pela conferência de destino.
 * Um host interno escrito na lista de sites do agente (ex.: localhost:11434) vale como exceção
 * explícita; a lista vazia ou nula nunca libera a rede interna.
 */
function rede(ctx: Contexto): OpcoesRede {
  const doAgente = (ctx.agente.sitesLiberados ?? []).map((d) =>
    d
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/.*$/, ''),
  )
  return {
    ...ctx.rede,
    excecoes: [...(ctx.rede?.excecoes ?? []), ...doAgente.filter(Boolean)],
    confere: (u) => confereSite(ctx, u),
  }
}

function confereSite(ctx: Contexto, url: string) {
  if (!siteLiberado(ctx.agente.sitesLiberados, url))
    throw new Error(
      `este site não está na sua lista de sites liberados (${(ctx.agente.sitesLiberados ?? []).join(', ') || 'nenhum'}); peça a uma pessoa para liberar`,
    )
}

// ---- cofre: logins e chaves que o agente usa sem nunca ver

/** O item do cofre que este agente pode usar, pelo nome. */
function itemDoCofre(ctx: Contexto, nome: string) {
  const it = ctx.db.itemCofrePorNome(ctx.agente.workspaceId, nome)
  if (!it) throw new Error(`não há "${nome}" no cofre`)
  if (it.agentes && !it.agentes.includes(ctx.agente.id))
    throw new Error(`você não tem permissão para usar "${nome}"`)
  if (it.expiraEm && it.expiraEm < Date.now())
    throw new Error(`"${nome}" venceu; peça a uma pessoa para trocar o valor no cofre`)
  return it
}

async function valorDoCofre(ctx: Contexto, id: Id) {
  const v = await ctx.cofre?.(id)
  if (!v) throw new Error('o cofre não está disponível neste servidor')
  // o histórico do item guarda quem usou (uma linha por hora, para não encher a auditoria)
  const it = ctx.db.itemCofre(id)
  if (it && (!it.usadoEm || it.usadoEm < Date.now() - 3_600_000))
    ctx.db.registra({
      workspaceId: ctx.agente.workspaceId,
      tipo: 'cofre.usado',
      atorTipo: 'agente',
      atorId: ctx.agente.id,
      resumo: `Usou ${it.nome}`,
      dados: { itemId: id },
    })
  ctx.db.marcaUsoCofre(id)
  return v
}

FERRAMENTAS.push(
  {
    nome: 'cofre_listar',
    grupo: 'cofre',
    nivel: 'ler',
    descricao:
      'Lista os logins e chaves do cofre que você pode usar (só os nomes; os valores você nunca vê).',
    parametros: obj({}),
    risco: () => 'baixo',
    titulo: () => 'Ver o que há no cofre',
    async executa(ctx) {
      const itens = ctx.db
        .cofre(ctx.agente.workspaceId)
        .filter((i) => !i.agentes || i.agentes.includes(ctx.agente.id))
        .filter((i) => !i.expiraEm || i.expiraEm > Date.now())
      if (!itens.length) return 'O cofre está vazio para você.'
      return itens
        .map((i) =>
          i.tipo === 'login'
            ? `- login "${i.nome}": ${i.site}, usuário ${i.usuario}`
            : `- chave ${i.nome}${i.descricao ? `: ${i.descricao}` : ''} (use em rodar_comando com segredos: ["${i.nome}"])`,
        )
        .join('\n')
    },
  },
  {
    nome: 'cofre_digitar',
    grupo: 'cofre',
    nivel: 'escrever',
    descricao:
      'Digita, na sua tela, o usuário ou a senha de um login do cofre (ou o valor de uma chave) onde o cursor está. Você não vê o valor. Clique no campo antes.',
    parametros: obj(
      {
        nome: str('nome do item no cofre'),
        campo: { type: 'string', enum: ['usuario', 'senha'], description: 'o que digitar (chaves: senha)' },
      },
      ['nome', 'campo'],
    ),
    risco: () => 'medio',
    titulo: (a) => `Digitar ${a.campo === 'usuario' ? 'o usuário' : 'a senha'} de "${texto(a.nome)}"`,
    async executa(ctx, a) {
      const m = maquinaLivre(ctx)
      const it = itemDoCofre(ctx, texto(a.nome))
      const valor = a.campo === 'usuario' && it.tipo === 'login' ? it.usuario : await valorDoCofre(ctx, it.id)
      await m.central.pede(m.id, { tipo: 'teclado', agente: ctx.agente.id, ...conv(ctx), texto: valor })
      return foto(ctx, `Digitei ${a.campo === 'usuario' ? 'o usuário' : 'a senha'} de "${it.nome}".`)
    },
  },
)

FERRAMENTAS.push({
  nome: 'cofre_pedir',
  grupo: 'cofre',
  nivel: 'ler',
  pedePessoa: true,
  descricao:
    'Pede a uma pessoa um login ou uma chave que ainda não está no cofre (veja antes com cofre_listar). Ela digita num cartão da conversa, o valor vai direto para o cofre e você nunca o vê. Depois use com cofre_digitar ou nos segredos de rodar_comando.',
  parametros: obj(
    {
      tipo: {
        type: 'string',
        enum: ['login', 'chave'],
        description: 'login (usuário e senha de um site) ou chave',
      },
      nome: str('para chaves, em maiúsculas como GITHUB_TOKEN; para logins, um nome como "Painel da Stripe"'),
      site: str('login: endereço do site'),
      motivo: str('por que você precisa, em uma frase, para a pessoa decidir'),
    },
    ['tipo', 'nome', 'motivo'],
  ),
  risco: () => 'medio',
  titulo: (a) => `Pedir ${a.tipo === 'login' ? 'o login' : 'a chave'} "${texto(a.nome)}"`,
  async executa(ctx, a) {
    const it = ctx.db.itemCofrePorNome(ctx.agente.workspaceId, texto(a.nome))
    if (!it) throw new Error('a pessoa não guardou nada com esse nome')
    return it.tipo === 'login'
      ? `Guardado no cofre: login "${it.nome}" (usuário ${it.usuario || 'sem usuário'}). Para entrar, clique no campo e use cofre_digitar.`
      : `Guardada no cofre: ${it.nome}. Use em rodar_comando com segredos: ["${it.nome}"], ou cofre_digitar.`
  },
})

// as do braço direito (gestão do time) ficam num arquivo à parte
FERRAMENTAS.push(...FERRAMENTAS_GESTAO)

export function disponiveis(acessos: Record<string, Acesso>): Ferramenta[] {
  return FERRAMENTAS.filter((f) => {
    const a = acessos[f.grupo] ?? 'nenhum'
    return a === 'escrever' || (a === 'ler' && f.nivel === 'ler')
  })
}

/** A ação como a política de autonomia enxerga. */
export const acaoDe = (f: Ferramenta, args: Record<string, unknown>): Acao => ({
  ferramenta: f.nome,
  categoria: f.categoria ?? categoriaDe({ nome: f.nome, grupo: f.grupo, doApp: f.grupo.startsWith('app') }),
  risco: f.risco(args),
  nivel: f.nivel,
  ...(f.pedePessoa ? { pedePessoa: true } : {}),
})

/**
 * "Liberar sempre" de ferramenta de app guarda `nome@impressão` (ADR 0047): só vale enquanto a
 * definição atual tem a mesma impressão. Sem impressão (registro antigo) ou com outra, cai.
 */
export function sempreValido(lista: string[], kit: Ferramenta[]): string[] {
  const apps = new Map(kit.filter((f) => f.impressao).map((f) => [f.nome, f.impressao]))
  return lista.flatMap((e) => {
    const i = e.indexOf('@')
    if (i < 0) return apps.has(e) ? [] : [e]
    const nome = e.slice(0, i)
    return apps.get(nome) === e.slice(i + 1) ? [nome] : []
  })
}

/** As camadas de autonomia de um agente: workspace, setor dele e o próprio agente. */
export function camadasDe(
  agente: Agente,
  ws: Workspace,
  setor: Setor | null,
  kit: Ferramenta[] = [],
): CamadasAutonomia {
  return {
    workspace: ws.ajustes.autonomia,
    setor: setor ? { nome: setor.nome, politica: setor.autonomia } : null,
    agente: {
      nome: agente.nome,
      politica: agente.autonomia,
      sempreAprovado: sempreValido(agente.sempreAprovado, kit),
    },
  }
}

export const pastaDoAgente = (dataDir: string, agenteId: string) => join(dataDir, 'agentes', agenteId)

const normaliza = (t: string) =>
  t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/** A tarefa da execução atual; as ferramentas de plano só valem dentro de uma tarefa. */
function tarefaDa(ctx: Contexto) {
  const t = ctx.execucao.tarefaId ? ctx.db.tarefa(ctx.execucao.tarefaId) : null
  if (!t) throw new Error('isto só vale dentro de uma tarefa do quadro')
  return t
}

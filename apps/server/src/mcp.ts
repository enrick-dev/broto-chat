/**
 * O broto.chat como servidor MCP (Model Context Protocol, transporte HTTP sem sessão), em dois
 * usos:
 *
 * - a ponte de uma execução: o Claude Code de um agente usa as ferramentas do broto (criar
 *   agentes, tarefas, memória, mandar trabalho…) com as mesmas regras de autonomia;
 * - o conector de uma pessoa: o Claude (no claude.ai, no Claude Code ou no app de computador do
 *   Claude) entra no broto.chat como essa pessoa, com um token pessoal, e conversa com os agentes,
 *   lê as conversas, decide aprovações e propostas. Cada pedido passa pela própria API, com as
 *   permissões da pessoa: o conector nunca pode mais do que ela na tela.
 */
import type { Context } from 'hono'

export interface FerramentaMcp {
  nome: string
  descricao: string
  parametros: Record<string, unknown>
}

export interface CatalogoMcp {
  nome: string
  instrucoes: string
  ferramentas: FerramentaMcp[]
  chama: (
    nome: string,
    args: Record<string, unknown>,
  ) => Promise<{ texto: string; imagem?: string; erro?: boolean }>
}

interface Pedido {
  jsonrpc: '2.0'
  id?: string | number | null
  method: string
  params?: Record<string, unknown>
}

const VERSOES = ['2025-06-18', '2025-03-26', '2024-11-05']

async function um(p: Pedido, cat: CatalogoMcp) {
  const ok = (result: unknown) => ({ jsonrpc: '2.0', id: p.id ?? null, result })
  const erro = (code: number, message: string) => ({
    jsonrpc: '2.0',
    id: p.id ?? null,
    error: { code, message },
  })
  switch (p.method) {
    case 'initialize': {
      const pedida = String(p.params?.protocolVersion ?? '')
      return ok({
        protocolVersion: VERSOES.includes(pedida) ? pedida : VERSOES[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: cat.nome, version: '0.2.0' },
        instructions: cat.instrucoes,
      })
    }
    case 'ping':
      return ok({})
    case 'tools/list':
      return ok({
        tools: cat.ferramentas.map((f) => ({
          name: f.nome,
          description: f.descricao,
          inputSchema: { type: 'object', properties: {}, ...f.parametros },
        })),
      })
    case 'tools/call': {
      const nome = String(p.params?.name ?? '')
      if (!cat.ferramentas.some((f) => f.nome === nome))
        return erro(-32602, `ferramenta desconhecida: ${nome}`)
      try {
        const r = await cat.chama(nome, (p.params?.arguments as Record<string, unknown>) ?? {})
        return ok({
          content: [
            { type: 'text', text: r.texto || '(feito)' },
            ...(r.imagem ? [{ type: 'image', data: r.imagem, mimeType: 'image/png' }] : []),
          ],
          isError: Boolean(r.erro),
        })
      } catch (e) {
        return ok({ content: [{ type: 'text', text: `Erro: ${(e as Error).message}` }], isError: true })
      }
    }
    default:
      return erro(-32601, `método desconhecido: ${p.method}`)
  }
}

/** Responde um POST do transporte HTTP do MCP (um pedido ou um lote; notificações sem resposta). */
export async function respondeMcp(c: Context, cat: CatalogoMcp | null): Promise<Response> {
  if (c.req.method === 'GET') return c.text('Use POST (transporte HTTP do MCP, sem fluxo SSE).', 405)
  if (c.req.method === 'DELETE') return c.body(null, 200)
  if (!cat)
    return c.json(
      { jsonrpc: '2.0', id: null, error: { code: -32001, message: 'token inválido ou vencido' } },
      401,
    )
  let corpo: Pedido | Pedido[]
  try {
    corpo = (await c.req.json()) as Pedido | Pedido[]
  } catch {
    return c.json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON inválido' } }, 400)
  }
  const lista = Array.isArray(corpo) ? corpo : [corpo]
  const respostas = (
    await Promise.all(lista.filter((p) => p.id !== undefined).map((p) => um(p, cat)))
  ).filter(Boolean)
  if (!respostas.length) return c.body(null, 202)
  return c.json(Array.isArray(corpo) ? respostas : respostas[0])
}

// ---- o conector de uma pessoa: ferramentas que chamam a própria API com o token dela

type Api = (metodo: string, caminho: string, corpo?: unknown) => Promise<{ status: number; dados: unknown }>

const obj = (props: Record<string, unknown>, required: string[] = []) => ({ properties: props, required })
const str = (description: string) => ({ type: 'string', description })
const WS = { workspace: str('nome ou id do workspace; vazio: o primeiro') }

interface MensagemApi {
  id: string
  autorTipo: string
  autorId: string | null
  texto: string
  partes: { tipo: string; aprovacaoId?: string; propostaId?: string; titulo?: string; texto?: string }[]
  criadoEm: number
}
interface AgenteApi {
  id: string
  nome: string
  funcao: string
  estado: string
  provedor: string
  modelo: string
  arquivado?: boolean
  pausado?: boolean
}

export function catalogoDaPessoa(api: Api, nomeDaPessoa: string): CatalogoMcp {
  const pega = async <T>(metodo: string, caminho: string, corpo?: unknown): Promise<T> => {
    const r = await api(metodo, caminho, corpo)
    if (r.status >= 400) {
      const e = r.dados as { erro?: string } | null
      throw new Error(e?.erro ?? `a API respondeu ${r.status}`)
    }
    return r.dados as T
  }
  const workspace = async (ref: unknown) => {
    const conta = await pega<{ workspaces: { id: string; nome: string }[] }>('GET', '/api/conta')
    const r = String(ref ?? '')
      .trim()
      .toLowerCase()
    const w = r ? conta.workspaces.find((x) => x.id === r || x.nome.toLowerCase() === r) : conta.workspaces[0]
    if (!w)
      throw new Error(`não há esse workspace. Os seus: ${conta.workspaces.map((x) => x.nome).join(', ')}`)
    return w
  }
  const agente = async (ws: string, ref: unknown) => {
    const lista = await pega<AgenteApi[]>('GET', `/api/w/${ws}/agentes`)
    const r = String(ref ?? '')
      .replace(/^@/, '')
      .trim()
      .toLowerCase()
    const a = lista.find((x) => !x.arquivado && (x.id === r || x.nome.toLowerCase() === r))
    if (!a)
      throw new Error(
        `não há o agente "${ref}". Agentes: ${lista
          .filter((x) => !x.arquivado)
          .map((x) => x.nome)
          .join(', ')}`,
      )
    return a
  }
  const descreve = (m: MensagemApi, nomes: Map<string, string>) => {
    const quem =
      m.autorTipo === 'pessoa'
        ? (nomes.get(m.autorId ?? '') ?? 'pessoa')
        : (nomes.get(m.autorId ?? '') ?? m.autorTipo)
    const extras = m.partes
      .map((p) =>
        p.tipo === 'aprovacao'
          ? `[pede aprovação: ${p.aprovacaoId}]`
          : p.tipo === 'proposta'
            ? `[proposta: ${p.propostaId}]`
            : p.tipo === 'erro'
              ? `[erro: ${p.texto}]`
              : p.titulo
                ? `[${p.tipo}: ${p.titulo}]`
                : '',
      )
      .filter(Boolean)
      .join(' ')
    return `${new Date(m.criadoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} ${quem}: ${m.texto}${extras ? ` ${extras}` : ''}`
  }
  const nomesDo = async (ws: string) => {
    const p = await pega<{ agentes: AgenteApi[]; membros: { id: string; nome: string }[] }>(
      'GET',
      `/api/w/${ws}`,
    )
    return new Map([...p.agentes, ...p.membros].map((x) => [x.id, x.nome]))
  }

  const ferramentas: (FerramentaMcp & { faz: (a: Record<string, unknown>) => Promise<string> })[] = [
    {
      nome: 'ver_workspaces',
      descricao: 'Lista os workspaces desta pessoa no broto.chat.',
      parametros: obj({}),
      faz: async () => {
        const c = await pega<{ workspaces: { id: string; nome: string }[] }>('GET', '/api/conta')
        return c.workspaces.map((w) => `- ${w.nome} (${w.id})`).join('\n') || 'Nenhum workspace.'
      },
    },
    {
      nome: 'ver_time',
      descricao:
        'Mostra o time de um workspace: agentes (função, estado, cérebro), pessoas, aprovações e propostas esperando.',
      parametros: obj(WS),
      faz: async (a) => {
        const w = await workspace(a.workspace)
        const p = await pega<{
          agentes: AgenteApi[]
          membros: { nome: string; cargo: string }[]
          aprovacoes: { id: string; titulo: string }[]
          propostas: { id: string; titulo: string }[]
          workspace: { ajustes: { principalId?: string | null } }
        }>('GET', `/api/w/${w.id}`)
        return [
          `Workspace ${w.nome} (${w.id})`,
          `Agentes:\n${p.agentes
            .filter((x) => !x.arquivado)
            .map(
              (x) =>
                `- ${x.nome}${x.id === p.workspace.ajustes.principalId ? ' (principal)' : ''}: ${x.funcao || 'sem função'} · ${x.pausado ? 'pausado' : x.estado} · ${x.provedor}/${x.modelo}`,
            )
            .join('\n')}`,
          `Pessoas: ${p.membros.map((m) => `${m.nome} (${m.cargo})`).join(', ')}`,
          p.aprovacoes.length
            ? `Aprovações esperando: ${p.aprovacoes.map((x) => `${x.titulo} [${x.id}]`).join('; ')}`
            : '',
          p.propostas.length
            ? `Propostas abertas: ${p.propostas.map((x) => `${x.titulo} [${x.id}]`).join('; ')}`
            : '',
        ]
          .filter(Boolean)
          .join('\n\n')
      },
    },
    {
      nome: 'conversar',
      descricao:
        'Manda uma mensagem a um agente, na conversa direta desta pessoa com ele, e espera a resposta (até esperar_segundos). Se ele pedir aprovação, a resposta mostra o id para decidir com decidir_aprovacao.',
      parametros: obj(
        {
          agente: str('nome do agente (ex.: Seiva)'),
          mensagem: str('o que dizer'),
          esperar_segundos: {
            type: 'number',
            description: 'quanto esperar a resposta (padrão 120, máx. 600)',
          },
          ...WS,
        },
        ['agente', 'mensagem'],
      ),
      faz: async (a) => {
        const w = await workspace(a.workspace)
        const ag = await agente(w.id, a.agente)
        const conv = await pega<{ id: string }>('POST', `/api/w/${w.id}/agentes/${ag.id}/conversa`)
        const minha = await pega<MensagemApi>('POST', `/api/w/${w.id}/conversas/${conv.id}/mensagens`, {
          texto: String(a.mensagem ?? ''),
        })
        const limite = Date.now() + Math.min(600, Number(a.esperar_segundos) || 120) * 1000
        const nomes = await nomesDo(w.id)
        let ultimaMudanca = Date.now()
        let vistas = 0
        while (Date.now() < limite) {
          await new Promise((r) => setTimeout(r, 1500))
          const ms = (
            await pega<MensagemApi[]>('GET', `/api/w/${w.id}/conversas/${conv.id}/mensagens`)
          ).filter((m) => m.criadoEm >= minha.criadoEm && m.id !== minha.id && m.autorTipo !== 'pessoa')
          if (ms.length !== vistas) {
            vistas = ms.length
            ultimaMudanca = Date.now()
          }
          const agora = (await pega<AgenteApi[]>('GET', `/api/w/${w.id}/agentes`)).find((x) => x.id === ag.id)
          const parado = !agora || ['parado', 'esperando', 'falhou', 'dormindo'].includes(agora.estado)
          if (ms.length && parado && Date.now() - ultimaMudanca > 2000)
            return ms.map((m) => descreve(m, nomes)).join('\n')
        }
        return `${ag.nome} ainda está trabalhando. Leia depois com ler_conversa.`
      },
    },
    {
      nome: 'ler_conversa',
      descricao: 'Lê as últimas mensagens da conversa direta desta pessoa com um agente.',
      parametros: obj({ agente: str('nome do agente'), limite: { type: 'number' }, ...WS }, ['agente']),
      faz: async (a) => {
        const w = await workspace(a.workspace)
        const ag = await agente(w.id, a.agente)
        const conv = await pega<{ id: string }>('POST', `/api/w/${w.id}/agentes/${ag.id}/conversa`)
        const ms = await pega<MensagemApi[]>('GET', `/api/w/${w.id}/conversas/${conv.id}/mensagens`)
        const nomes = await nomesDo(w.id)
        return (
          ms
            .slice(-Math.min(80, Number(a.limite) || 20))
            .map((m) => descreve(m, nomes))
            .join('\n') || 'Conversa vazia.'
        )
      },
    },
    {
      nome: 'decidir_aprovacao',
      descricao: 'Aprova ou recusa um pedido de ok de um agente (o id aparece na conversa ou em ver_time).',
      parametros: obj(
        {
          aprovacao: str('id da aprovação'),
          decisao: { type: 'string', enum: ['aprovar', 'recusar'] },
          ...WS,
        },
        ['aprovacao', 'decisao'],
      ),
      faz: async (a) => {
        const w = await workspace(a.workspace)
        await pega('POST', `/api/w/${w.id}/aprovacoes/${String(a.aprovacao)}`, {
          decisao: a.decisao === 'aprovar' ? 'aprovada' : 'recusada',
        })
        return a.decisao === 'aprovar' ? 'Aprovado. O agente segue.' : 'Recusado.'
      },
    },
    {
      nome: 'decidir_proposta',
      descricao:
        'Aplica ou recusa uma proposta de mudanças do agente principal (o id aparece na conversa ou em ver_time).',
      parametros: obj(
        { proposta: str('id da proposta'), decisao: { type: 'string', enum: ['aplicar', 'recusar'] }, ...WS },
        ['proposta', 'decisao'],
      ),
      faz: async (a) => {
        const w = await workspace(a.workspace)
        const r = await pega<{ estado: string }>(
          'POST',
          `/api/w/${w.id}/propostas/${String(a.proposta)}/${a.decisao === 'aplicar' ? 'aplicar' : 'recusar'}`,
        )
        return `Proposta ${r.estado}.`
      },
    },
    {
      nome: 'historico_de_mudancas',
      descricao: 'As últimas mudanças de configuração do workspace (de pessoas e de agentes).',
      parametros: obj(WS),
      faz: async (a) => {
        const w = await workspace(a.workspace)
        const ms = await pega<
          { acao: string; alvoTipo: string; alvoNome: string; criadoEm: number; motivo: string }[]
        >('GET', `/api/w/${w.id}/mudancas?limite=25`)
        return (
          ms
            .map(
              (m) =>
                `- ${new Date(m.criadoEm).toLocaleString('pt-BR')}: ${m.acao} ${m.alvoTipo} ${m.alvoNome}${m.motivo ? ` (${m.motivo})` : ''}`,
            )
            .join('\n') || 'Nenhuma mudança.'
        )
      },
    },
  ]
  return {
    nome: 'broto.chat',
    instrucoes: `Você entra no broto.chat como ${nomeDaPessoa}: fala com os agentes dela (conversar), lê as conversas e decide aprovações e propostas. Tudo o que fizer aparece para ela como feito por ela. Comece por ver_time.`,
    ferramentas,
    chama: async (nome, args) => {
      const f = ferramentas.find((x) => x.nome === nome)
      if (!f) return { texto: `não há ${nome}`, erro: true }
      return { texto: await f.faz(args) }
    },
  }
}

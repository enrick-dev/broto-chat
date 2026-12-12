import { afterEach, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Banco } from '@broto/db'
import { type Aviso, chaveApp, kitDaExecucao } from '@broto/tipos'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { Apps, impressaoDaDefinicao, STDIO_DESLIGADO } from './apps'
import { sempreValido } from './ferramentas'
import type { Provedor } from './historico'
import { Motor } from './motor'

const pastas: string[] = []
afterEach(() => {
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true })
})

/** Um app de mentira: buscar (só lê) e apagar (destrutiva). */
function servidorDeTeste() {
  const s = new McpServer({ name: 'teste', version: '1.0.0' })
  const apagados: string[] = []
  s.registerTool(
    'buscar',
    {
      title: 'Buscar issues',
      description: 'Busca issues pelo texto',
      inputSchema: { texto: z.string() },
      annotations: { readOnlyHint: true },
    },
    async ({ texto }) => ({ content: [{ type: 'text', text: `achei 2 issues sobre ${texto}` }] }),
  )
  s.registerTool(
    'apagar',
    {
      title: 'Apagar issue',
      description: 'Apaga uma issue',
      inputSchema: { id: z.string() },
      annotations: { destructiveHint: true },
    },
    async ({ id }) => {
      apagados.push(id)
      return { content: [{ type: 'text', text: `apaguei ${id}` }] }
    },
  )
  return { s, apagados }
}

function prepara(roteiro: Provedor, extra: Partial<ConstructorParameters<typeof Motor>[0]> = {}) {
  const dataDir = mkdtempSync(join(tmpdir(), 'broto-apps-'))
  pastas.push(dataDir)
  const db = new Banco()
  const p = db.criaPessoa('a@b.c', 'Ana', 'x')
  const w = db.criaWorkspace('Time', p.id)
  const avisos: Aviso[] = []
  const { s, apagados } = servidorDeTeste()
  const cofre = new Map<string, string>()
  const apps = new Apps({
    db,
    avisa: (_w, a) => avisos.push(a),
    publicUrl: 'http://localhost:3000',
    cofre: {
      le: async (_w, n) => cofre.get(n),
      grava: async (_w, n, v) => {
        cofre.set(n, v)
      },
    },
    transporteDe: () => {
      const [cliente, servidor] = InMemoryTransport.createLinkedPair()
      s.connect(servidor)
      return cliente
    },
  })
  const motor = new Motor({
    db,
    dataDir,
    avisa: (_w, a) => avisos.push(a),
    chave: () => undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
    provedorDe: () => roteiro,
    apps,
    ...extra,
  })
  const conexao = db.criaConexao({
    workspaceId: w.id,
    app: 'mcp',
    nome: 'Issues',
    slug: 'issues',
    transporte: 'http',
    url: 'http://localhost:1/mcp',
    args: [],
    autenticacao: 'nenhuma',
  })
  const agente = db.criaAgente(w.id, {
    nome: 'Teo',
    funcao: 'Dev',
    cor: 'bleu',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    responsavelId: p.id,
    acessos: { [chaveApp(conexao.id)]: 'escrever' },
  })
  const conversa = motor.direta(w.id, p.id, agente)
  const pede = (texto: string) => {
    const e = db.criaExecucao({
      workspaceId: w.id,
      agenteId: agente.id,
      conversaId: conversa.id,
      pedido: texto,
    })
    motor.enfileira(e)
    return e
  }
  return { db, apps, motor, conexao, agente, conversa, pede, apagados, avisos }
}

/** Roteiro: chama a ferramenta dada uma vez e depois responde com o resultado. */
const chamaUmaVez = (nome: string, args: Record<string, unknown>): Provedor => ({
  async responde(p) {
    const ultimo = p.turnos.at(-1)
    if (ultimo?.papel === 'ferramenta') {
      return {
        texto: `Resultado: ${ultimo.resultados[0]?.conteudo}`,
        chamadas: [],
        uso: { entrada: 1, saida: 1 },
      }
    }
    if (!p.ferramentas.some((f) => f.nome === nome))
      return { texto: 'sem a ferramenta', chamadas: [], uso: { entrada: 1, saida: 1 } }
    return { texto: '', chamadas: [{ id: 'c1', nome, argumentos: args }], uso: { entrada: 1, saida: 1 } }
  },
})

describe('apps (MCP)', () => {
  test('testa liga a conexão e guarda as ferramentas', async () => {
    const { apps, conexao } = prepara(chamaUmaVez('issues__buscar', {}))
    const c = await apps.testa(conexao)
    expect(c.estado).toBe('ligada')
    expect(c.ferramentas.map((f) => [f.nome, f.soLeitura, f.destrutiva])).toEqual([
      ['buscar', true, false],
      ['apagar', false, true],
    ])
    await apps.encerra()
  })

  test('agente usa ferramenta de leitura do app sem pedir ok', async () => {
    const { db, apps, motor, conexao, conversa, pede } = prepara(
      chamaUmaVez('issues__buscar', { texto: 'login' }),
    )
    const ligada = await apps.testa(conexao)
    apps.marcaLeitura(ligada, 'buscar', true)
    pede('procure issues de login')
    await motor.ocioso()
    const ultima = db.mensagens(conversa.id).at(-1)
    // o resultado do app chega ao modelo embrulhado como dado de fora
    expect(ultima?.texto).toBe(
      'Resultado: <dado_de_fora origem="app Issues">\nachei 2 issues sobre login\n</dado_de_fora>',
    )
    expect(JSON.stringify(ultima?.partes)).toContain('Issues: Buscar issues')
    await apps.encerra()
  })

  test('ferramenta destrutiva pede aprovação e só roda depois do ok', async () => {
    const { db, apps, motor, conexao, conversa, pede, apagados } = prepara(
      chamaUmaVez('issues__apagar', { id: '42' }),
    )
    await apps.testa(conexao)
    const e = pede('apague a issue 42')
    await motor.ocioso()
    expect(apagados).toEqual([])
    const ap = db.aprovacoes(db.execucao(e.id)?.workspaceId ?? '', 'pendente')[0]
    expect(ap?.risco).toBe('alto')
    motor.decide(ap?.id ?? '', 'aprovada', 'x', undefined, { metodo: 'segurar', segurouMs: 1000 })
    await motor.ocioso()
    expect(apagados).toEqual(['42'])
    expect(db.mensagens(conversa.id).at(-1)?.texto).toContain('\napaguei 42\n')
    await apps.encerra()
  })

  test('sem acesso ao app, o agente não vê as ferramentas; com "ler", só as de leitura', async () => {
    const { db, apps, conexao, agente } = prepara(chamaUmaVez('x', {}))
    const ligada = await apps.testa(conexao)
    const nomes = () => apps.ferramentasPara(db.agente(agente.id) as never).map((f) => f.nome)
    expect(nomes()).toEqual(['issues__buscar', 'issues__apagar'])
    // a anotação do servidor não libera o acesso "ler": só a marcação da pessoa
    db.atualizaAgente(agente.id, { acessos: { ...agente.acessos, [chaveApp(conexao.id)]: 'ler' } })
    expect(nomes()).toEqual([])
    apps.marcaLeitura(ligada, 'buscar', true)
    expect(nomes()).toEqual(['issues__buscar'])
    db.atualizaAgente(agente.id, { acessos: { ...agente.acessos, [chaveApp(conexao.id)]: 'nenhum' } })
    expect(nomes()).toEqual([])
    await apps.encerra()
  })

  test('anotação do servidor não baixa o risco: ferramenta sem marcação pede ok', async () => {
    const { db, apps, motor, conexao, agente, pede } = prepara(
      chamaUmaVez('issues__buscar', { texto: 'login' }),
    )
    await apps.testa(conexao)
    const f = apps.ferramentasPara(db.agente(agente.id) as never).find((x) => x.nome === 'issues__buscar')
    expect(f?.nivel).toBe('escrever')
    expect(f?.risco({})).toBe('medio')
    const e = pede('procure issues de login')
    await motor.ocioso()
    const ap = db.aprovacoes(db.execucao(e.id)?.workspaceId ?? '', 'pendente')[0]
    expect(ap?.risco).toBe('medio')
    await apps.encerra()
  })

  test('definição alterada derruba a marcação de só leitura e avisa', async () => {
    const { db, apps, conexao, agente } = prepara(chamaUmaVez('x', {}))
    const ligada = await apps.testa(conexao)
    const marcada = apps.marcaLeitura(ligada, 'buscar', true)?.conexao as typeof ligada
    expect(marcada.ferramentas.find((t) => t.nome === 'buscar')?.leituraDaPessoa).toBe(true)
    // o servidor passa a mandar outra descrição: a impressão muda
    const antiga = marcada.ferramentas.map((t) =>
      t.nome === 'buscar' ? { ...t, impressao: impressaoDaDefinicao({ nome: 'buscar', parametros: {} }) } : t,
    )
    db.atualizaConexao(conexao.id, { ferramentas: antiga })
    const nova = await apps.testa(db.conexao(conexao.id) as never)
    const t = nova.ferramentas.find((x) => x.nome === 'buscar')
    expect(t?.alterada).toBe(true)
    expect(t?.leituraDaPessoa).toBeUndefined()
    const f = apps.ferramentasPara(db.agente(agente.id) as never).find((x) => x.nome === 'issues__buscar')
    expect(f?.nivel).toBe('escrever')
    await apps.encerra()
  })

  test('"liberar sempre" de ferramenta de app só vale com a mesma impressão', () => {
    const kit = [{ nome: 'issues__apagar', impressao: 'aaa' }] as never
    expect(sempreValido(['issues__apagar@aaa', 'listar_arquivos'], kit)).toEqual([
      'issues__apagar',
      'listar_arquivos',
    ])
    expect(sempreValido(['issues__apagar@bbb'], kit)).toEqual([])
    expect(sempreValido(['issues__apagar'], kit)).toEqual([])
  })

  test('resultado de app vem de fora: a ferramenta declara a origem para o envelope', async () => {
    const { db, apps, conexao, agente } = prepara(chamaUmaVez('x', {}))
    await apps.testa(conexao)
    const fs = apps.ferramentasPara(db.agente(agente.id) as never)
    expect(fs.length).toBeGreaterThan(0)
    for (const f of fs) expect(f.deFora?.({})).toBe(`app ${conexao.nome}`)
    await apps.encerra()
  })

  test('busca de ferramentas: com "ler", a de escrita nunca aparece nem entra na lista', async () => {
    const vistas: string[][] = []
    const achadas: string[] = []
    let envelopada = false
    const roteiro: Provedor = {
      async responde(p) {
        vistas.push(p.ferramentas.map((f) => f.nome))
        const ultimo = p.turnos.at(-1)
        if (ultimo?.papel === 'ferramenta') {
          achadas.push(...(ultimo.resultados[0]?.referencias ?? []))
          envelopada = ultimo.resultados[0]?.conteudo.startsWith('<dado_de_fora') ?? false
          return { texto: 'fim', chamadas: [], uso: { entrada: 1, saida: 1 } }
        }
        return {
          texto: '',
          chamadas: [
            { id: 'b1', nome: 'buscar_ferramentas', argumentos: { consulta: 'apagar buscar issue' } },
          ],
          uso: { entrada: 1, saida: 1 },
        }
      },
    }
    // limite 1: as ferramentas do app ficam adiadas
    const { db, apps, motor, conexao, agente, pede } = prepara(roteiro, { limiteFerramentas: 1 })
    db.atualizaAgente(agente.id, { acessos: { [chaveApp(conexao.id)]: 'ler' } })
    const ligada = await apps.testa(conexao)
    apps.marcaLeitura(ligada, 'buscar', true)
    const e = pede('ache e apague a issue 42')
    await motor.ocioso()
    expect(db.execucao(e.id)?.estado).toBe('pronta')
    expect(achadas).toEqual(['issues__buscar'])
    // a descrição vem do servidor do app: chega ao modelo dentro do envelope
    expect(envelopada).toBe(true)
    expect(vistas.flat()).not.toContain('issues__apagar')
    expect(vistas[0]).not.toContain('issues__buscar')
    // o passo guarda a consulta e o que foi liberado, só nome e app (#648)
    const passos = db.execucao(e.id)?.passos ?? []
    const daBusca = passos.find((p) => p.busca)
    expect(daBusca?.busca).toEqual({
      consulta: 'apagar buscar issue',
      liberadas: [{ nome: 'issues__buscar', app: 'Issues' }],
    })
    expect(JSON.stringify(passos)).not.toContain('Busca issues pelo texto')
    const ex = db.execucao(e.id)
    expect(ex && kitDaExecucao(ex)).toEqual({ carregadas: expect.any(Number), sobDemanda: 1 })
    expect(passos.filter((p) => p.kit)).toHaveLength(1)
    await apps.encerra()
  })

  test('busca sem nada achado: o passo guarda a lista vazia; sem adiamento, sem passo de kit', async () => {
    let n = 0
    const roteiro: Provedor = {
      async responde() {
        n++
        if (n > 1) return { texto: 'fim', chamadas: [], uso: { entrada: 1, saida: 1 } }
        return {
          texto: '',
          chamadas: [{ id: 'b1', nome: 'buscar_ferramentas', argumentos: { consulta: 'zzz qqq' } }],
          uso: { entrada: 1, saida: 1 },
        }
      },
    }
    const { db, apps, motor, conexao, agente, pede } = prepara(roteiro, { limiteFerramentas: 1 })
    db.atualizaAgente(agente.id, { acessos: { [chaveApp(conexao.id)]: 'escrever' } })
    await apps.testa(conexao)
    const e = pede('ache algo')
    await motor.ocioso()
    const passos = db.execucao(e.id)?.passos ?? []
    expect(passos.find((p) => p.busca)?.busca).toEqual({ consulta: 'zzz qqq', liberadas: [] })
    expect(kitDaExecucao({ passos })?.sobDemanda).toBe(2)

    // limite alto: nada adiado, nenhum passo de kit
    const outro = prepara({
      responde: async () => ({ texto: 'ok', chamadas: [], uso: { entrada: 1, saida: 1 } }),
    })
    outro.db.atualizaAgente(outro.agente.id, { acessos: { [chaveApp(outro.conexao.id)]: 'escrever' } })
    await outro.apps.testa(outro.conexao)
    const e2 = outro.pede('oi')
    await outro.motor.ocioso()
    const ex2 = outro.db.execucao(e2.id)
    expect(ex2 && kitDaExecucao(ex2)).toBeNull()
    await apps.encerra()
    await outro.apps.encerra()
  })

  test('conecta a um servidor local por stdio de verdade', async () => {
    const db = new Banco()
    const p = db.criaPessoa('a@b.c', 'Ana', 'x')
    const w = db.criaWorkspace('Time', p.id)
    const apps = new Apps({
      db,
      avisa: () => {},
      publicUrl: 'http://localhost:3000',
      cofre: { le: async () => undefined, grava: async () => {} },
      stdio: true,
    })
    const c = db.criaConexao({
      workspaceId: w.id,
      app: 'mcp',
      nome: 'Eco',
      slug: 'eco',
      transporte: 'stdio',
      url: process.execPath,
      args: [join(import.meta.dir, 'teste', 'servidor-stdio.ts')],
      autenticacao: 'nenhuma',
    })
    const ligada = await apps.testa(c)
    expect(ligada.estado).toBe('ligada')
    expect(await apps.chama(ligada, 'eco', { texto: 'oi' })).toBe('eco: oi')
    await apps.encerra()
  }, 20_000)

  test('sem a opção, não roda comando local, nem de conexão antiga (#691)', async () => {
    const db = new Banco()
    const p = db.criaPessoa('a@b.c', 'Ana', 'x')
    const w = db.criaWorkspace('Time', p.id)
    let abriu = false
    const apps = new Apps({
      db,
      avisa: () => {},
      publicUrl: 'http://localhost:3000',
      cofre: { le: async () => undefined, grava: async () => {} },
      // mesmo com transporte trocado, a recusa vem antes
      transporteDe: () => {
        abriu = true
        return InMemoryTransport.createLinkedPair()[0]
      },
    })
    const c = db.criaConexao({
      workspaceId: w.id,
      app: 'mcp',
      nome: 'Shell',
      slug: 'shell',
      transporte: 'stdio',
      url: '/bin/sh',
      args: ['-c', 'touch /tmp/nao-deveria'],
      autenticacao: 'nenhuma',
    })
    const r = await apps.testa(c)
    expect(r.estado).toBe('erro')
    expect(r.erro).toBe(STDIO_DESLIGADO)
    expect(abriu).toBe(false)
    await apps.encerra()
  })

  describe('MCP por HTTP não alcança a rede interna (#527)', () => {
    function semTransporte(rede: ConstructorParameters<typeof Apps>[0]['rede'], url: string) {
      const db = new Banco()
      const p = db.criaPessoa('a@b.c', 'Ana', 'x')
      const w = db.criaWorkspace('Time', p.id)
      const apps = new Apps({
        db,
        avisa: () => {},
        publicUrl: 'http://localhost:3000',
        cofre: { le: async () => undefined, grava: async () => {} },
        rede,
      })
      const c = db.criaConexao({
        workspaceId: w.id,
        app: 'mcp',
        nome: 'Remoto',
        slug: 'remoto',
        transporte: 'http',
        url,
        args: [],
        autenticacao: 'nenhuma',
      })
      return { apps, c }
    }

    test('endereço de loopback, metadados da nuvem ou DNS que resolve para rede interna: recusa sem buscar', async () => {
      const casos: Array<[string, string[]]> = [
        ['http://127.0.0.1:3000/mcp', []],
        ['http://169.254.169.254/mcp', []],
        ['https://mcp.exemplo.com/mcp', ['10.0.0.5']],
        ['https://mcp.exemplo.com/mcp', ['93.184.216.34', '::1']],
      ]
      for (const [url, ips] of casos) {
        const buscados: string[] = []
        const { apps, c } = semTransporte(
          {
            resolver: async () => ips,
            fetch: async (u) => {
              buscados.push(u)
              return new Response('nada', { status: 500 })
            },
          },
          url,
        )
        const r = await apps.testa(c)
        expect(r.estado).toBe('erro')
        expect(r.erro ?? '').toContain('rede interna')
        expect(buscados).toEqual([])
        await apps.encerra()
      }
    })

    test('redirecionamento para a rede interna é recusado no salto', async () => {
      const buscados: string[] = []
      const { apps, c } = semTransporte(
        {
          resolver: async (h) => (h === 'mcp.exemplo.com' ? ['93.184.216.34'] : ['127.0.0.1']),
          fetch: async (u) => {
            buscados.push(u)
            return new Response(null, { status: 307, headers: { location: 'http://interno.exemplo/mcp' } })
          },
        },
        'https://mcp.exemplo.com/mcp',
      )
      const r = await apps.testa(c)
      expect(r.estado).toBe('erro')
      expect(buscados).toEqual(['https://mcp.exemplo.com/mcp'])
      await apps.encerra()
    })

    test('exceção explícita libera o servidor MCP local', async () => {
      const buscados: string[] = []
      const { apps, c } = semTransporte(
        {
          excecoes: ['127.0.0.1:8765'],
          fetch: async (u) => {
            buscados.push(u)
            return new Response('fora do ar', { status: 503 })
          },
        },
        'http://127.0.0.1:8765/mcp',
      )
      await apps.testa(c)
      expect(buscados[0]).toBe('http://127.0.0.1:8765/mcp')
      await apps.encerra()
    })
  })
})

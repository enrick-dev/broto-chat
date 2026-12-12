import { afterEach, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Banco } from '@broto/db'
import type { Apps } from './apps'
import {
  BUSCAR_FERRAMENTAS,
  busca,
  definicaoBusca,
  liberadasDe,
  separa,
  tamanhoDaLista,
} from './buscaFerramentas'
import { FERRAMENTAS, type Ferramenta } from './ferramentas'
import type { Pedido, Provedor } from './historico'
import { Motor } from './motor'
import { ferramentas as paraAnthropic, traduz } from './provedores/anthropic'

const pastas: string[] = []
afterEach(() => {
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true })
})

/** Um conector falso com 60 ferramentas, parecido com um de issues e código. */
function conectorFalso(n = 60): Ferramenta[] {
  const acoes = ['criar', 'listar', 'buscar', 'atualizar', 'fechar', 'comentar']
  const coisas = [
    'issue',
    'pull_request',
    'branch',
    'release',
    'label',
    'milestone',
    'commit',
    'arquivo',
    'workflow',
    'projeto',
  ]
  return Array.from({ length: n }, (_, i) => {
    const acao = acoes[i % acoes.length] ?? 'ver'
    const coisa = coisas[Math.floor(i / acoes.length) % coisas.length] ?? 'item'
    const destrutiva = acao === 'fechar'
    return {
      nome: `git__${acao}_${coisa}`,
      grupo: 'app:con1',
      nivel: acao === 'listar' || acao === 'buscar' ? 'ler' : 'escrever',
      descricao: `[Git] ${acao} ${coisa.replace('_', ' ')} no repositório. Recebe o dono, o nome do repositório e os campos da ${coisa}.`,
      parametros: {
        type: 'object',
        properties: {
          dono: { type: 'string', description: 'dono do repositório' },
          repo: { type: 'string', description: 'nome do repositório' },
          numero: { type: 'number', description: `número da ${coisa}` },
          corpo: { type: 'string', description: 'texto em markdown' },
        },
        required: ['dono', 'repo'],
      },
      risco: () => (destrutiva ? 'alto' : acao === 'listar' || acao === 'buscar' ? 'baixo' : 'medio'),
      titulo: () => `Git: ${acao} ${coisa}`,
      executa: async () => `${acao} ${coisa} ok`,
    } satisfies Ferramenta
  })
}

const def = ({ nome, descricao, parametros }: Ferramenta) => ({ nome, descricao, parametros })

describe('ferramentas sob demanda', () => {
  test('mede a lista: nativas mais um conector de 60, antes e depois', () => {
    const nativas = FERRAMENTAS
    const app = conectorFalso()
    const kit = [...nativas, ...app]
    const antes = kit.map(def)
    const { carregadas, adiadas } = separa(kit, 60)
    const depois = [...carregadas.map(def), definicaoBusca(adiadas.length)]

    expect(nativas.length).toBeGreaterThanOrEqual(45)
    expect(adiadas).toHaveLength(60)
    expect(depois.some((f) => f.nome.startsWith('git__'))).toBe(false)
    const [a, d] = [tamanhoDaLista(antes), tamanhoDaLista(depois)]
    // o conector inteiro sai da lista inicial; fica só a definição da busca
    expect(a - d).toBeGreaterThan(tamanhoDaLista(app.map(def)) * 0.9)
    expect(d).toBeLessThan(a * 0.75)
  })

  test('até o limite, nada é adiado; 0 desliga', () => {
    const app = conectorFalso(10)
    expect(separa(app, 60).adiadas).toEqual([])
    expect(separa(conectorFalso(), 0).adiadas).toEqual([])
    // nativas nunca são adiadas, mesmo acima do limite
    expect(separa([...FERRAMENTAS, ...app], 5).carregadas).toHaveLength(FERRAMENTAS.length)
  })

  test('busca acha pela ação, pelo nome e por prefixo, sem acento', () => {
    const app = conectorFalso()
    expect(busca('criar issue', app)[0]?.nome).toBe('git__criar_issue')
    expect(busca('comentários em pull request', app).map((f) => f.nome)).toContain(
      'git__comentar_pull_request',
    )
    expect(busca('releases', app, 3).every((f) => f.nome.endsWith('release'))).toBe(true)
    expect(busca('zzzz', app)).toEqual([])
    expect(busca('issue', app, 50)).toHaveLength(6)
  })

  test('liberadas saem do histórico, só da busca', () => {
    expect(
      liberadasDe([
        { papel: 'usuario', texto: 'oi' },
        {
          papel: 'ferramenta',
          resultados: [
            { chamadaId: '1', nome: BUSCAR_FERRAMENTAS, conteudo: '', referencias: ['git__criar_issue'] },
            { chamadaId: '2', nome: 'outra', conteudo: '', referencias: ['git__fechar_issue'] },
          ],
        },
      ]),
    ).toEqual(new Set(['git__criar_issue']))
  })

  test('Anthropic: defer_loading nas adiadas e cache na última carregada; busca vira tool_reference', () => {
    const tools = paraAnthropic([
      { nome: 'a', descricao: '', parametros: {} },
      { nome: 'b', descricao: '', parametros: {} },
      { nome: 'x', descricao: '', parametros: {}, adiada: true },
    ])
    expect(tools.map((t) => [t.name, 'defer_loading' in t, 'cache_control' in t])).toEqual([
      ['a', false, false],
      ['b', false, true],
      ['x', true, false],
    ])
    const [msg] = traduz([
      {
        papel: 'ferramenta',
        resultados: [{ chamadaId: 't1', nome: BUSCAR_FERRAMENTAS, conteudo: 'Liberei', referencias: ['x'] }],
      },
    ])
    expect(JSON.stringify(msg)).toContain('{"type":"tool_reference","tool_name":"x"}')
  })
})

/** Motor com um conector falso; o provedor busca, chama a achada e termina. */
function prepara(
  provedor: 'anthropic' | 'demo',
  limite = 60,
  consulta = 'listar issues',
  alvo = 'git__listar_issue',
) {
  const dataDir = mkdtempSync(join(tmpdir(), 'broto-busca-'))
  pastas.push(dataDir)
  const db = new Banco()
  const p = db.criaPessoa('a@b.c', 'Ana', 'x')
  const w = db.criaWorkspace('Time', p.id)
  const pedidos: Pedido[] = []
  const roteiro: Provedor = {
    async responde(pd) {
      pedidos.push(structuredClone({ ...pd, sinal: undefined }))
      const ultimo = pd.turnos.at(-1)
      if (ultimo?.papel !== 'ferramenta')
        return {
          texto: '',
          chamadas: [{ id: 'b1', nome: BUSCAR_FERRAMENTAS, argumentos: { consulta } }],
          uso: { entrada: 1, saida: 1 },
        }
      if (ultimo.resultados[0]?.nome === BUSCAR_FERRAMENTAS)
        return {
          texto: '',
          chamadas: [{ id: 'c1', nome: alvo, argumentos: { dono: 'a', repo: 'b' } }],
          uso: { entrada: 1, saida: 1 },
        }
      return { texto: `fim: ${ultimo.resultados[0]?.conteudo}`, chamadas: [], uso: { entrada: 1, saida: 1 } }
    },
  }
  const motor = new Motor({
    db,
    dataDir,
    avisa: () => {},
    chave: () => undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
    provedorDe: () => roteiro,
    apps: { ferramentasPara: () => conectorFalso() } as unknown as Apps,
    limiteFerramentas: limite,
  })
  const agente = db.criaAgente(w.id, {
    nome: 'Teo',
    funcao: 'Dev',
    cor: 'turquoise',
    instrucoes: '',
    provedor,
    modelo: provedor === 'anthropic' ? 'claude-sonnet-5-5' : 'demo',
    acessos: { arquivos: 'escrever', memoria: 'escrever' },
    responsavelId: p.id,
  })
  const conversa = motor.direta(w.id, p.id, agente)
  const e = db.criaExecucao({
    workspaceId: w.id,
    agenteId: agente.id,
    conversaId: conversa.id,
    pedido: 'abra uma issue',
  })
  return { db, motor, e, pedidos, conversa, w }
}

describe('ferramentas sob demanda no motor', () => {
  test('demo/OpenAI: começa sem o conector, busca e a achada entra na lista', async () => {
    const { db, motor, e, pedidos } = prepara('demo')
    motor.enfileira(e)
    await motor.ocioso()
    expect(db.execucao(e.id)?.estado).toBe('pronta')
    const nomes = pedidos.map((p) => p.ferramentas.map((f) => f.nome))
    expect(nomes[0]).toContain(BUSCAR_FERRAMENTAS)
    expect(nomes[0]?.some((n) => n.startsWith('git__'))).toBe(false)
    expect(nomes[1]).toContain('git__listar_issue')
    expect(nomes[1]?.filter((n) => n.startsWith('git__')).length).toBeLessThanOrEqual(5)
    expect(pedidos.flatMap((p) => p.ferramentas).some((f) => f.adiada)).toBe(false)
  })

  test('Anthropic: manda todas, adiadas marcadas, e a lista não muda entre voltas (cache)', async () => {
    const { db, motor, e, pedidos } = prepara('anthropic')
    motor.enfileira(e)
    await motor.ocioso()
    expect(db.execucao(e.id)?.estado).toBe('pronta')
    const [primeiro] = pedidos
    expect(primeiro?.ferramentas.filter((f) => f.adiada)).toHaveLength(60)
    expect(primeiro?.ferramentas.filter((f) => f.adiada).every((f) => f.nome.startsWith('git__'))).toBe(true)
    // a mesma lista em todas as voltas: o prefixo do cache de prompt não muda
    for (const p of pedidos) expect(JSON.stringify(p.ferramentas)).toBe(JSON.stringify(primeiro?.ferramentas))
    const busca = pedidos[1]?.turnos.at(-1)
    expect(busca?.papel === 'ferramenta' && busca.resultados[0]?.referencias).toContain('git__listar_issue')
  })

  test('achada pela busca segue o risco e a aprovação de sempre', async () => {
    for (const provedor of ['demo', 'anthropic'] as const) {
      const { db, motor, e, w } = prepara(provedor, 60, 'fechar issue', 'git__fechar_issue')
      motor.enfileira(e)
      await motor.ocioso()
      expect(db.execucao(e.id)?.estado).toBe('esperando')
      const [ap] = db.aprovacoes(w.id, 'pendente')
      expect(ap?.ferramenta).toBe('git__fechar_issue')
      expect(ap?.risco).toBe('alto')
    }
  })

  test('abaixo do limite, a lista é a de sempre e não há busca', async () => {
    const { motor, e, pedidos } = prepara('demo', 500)
    motor.enfileira(e)
    await motor.ocioso()
    expect(pedidos[0]?.ferramentas.some((f) => f.nome === BUSCAR_FERRAMENTAS)).toBe(false)
    expect(pedidos[0]?.ferramentas.filter((f) => f.nome.startsWith('git__'))).toHaveLength(60)
  })
})

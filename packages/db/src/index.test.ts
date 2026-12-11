import { describe, expect, test } from 'bun:test'
import { Banco, novoId } from './index'
import { MIGRACOES } from './migracoes'

const prepara = () => {
  const b = new Banco()
  const p = b.criaPessoa('Ana@Ex.com', 'Ana', 'hash')
  const w = b.criaWorkspace('Estúdio', p.id)
  return { b, p, w }
}

test('ids ordenam pelo tempo', async () => {
  const a = novoId()
  await Bun.sleep(2)
  expect(novoId() > a).toBe(true)
})

test('pessoa, workspace e cargo', () => {
  const { b, p, w } = prepara()
  expect(b.pessoaPorEmail('ana@ex.com')?.id).toBe(p.id)
  expect(b.cargo(w.id, p.id)).toBe('dono')
  expect(b.workspacesDe(p.id)).toHaveLength(1)
  expect(b.workspace(w.id)?.ajustes.autonomia.modo).toBe('arriscado')
})

test('sessão expira', () => {
  const { b, p } = prepara()
  b.criaSessao('t1', p.id, 1000)
  b.criaSessao('t2', p.id, -1)
  expect(b.pessoaDaSessao('t1')?.id).toBe(p.id)
  expect(b.pessoaDaSessao('t2')).toBeNull()
})

describe('conversas', () => {
  test('não lidas contam só mensagens dos outros', () => {
    const { b, p, w } = prepara()
    const a = b.criaAgente(w.id, {
      nome: 'Seiva',
      funcao: 'Atendimento',
      cor: 'ouro',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'demo',
    })
    const c = b.criaConversa(
      w.id,
      'direta',
      'Seiva',
      [
        { tipo: 'pessoa', id: p.id },
        { tipo: 'agente', id: a.id },
      ],
      { agenteId: a.id },
    )
    b.criaMensagem({ conversaId: c.id, autorTipo: 'pessoa', autorId: p.id, texto: 'oi' })
    b.criaMensagem({ conversaId: c.id, autorTipo: 'agente', autorId: a.id, texto: 'olá' })
    expect(b.conversasDe(w.id, p.id)[0]?.naoLidas).toBe(1)
    b.marcaLida(c.id, p.id)
    expect(b.conversasDe(w.id, p.id)[0]?.naoLidas).toBe(0)
    expect(b.diretaComAgente(w.id, p.id, a.id)?.id).toBe(c.id)
  })

  test('threads ficam fora do topo', () => {
    const { b, p, w } = prepara()
    const c = b.criaConversa(w.id, 'canal', 'geral', [{ tipo: 'pessoa', id: p.id }])
    const m = b.criaMensagem({ conversaId: c.id, autorTipo: 'pessoa', autorId: p.id, texto: 'pergunta' })
    b.criaMensagem({
      conversaId: c.id,
      threadId: m.id,
      autorTipo: 'pessoa',
      autorId: p.id,
      texto: 'resposta',
    })
    const topo = b.mensagens(c.id)
    expect(topo).toHaveLength(1)
    expect(topo[0]?.respostas).toBe(1)
    expect(b.mensagens(c.id, { threadId: m.id })).toHaveLength(2)
  })
})

test('fila: um agente roda uma execução por vez', () => {
  const { b, w } = prepara()
  const a = b.criaAgente(w.id, {
    nome: 'Teo',
    funcao: 'Dev',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
  })
  const e1 = b.criaExecucao({ workspaceId: w.id, agenteId: a.id, pedido: 'um' })
  b.criaExecucao({ workspaceId: w.id, agenteId: a.id, pedido: 'dois' })
  expect(b.proximaNaFila()?.id).toBe(e1.id)
  b.atualizaExecucao(e1.id, { estado: 'rodando' })
  expect(b.proximaNaFila()).toBeNull()
  b.recuperaExecucoes()
  expect(b.execucao(e1.id)?.estado).toBe('na_fila')
})

test('aprovação só se decide uma vez', () => {
  const { b, p, w } = prepara()
  const a = b.criaAgente(w.id, {
    nome: 'Rui',
    funcao: '',
    cor: 'violet',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
  })
  const e = b.criaExecucao({ workspaceId: w.id, agenteId: a.id, pedido: 'x' })
  const ap = b.criaAprovacao({
    workspaceId: w.id,
    execucaoId: e.id,
    agenteId: a.id,
    conversaId: null,
    ferramenta: 'rodar_comando',
    argumentos: { comando: 'ls' },
    chamadaId: 'c1',
    titulo: 'Rodar ls',
    resumo: '',
    risco: 'medio',
    motivo: 'Modo equilibrado do workspace (risco medio)',
    liberavel: true,
  })
  expect(b.decide(ap.id, 'aprovada', p.id)?.estado).toBe('aprovada')
  expect(b.decide(ap.id, 'recusada', p.id)).toBeNull()
})

test('tarefas numeram por workspace', () => {
  const { b, w } = prepara()
  expect(b.criaTarefa({ workspaceId: w.id, titulo: 'a' }).numero).toBe(1)
  expect(b.criaTarefa({ workspaceId: w.id, titulo: 'b' }).numero).toBe(2)
})

test('agente guarda a expressão do Broto', () => {
  const db = new Banco()
  const p = db.criaPessoa('e@x.y', 'Eva', 'x')
  const w = db.criaWorkspace('Time', p.id)
  const base = { funcao: '', cor: 'ouro', instrucoes: '', provedor: 'demo', modelo: 'demo' } as const
  expect(db.criaAgente(w.id, { nome: 'Teo', ...base }).expressao).toBe('neutre')
  const lu = db.criaAgente(w.id, { nome: 'Lu', ...base, expressao: 'fier' })
  expect(lu.expressao).toBe('fier')
  expect(db.atualizaAgente(lu.id, { expressao: 'timide' })?.expressao).toBe('timide')
})

test('wiki: cria, busca, atualiza e ordena fixadas primeiro', () => {
  const db = new Banco()
  const p = db.criaPessoa('w@x.y', 'Wil', 'x')
  const w = db.criaWorkspace('Time', p.id)
  const a = db.criaPagina({
    workspaceId: w.id,
    slug: 'clientes',
    titulo: 'Clientes',
    corpo: 'Quem atende o Caio é a Seiva.',
    autorTipo: 'pessoa',
    autorId: p.id,
  })
  const b = db.criaPagina({
    workspaceId: w.id,
    slug: 'estilo',
    titulo: 'Guia de estilo',
    corpo: 'Frases curtas.',
    autorTipo: 'pessoa',
    autorId: p.id,
  })
  expect(db.buscaPaginas(w.id, 'caio').map((x) => x.id)).toEqual([a.id])
  expect(db.paginaPorSlug(w.id, 'estilo')?.id).toBe(b.id)
  db.atualizaPagina(a.id, { fixada: true, editorTipo: 'agente', editorId: null })
  const lista = db.paginas(w.id)
  expect(lista[0]?.id).toBe(a.id)
  expect(lista[0]?.editorTipo).toBe('agente')
})

test('migração 25 renomeia a principal Lia para Seiva e deixa as outras', () => {
  const { b, w } = prepara()
  const mk = (nome: string) =>
    b.criaAgente(w.id, { nome, funcao: '', cor: 'ouro', instrucoes: '', provedor: 'demo', modelo: 'demo' })
  const principal = mk('Lia')
  const outra = mk('Lia 2')
  b.atualizaWorkspace(w.id, { ajustes: { principalId: principal.id } })
  const sql = MIGRACOES.find((m) => m.includes("SET nome = 'Seiva'")) as string
  b.sql.exec(sql)
  expect(b.agente(principal.id)?.nome).toBe('Seiva')
  expect(b.agente(outra.id)?.nome).toBe('Lia 2')
})

describe('permissão do arquivo do banco (#137)', () => {
  test('banco em disco fica só do dono (0600)', async () => {
    const { mkdtempSync, statSync, rmSync } = await import('node:fs')
    const { tmpdir } = await import('node:os')
    const { join } = await import('node:path')
    const dir = mkdtempSync(join(tmpdir(), 'broto-perm-'))
    try {
      const b = new Banco(join(dir, 'broto.db'))
      expect(statSync(join(dir, 'broto.db')).mode & 0o777).toBe(0o600)
      b.sql.close()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

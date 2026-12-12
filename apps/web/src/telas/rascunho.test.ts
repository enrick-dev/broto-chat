import { describe, expect, test } from 'bun:test'
import {
  type Armazem,
  abre,
  apaga,
  apagaDaConta,
  apagaDaConversa,
  CHAVE_ARMAZEM,
  type ChaveRascunho,
  chaveDe,
  daLista,
  EXPIRA_MS,
  guarda,
  leTodos,
  MAXIMO,
  podaSemAcesso,
  quandoFoi,
  trocaDeConversa,
} from './rascunho'

function armazem(): Armazem & { dados: Map<string, string> } {
  const dados = new Map<string, string>()
  return {
    dados,
    getItem: (k) => dados.get(k) ?? null,
    setItem: (k, v) => {
      dados.set(k, v)
    },
    removeItem: (k) => {
      dados.delete(k)
    },
  }
}

const ch = (conversa: string, thread: string | null = null, pessoa = 'ana', ws = 'w1'): ChaveRascunho => ({
  pessoa,
  ws,
  conversa,
  thread,
})
const T0 = new Date(2026, 11, 12, 10, 0).getTime()

describe('chaves', () => {
  test('conta, workspace, conversa e thread separam os rascunhos', () => {
    const a = armazem()
    guarda(a, ch('c1'), 'topo', T0)
    guarda(a, ch('c1', 't1'), 'na thread', T0)
    guarda(a, ch('c1', null, 'beto'), 'do beto', T0)
    guarda(a, ch('c1', null, 'ana', 'w2'), 'outro ws', T0)
    expect(abre(a, ch('c1'), T0)?.texto).toBe('topo')
    expect(abre(a, ch('c1', 't1'), T0)?.texto).toBe('na thread')
    expect(abre(a, ch('c1', null, 'beto'), T0)?.texto).toBe('do beto')
    expect(abre(a, ch('c1', null, 'ana', 'w2'), T0)?.texto).toBe('outro ws')
    expect(abre(a, ch('c2'), T0)).toBeNull()
    expect(chaveDe(ch('c1'))).not.toBe(chaveDe(ch('c1', 't1')))
  })

  test('campo vazio apaga o rascunho', () => {
    const a = armazem()
    guarda(a, ch('c1'), 'oi', T0)
    guarda(a, ch('c1'), '   ', T0)
    expect(abre(a, ch('c1'), T0)).toBeNull()
    expect(a.dados.has(CHAVE_ARMAZEM)).toBe(false)
  })

  test('apagar some só com aquele', () => {
    const a = armazem()
    guarda(a, ch('c1'), 'um', T0)
    guarda(a, ch('c2'), 'dois', T0)
    apaga(a, ch('c1'), T0)
    expect(abre(a, ch('c1'), T0)).toBeNull()
    expect(abre(a, ch('c2'), T0)?.texto).toBe('dois')
  })

  test('texto puro, com quebra de linha, e armazém quebrado vira vazio', () => {
    const a = armazem()
    guarda(a, ch('c1'), 'linha 1\nlinha 2', T0)
    expect(abre(a, ch('c1'), T0)?.texto).toBe('linha 1\nlinha 2')
    a.dados.set(CHAVE_ARMAZEM, '{quebrado')
    expect(leTodos(a, T0)).toEqual({})
  })
})

describe('expiração e limite', () => {
  test('vence em 30 dias', () => {
    const a = armazem()
    guarda(a, ch('c1'), 'velho', T0)
    expect(abre(a, ch('c1'), T0 + EXPIRA_MS)?.texto).toBe('velho')
    expect(abre(a, ch('c1'), T0 + EXPIRA_MS + 1)).toBeNull()
  })

  test('guarda no máximo 100, descartando os mais velhos', () => {
    const a = armazem()
    for (let i = 0; i < MAXIMO + 5; i++) guarda(a, ch(`c${i}`), `t${i}`, T0 + i)
    expect(Object.keys(leTodos(a, T0 + 200))).toHaveLength(MAXIMO)
    for (let i = 0; i < 5; i++) expect(abre(a, ch(`c${i}`), T0 + 200)).toBeNull()
    expect(abre(a, ch('c5'), T0 + 200)?.texto).toBe('t5')
    expect(abre(a, ch(`c${MAXIMO + 4}`), T0 + 200)?.texto).toBe(`t${MAXIMO + 4}`)
  })
})

describe('quando some', () => {
  test('sair da conta apaga todos daquela conta, de qualquer workspace', () => {
    const a = armazem()
    guarda(a, ch('c1'), 'a', T0)
    guarda(a, ch('c2', 't1', 'ana', 'w2'), 'b', T0)
    guarda(a, ch('c1', null, 'beto'), 'do beto', T0)
    apagaDaConta(a, 'ana', T0)
    expect(abre(a, ch('c1'), T0)).toBeNull()
    expect(abre(a, ch('c2', 't1', 'ana', 'w2'), T0)).toBeNull()
    expect(abre(a, ch('c1', null, 'beto'), T0)?.texto).toBe('do beto')
  })

  test('conversa apagada leva o rascunho dela e das threads', () => {
    const a = armazem()
    guarda(a, ch('c1'), 'a', T0)
    guarda(a, ch('c1', 't1'), 'b', T0)
    guarda(a, ch('c2'), 'c', T0)
    apagaDaConversa(a, 'w1', 'c1', T0)
    expect(abre(a, ch('c1'), T0)).toBeNull()
    expect(abre(a, ch('c1', 't1'), T0)).toBeNull()
    expect(abre(a, ch('c2'), T0)?.texto).toBe('c')
  })

  test('sem acesso: some o da conversa que saiu da lista', () => {
    const a = armazem()
    guarda(a, ch('c1'), 'fica', T0)
    guarda(a, ch('c2'), 'sai', T0)
    guarda(a, ch('c3', null, 'ana', 'w2'), 'outro ws', T0)
    podaSemAcesso(a, 'ana', 'w1', new Set(['c1']), T0)
    expect(abre(a, ch('c1'), T0)?.texto).toBe('fica')
    expect(abre(a, ch('c2'), T0)).toBeNull()
    expect(abre(a, ch('c3', null, 'ana', 'w2'), T0)?.texto).toBe('outro ws')
  })
})

describe('troca de conversa', () => {
  test('o texto fica em A e B abre com o rascunho dele, ou vazio', () => {
    const a = armazem()
    guarda(a, ch('B'), 'rascunho de B', T0)
    // digitando em A e trocando para B
    expect(trocaDeConversa(a, ch('A'), 'meio escrito em A', ch('B'), T0)?.texto).toBe('rascunho de B')
    // de B para C, sem rascunho: o campo fica vazio
    expect(trocaDeConversa(a, ch('B'), 'rascunho de B', ch('C'), T0)).toBeNull()
    // voltando para A, o texto está lá
    expect(trocaDeConversa(a, ch('C'), '', ch('A'), T0)?.texto).toBe('meio escrito em A')
  })

  test('a thread troca como uma conversa', () => {
    const a = armazem()
    expect(trocaDeConversa(a, ch('A', 't1'), 'na t1', ch('A', 't2'), T0)).toBeNull()
    expect(trocaDeConversa(a, ch('A', 't2'), '', ch('A', 't1'), T0)?.texto).toBe('na t1')
    expect(abre(a, ch('A'), T0)).toBeNull()
  })

  test('apagar tudo em A antes de sair não deixa rascunho', () => {
    const a = armazem()
    guarda(a, ch('A'), 'oi', T0)
    trocaDeConversa(a, ch('A'), '', ch('B'), T0)
    expect(abre(a, ch('A'), T0)).toBeNull()
  })
})

describe('lista lateral', () => {
  test('só o rascunho do topo, desta pessoa e deste workspace, numa linha', () => {
    const a = armazem()
    guarda(a, ch('c1'), 'primeira\n  segunda', T0)
    guarda(a, ch('c2', 't1'), 'só na thread', T0)
    guarda(a, ch('c3', null, 'beto'), 'do beto', T0)
    const l = daLista(a, 'ana', 'w1', T0)
    expect([...l]).toEqual([['c1', 'primeira segunda']])
  })
})

describe('quando foi', () => {
  const em = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime()
  test('menos de 1 h volta sem aviso', () => {
    expect(quandoFoi(em(12, 9, 30), em(12, 10))).toBeNull()
  })
  test('hoje, ontem, dia da semana e data', () => {
    expect(quandoFoi(em(12, 8, 5), em(12, 10))).toBe('Rascunho de hoje, 08:05')
    expect(quandoFoi(em(11, 18, 40), em(12, 10))).toBe('Rascunho de ontem, 18:40')
    // 12/12/2026 é sábado; 9/12, quarta
    expect(quandoFoi(em(9, 18, 40), em(12, 10))).toBe('Rascunho de quarta, 18:40')
    expect(quandoFoi(em(3, 7, 0), em(12, 10))).toBe('Rascunho de 3 de dez, 07:00')
  })
})

import { Database } from 'bun:sqlite'
import { expect, test } from 'bun:test'
import { consultaFts, fundeRankings, IndiceFts, IndiceHibrido, IndiceVetores } from './indiceMemoria'

const novo = () => new IndiceFts(new Database(':memory:'))

test('consultaFts neutraliza operadores e acentos', () => {
  expect(consultaFts('Café "com" AND leite*')).toBe('"cafe" OR "com" OR "and" OR "leite"')
  expect(consultaFts('!!!')).toBe('')
})

test('busca por texto, por agente, sem acento', async () => {
  const i = novo()
  await i.grava({ id: 'a', agenteId: 'x', texto: 'Prefere café sem açúcar' })
  await i.grava({ id: 'b', agenteId: 'x', texto: 'Reunião toda sexta às 10h' })
  await i.grava({ id: 'c', agenteId: 'y', texto: 'Café com leite' })
  expect((await i.busca('x', 'cafe')).map((a) => a.id)).toEqual(['a'])
  expect((await i.busca('x', 'SEXTA reunião')).map((a) => a.id)).toEqual(['b'])
  expect(await i.busca('x', '')).toEqual([])
})

test('atualiza e remove', async () => {
  const i = novo()
  await i.grava({ id: 'a', agenteId: 'x', texto: 'gosta de chá' })
  await i.grava({ id: 'a', agenteId: 'x', texto: 'gosta de suco' })
  expect(await i.busca('x', 'chá')).toEqual([])
  expect(await i.busca('x', 'suco')).toHaveLength(1)
  await i.remove('a')
  expect(await i.busca('x', 'suco')).toEqual([])
})

test('híbrido: sem vetores é só texto; com vetores funde; falha de vetor não derruba', async () => {
  const sql = new Database(':memory:')
  const txt = new IndiceFts(sql)
  const sem = new IndiceHibrido(txt)
  await sem.grava({ id: 'a', agenteId: 'x', texto: 'gato preto' })
  expect((await sem.busca('x', 'gato')).map((a) => a.id)).toEqual(['a'])

  const emb = {
    vetoriza: async (t: string) => (t.includes('felino') || t.includes('gato') ? [1, 0] : [0, 1]),
  }
  const com = new IndiceHibrido(txt, new IndiceVetores(emb))
  await com.grava({ id: 'b', agenteId: 'x', texto: 'o felino dorme' })
  const ids = (await com.busca('x', 'gato')).map((a) => a.id)
  expect(ids).toContain('b')
  expect(ids).toContain('a')

  const quebrado = new IndiceHibrido(
    txt,
    new IndiceVetores({ vetoriza: async () => Promise.reject(new Error('x')) }),
  )
  expect((await quebrado.busca('x', 'gato')).map((a) => a.id)).toEqual(['a'])
})

test('fundeRankings premia o que aparece nas duas listas', () => {
  const r = fundeRankings([
    [
      { id: 'a', pontos: 1 },
      { id: 'b', pontos: 1 },
    ],
    [{ id: 'b', pontos: 1 }],
  ])
  expect(r[0]?.id).toBe('b')
})

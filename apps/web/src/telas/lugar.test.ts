import { describe, expect, test } from 'bun:test'
import type { Mensagem } from '@broto/tipos'
import { anuncio, decideRolagem, marcou, primeiraNova, quemFalou, resumoChegadas, rotuloBotao } from './lugar'

const msg = (id: string, autorId: string, texto = 'oi', autorTipo: Mensagem['autorTipo'] = 'agente') =>
  ({
    id,
    conversaId: 'c',
    threadId: null,
    autorTipo,
    autorId,
    texto,
    partes: [],
    execucaoId: null,
    criadoEm: 0,
  }) as Mensagem

describe('linha "Novas"', () => {
  const lista = [
    msg('1', 'eu', 'pede', 'pessoa'),
    msg('2', 'davi'),
    msg('3', 'eu', 'ok', 'pessoa'),
    msg('4', 'paula'),
  ]
  test('fica antes da primeira não vista, pulando as minhas', () => {
    expect(primeiraNova(lista, 1, 'eu')).toBe('4')
    expect(primeiraNova(lista, 2, 'eu')).toBe('2')
  })
  test('sem novas ou conversa nunca lida: sem linha', () => {
    expect(primeiraNova(lista, 0, 'eu')).toBeNull()
    expect(primeiraNova([msg('a', 'davi'), msg('b', 'davi')], 2, 'eu')).toBeNull()
    expect(primeiraNova(lista, 9, 'eu')).toBeNull()
  })
})

describe('botão ir para o fim', () => {
  test('quem falou: até dois nomes, depois "e mais N"', () => {
    expect(quemFalou(['Davi'])).toBe('Davi')
    expect(quemFalou(['Davi', 'Paula', 'Davi'])).toBe('Davi e Paula')
    expect(quemFalou(['Davi', 'Paula', 'Tiago'])).toBe('Davi e mais 2')
  })
  test('menção pelo primeiro nome ou nome inteiro', () => {
    expect(marcou(msg('1', 'davi', 'olha isso @enrick'), 'Enrick Souza')).toBe(true)
    expect(marcou(msg('1', 'davi', '@EnrickSouza veja'), 'Enrick Souza')).toBe(true)
    expect(marcou(msg('1', 'davi', '@paula veja'), 'Enrick Souza')).toBe(false)
  })
  test('contador e rótulo para o leitor de tela', () => {
    const nome = (m: Mensagem) => (m.autorId === 'davi' ? 'Davi' : 'Paula')
    const c = resumoChegadas([msg('1', 'davi'), msg('2', 'paula')], nome, 'Enrick')
    expect(c).toEqual({ n: 2, quem: 'Davi e Paula', marcaram: false })
    expect(rotuloBotao(c, false)).toEqual({
      texto: '2 novas',
      aria: 'Ir para as mensagens mais recentes: 2 novas, Davi e Paula',
    })
    const m = resumoChegadas([msg('1', 'davi', '@enrick')], nome, 'Enrick')
    expect(rotuloBotao(m, false).aria).toBe('Ir para as mensagens mais recentes: 1 nova, marcaram você')
    expect(rotuloBotao({ n: 0, quem: '', marcaram: false }, false).texto).toBe('')
    expect(rotuloBotao(c, true).texto).toBe('Fim da resposta')
  })
  test('anúncio junta as chegadas e prefere a menção', () => {
    expect(anuncio(0, null)).toBe('')
    expect(anuncio(1, null)).toBe('1 mensagem nova')
    expect(anuncio(3, null)).toBe('3 mensagens novas')
    expect(anuncio(3, 'Davi')).toBe('Davi marcou você')
  })
})

describe('rolagem', () => {
  const base = {
    noFim: true,
    lendoResposta: false,
    minha: false,
    deAgente: true,
    alturaUltima: 100,
    visivel: 600,
  }
  test('curta gruda no fundo', () => expect(decideRolagem(base)).toBe('fim'))
  test('resposta mais alta que a tela para no começo', () =>
    expect(decideRolagem({ ...base, alturaUltima: 900 })).toBe('inicio'))
  test('lendo a resposta longa ou mais acima: nada se move', () => {
    expect(decideRolagem({ ...base, alturaUltima: 1400, lendoResposta: true })).toBe('fica')
    expect(decideRolagem({ ...base, noFim: false })).toBe('fica')
  })
  test('resposta longa que já abriu no começo não puxa de volta', () =>
    expect(decideRolagem({ ...base, alturaUltima: 1400, jaAbriu: true })).toBe('fim'))
  test('mensagem minha sempre leva ao fim', () =>
    expect(decideRolagem({ ...base, noFim: false, minha: true, deAgente: false })).toBe('fim'))
  test('mensagem longa de pessoa gruda no fundo', () =>
    expect(decideRolagem({ ...base, deAgente: false, alturaUltima: 900 })).toBe('fim'))
})

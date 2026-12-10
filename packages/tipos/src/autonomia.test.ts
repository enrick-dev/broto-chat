import { expect, test } from 'bun:test'
import {
  type Acao,
  type CamadasAutonomia,
  categoriaDe,
  decide,
  modoEfetivo,
  POLITICA_VAZIA,
  POLITICA_WORKSPACE_PADRAO,
  politicaWorkspaceDe,
} from './autonomia'

const acao = (d: Partial<Acao> = {}): Acao => ({
  ferramenta: 'rodar_comando',
  categoria: 'comandos',
  risco: 'medio',
  nivel: 'escrever',
  ...d,
})
const camadas = (d: Partial<CamadasAutonomia> = {}): CamadasAutonomia => ({
  workspace: { ...POLITICA_WORKSPACE_PADRAO, regras: [] },
  setor: null,
  agente: { nome: 'Teo', politica: POLITICA_VAZIA, sempreAprovado: [] },
  ...d,
})

test('categoria: nome pesa mais que o grupo', () => {
  expect(categoriaDe({ nome: 'stripe_create_refund', doApp: true })).toBe('dinheiro')
  expect(categoriaDe({ nome: 'gmail_send_message', doApp: true })).toBe('mensagens')
  expect(categoriaDe({ nome: 'notion_delete_page', doApp: true })).toBe('apagar')
  expect(categoriaDe({ nome: 'notion_create_page', doApp: true })).toBe('apps')
  expect(categoriaDe({ nome: 'cofre_digitar', grupo: 'cofre' })).toBe('segredos')
  expect(categoriaDe({ nome: 'rodar_comando', grupo: 'comandos' })).toBe('comandos')
})

test('modos: do supervisionado ao autônomo', () => {
  const ler = acao({ nivel: 'ler', risco: 'baixo', categoria: 'arquivos', ferramenta: 'ler_arquivo' })
  const escrever = acao({ risco: 'baixo', categoria: 'arquivos', ferramenta: 'escrever_arquivo' })
  const ws = (modo: 'tudo' | 'escrita' | 'arriscado' | 'autonomo') =>
    camadas({ workspace: { ...POLITICA_WORKSPACE_PADRAO, modo, regras: [] } })
  expect(decide(ler, ws('tudo')).decisao).toBe('permitir')
  expect(decide(acao({ nivel: 'ler', categoria: 'internet' }), ws('tudo')).decisao).toBe('perguntar')
  expect(decide(escrever, ws('escrita')).decisao).toBe('perguntar')
  expect(decide(escrever, ws('arriscado')).decisao).toBe('permitir')
  expect(decide(acao(), ws('arriscado')).decisao).toBe('perguntar')
  expect(decide(acao({ risco: 'alto' }), ws('autonomo')).decisao).toBe('permitir')
})

test('camadas: o mais específico define o modo, limitado pelo teto', () => {
  const c = camadas({
    workspace: { ...POLITICA_WORKSPACE_PADRAO, modo: 'tudo', teto: 'arriscado', regras: [] },
    setor: { nome: 'Produto', politica: { ...POLITICA_VAZIA, modo: 'escrita' } },
    agente: { nome: 'Teo', politica: { ...POLITICA_VAZIA, modo: 'autonomo' }, sempreAprovado: [] },
  })
  expect(modoEfetivo(c)).toEqual({ modo: 'arriscado', origem: 'agente', limitado: true })
  const semAgente = { ...c, agente: { ...c.agente, politica: POLITICA_VAZIA } }
  expect(modoEfetivo(semAgente).modo).toBe('escrita')
  const v = decide(acao(), c)
  expect(v.decisao).toBe('perguntar')
  expect(v.motivo).toContain('no teto do workspace')
})

test('regras: negar vence tudo, perguntar vence liberar, de qualquer camada', () => {
  const c = camadas({
    workspace: {
      ...POLITICA_WORKSPACE_PADRAO,
      modo: 'autonomo',
      regras: [
        { alvo: 'cat:dinheiro', decisao: 'perguntar' },
        { alvo: 'cat:apagar', decisao: 'negar' },
      ],
    },
    agente: {
      nome: 'Rui',
      politica: { ...POLITICA_VAZIA, regras: [{ alvo: 'cat:dinheiro', decisao: 'permitir' }] },
      sempreAprovado: ['stripe_delete_customer'],
    },
  })
  const pagar = decide(acao({ categoria: 'dinheiro', ferramenta: 'stripe_refund' }), c)
  expect(pagar.decisao).toBe('perguntar')
  expect(pagar.liberavel).toBe(false)
  expect(pagar.motivo).toBe('Regra do workspace: Dinheiro → sempre pedir ok')
  expect(decide(acao({ categoria: 'apagar', ferramenta: 'stripe_delete_customer' }), c).decisao).toBe('negar')
  expect(decide(acao({ risco: 'alto' }), c).decisao).toBe('permitir')
})

test('liberado sempre e regra de permitir pulam o modo; segredo digitado pede sempre', () => {
  const c = camadas({ agente: { nome: 'Teo', politica: POLITICA_VAZIA, sempreAprovado: ['rodar_comando'] } })
  expect(decide(acao({ risco: 'alto' }), c).decisao).toBe('permitir')
  expect(
    decide(
      acao({ pedePessoa: true, categoria: 'segredos' }),
      camadas({
        workspace: { ...POLITICA_WORKSPACE_PADRAO, modo: 'autonomo', regras: [] },
      }),
    ).decisao,
  ).toBe('perguntar')
})

test('modo temporário vale até a hora e depois volta', () => {
  const agora = 1_000_000
  const c = camadas({
    agente: {
      nome: 'Teo',
      politica: { modo: null, regras: [], temporario: { modo: 'autonomo', ate: agora + 60_000 } },
      sempreAprovado: [],
    },
  })
  expect(decide(acao(), c, agora).decisao).toBe('permitir')
  expect(decide(acao(), c, agora + 120_000).decisao).toBe('perguntar')
})

test('ajuste antigo vira política', () => {
  expect(politicaWorkspaceDe(null, 'nada')).toMatchObject({ modo: 'autonomo', regras: [] })
  expect(politicaWorkspaceDe(null, 'escrita').modo).toBe('escrita')
  expect(politicaWorkspaceDe({ modo: 'tudo' }, 'nada').modo).toBe('tudo')
})

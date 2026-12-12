// Aprovações presas ao pedido (#533): ordem, id e versão, decisão duplicada e pedido expirado.
import { afterEach, describe, expect, test } from 'bun:test'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Banco } from '@broto/db'
import type { Chamada, Pedido, Provedor, Resposta } from './historico'
import { Motor } from './motor'

const pastas: string[] = []
afterEach(() => {
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true })
})

const uso = { entrada: 1, saida: 1 }

/** Primeiro pede os comandos de uma vez; depois só responde. */
function roteiro(comandos: string[]): Provedor & { pedidos: Pedido[] } {
  const pedidos: Pedido[] = []
  return {
    pedidos,
    async responde(p): Promise<Resposta> {
      pedidos.push(p)
      if (pedidos.length > 1) return { texto: 'feito', chamadas: [], uso }
      return {
        texto: '',
        chamadas: comandos.map(
          (comando, i) => ({ id: `c${i + 1}`, nome: 'rodar_comando', argumentos: { comando } }) as Chamada,
        ),
        uso,
      }
    },
  }
}

function cena(comandos: string[]) {
  const dataDir = mkdtempSync(join(tmpdir(), 'broto-aprov-'))
  pastas.push(dataDir)
  const db = new Banco()
  const p = db.criaPessoa('ana@a.com', 'Ana', 'x')
  const w = db.criaWorkspace('Time', p.id)
  const provedor = roteiro(comandos)
  const motor = new Motor({
    db,
    dataDir,
    avisa: () => {},
    chave: () => undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
    provedorDe: () => provedor,
    juntaMs: 0,
  })
  const agente = db.criaAgente(w.id, {
    nome: 'Teo',
    funcao: 'Dev',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    acessos: { comandos: 'escrever' },
    responsavelId: p.id,
  })
  const conversa = motor.direta(w.id, p.id, agente)
  db.criaMensagem({ conversaId: conversa.id, autorTipo: 'pessoa', autorId: p.id, texto: 'rode' })
  const e = db.criaExecucao({
    workspaceId: w.id,
    agenteId: agente.id,
    conversaId: conversa.id,
    pedido: 'rode',
  })
  motor.enfileira(e)
  const ignoradas = () => db.eventos(w.id, 100, { tipo: 'aprovacao.ignorada' })
  return { db, p, w, motor, e, provedor, dataDir, ignoradas }
}

describe('aprovações presas ao pedido (#533)', () => {
  test('decididas fora de ordem, executam na ordem em que foram pedidas', async () => {
    const arq = join(mkdtempSync(join(tmpdir(), 'broto-ordem-')), 'ordem.txt')
    pastas.push(arq.replace(/\/ordem\.txt$/, ''))
    const { db, p, w, motor, e } = cena([`echo um >> ${arq}`, `echo dois >> ${arq}`, `echo tres >> ${arq}`])
    await motor.ocioso()
    expect(db.execucao(e.id)?.estado).toBe('esperando')
    const aps = db.aprovacoesDaExecucao(e.id)
    expect(aps.map((a) => a.chamadaId)).toEqual(['c1', 'c2', 'c3'])
    // decide do último para o primeiro: nada roda antes de todas estarem decididas
    motor.decide(aps[2]?.id ?? '', 'aprovada', p.id, 'celular')
    motor.decide(aps[1]?.id ?? '', 'aprovada', p.id, 'conversa')
    await motor.ocioso()
    expect(db.execucao(e.id)?.estado).toBe('esperando')
    motor.decide(aps[0]?.id ?? '', 'aprovada', p.id, 'caixa')
    await motor.ocioso()
    expect(db.execucao(e.id)?.estado).toBe('pronta')
    expect(readFileSync(arq, 'utf8').trim().split('\n')).toEqual(['um', 'dois', 'tres'])
    expect(db.eventos(w.id, 100, { tipo: 'comando.executado' })).toHaveLength(3)
  })

  test('duas decisões ao mesmo tempo (Conversa e notch) dão uma só execução', async () => {
    const arq = join(mkdtempSync(join(tmpdir(), 'broto-dupla-')), 'vezes.txt')
    pastas.push(arq.replace(/\/vezes\.txt$/, ''))
    const { db, p, w, motor, e, provedor, ignoradas } = cena([`echo vez >> ${arq}`])
    await motor.ocioso()
    const [ap] = db.aprovacoesDaExecucao(e.id)
    const versao = ap?.versao
    // as duas chegam antes de o motor andar
    const a = motor.decide(ap?.id ?? '', 'aprovada', p.id, 'conversa', { versao })
    const b = motor.decide(ap?.id ?? '', 'aprovada', p.id, 'celular', { versao })
    expect(a?.estado).toBe('aprovada')
    expect(b).toBeNull()
    await motor.ocioso()
    expect(db.execucao(e.id)?.estado).toBe('pronta')
    expect(readFileSync(arq, 'utf8').trim().split('\n')).toEqual(['vez'])
    expect(provedor.pedidos).toHaveLength(2)
    expect(db.eventos(w.id, 100, { tipo: 'aprovacao.aprovada' })).toHaveLength(1)
    const [ig] = ignoradas()
    expect(ig?.dados).toMatchObject({ aprovacaoId: ap?.id, motivo: 'ja_resolvida', onde: 'celular' })
  })

  test('decisão duplicada depois de pronta não roda de novo e fica no rastro', async () => {
    const arq = join(mkdtempSync(join(tmpdir(), 'broto-dup-')), 'vezes.txt')
    pastas.push(arq.replace(/\/vezes\.txt$/, ''))
    const { db, p, motor, e, ignoradas } = cena([`echo vez >> ${arq}`])
    await motor.ocioso()
    const [ap] = db.aprovacoesDaExecucao(e.id)
    motor.decide(ap?.id ?? '', 'aprovada', p.id, 'conversa')
    await motor.ocioso()
    // chega atrasada (notch sem rede) e, de quebra, com a decisão contrária
    expect(motor.decide(ap?.id ?? '', 'recusada', p.id, 'celular')).toBeNull()
    await motor.ocioso()
    expect(db.aprovacao(ap?.id ?? '')?.estado).toBe('aprovada')
    expect(readFileSync(arq, 'utf8').trim().split('\n')).toEqual(['vez'])
    expect(ignoradas()[0]?.dados).toMatchObject({
      motivo: 'ja_resolvida',
      tentou: 'recusada',
      estado: 'aprovada',
    })
  })

  test('versão velha não decide e fica no rastro; a versão certa decide', async () => {
    const { db, p, motor, e, ignoradas } = cena(['echo um'])
    await motor.ocioso()
    const [ap] = db.aprovacoesDaExecucao(e.id)
    const vista = ap?.versao ?? ''
    expect(vista).toMatch(/^[0-9a-f]{16}$/)
    // o pedido mudou depois que a pessoa viu (outro comando no lugar)
    db.sql.run('UPDATE aprovacoes SET argumentos = ? WHERE id = ?', [
      JSON.stringify({ comando: 'echo outro' }),
      ap?.id ?? '',
    ])
    const nova = db.aprovacao(ap?.id ?? '')?.versao
    expect(nova).not.toBe(vista)
    expect(motor.decide(ap?.id ?? '', 'aprovada', p.id, 'celular', { versao: vista })).toBeNull()
    expect(db.aprovacao(ap?.id ?? '')?.estado).toBe('pendente')
    expect(db.execucao(e.id)?.estado).toBe('esperando')
    expect(ignoradas()[0]?.dados).toMatchObject({
      motivo: 'versao_velha',
      versaoPedido: nova,
      versaoDecisao: vista,
    })
    expect(motor.decide(ap?.id ?? '', 'aprovada', p.id, 'celular', { versao: nova })?.estado).toBe('aprovada')
  })

  test('decisão para pedido expirado é ignorada e a execução não volta duas vezes', async () => {
    const { db, p, motor, e, provedor, ignoradas } = cena(['echo um'])
    await motor.ocioso()
    const [ap] = db.aprovacoesDaExecucao(e.id)
    expect(motor.expira(ap?.id ?? '')?.estado).toBe('expirada')
    expect(motor.decide(ap?.id ?? '', 'aprovada', p.id, 'conversa', { versao: ap?.versao })).toBeNull()
    await motor.ocioso()
    expect(db.aprovacao(ap?.id ?? '')?.estado).toBe('expirada')
    expect(db.execucao(e.id)?.estado).toBe('pronta')
    expect(provedor.pedidos).toHaveLength(2)
    expect(ignoradas()[0]?.dados).toMatchObject({ motivo: 'ja_resolvida', estado: 'expirada' })
  })

  test('pedido que não existe não decide nada', () => {
    const { motor, p } = cena(['echo um'])
    expect(motor.decide('nao-existe', 'aprovada', p.id)).toBeNull()
  })
})

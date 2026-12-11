import { afterEach, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Banco } from '@broto/db'
import { Motor } from './motor'

const pastas: string[] = []
const motores: Motor[] = []
afterEach(async () => {
  // espera qualquer execução em segundo plano antes de apagar o banco (evita "disk I/O error" solto)
  await Promise.all(motores.splice(0).map((m) => m.ocioso()))
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true })
})

/** Um "processo" do motor sobre o mesmo arquivo de banco: derrubar é abrir outro e largar o antigo. */
function processo(arquivo: string, workerId: string) {
  const db = new Banco(arquivo)
  const dataDir = mkdtempSync(join(tmpdir(), 'broto-reinicio-'))
  pastas.push(dataDir)
  const motor = new Motor({
    db,
    dataDir,
    avisa: () => {},
    chave: () => undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
    workerId,
    leaseMs: 1000,
    juntaMs: 0,
  })
  motores.push(motor)
  return { db, motor }
}

function cena() {
  const dir = mkdtempSync(join(tmpdir(), 'broto-banco-'))
  pastas.push(dir)
  const arquivo = join(dir, 'broto.db')
  const a = processo(arquivo, 'a')
  const p = a.db.criaPessoa('a@b.c', 'Ana', 'x')
  const w = a.db.criaWorkspace('Time', p.id)
  const agente = a.db.criaAgente(w.id, {
    nome: 'Teo',
    funcao: 'Dev',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    acessos: { comandos: 'escrever' },
    responsavelId: p.id,
  })
  const conversa = a.motor.direta(w.id, p.id, agente)
  return { arquivo, a, p, w, agente, conversa }
}

describe('queda e reinício do motor', () => {
  test('execução no meio volta à fila, avisa na conversa, deixa rastro e termina', async () => {
    const { arquivo, a, p, w, agente, conversa } = cena()
    a.db.criaMensagem({ conversaId: conversa.id, autorTipo: 'pessoa', autorId: p.id, texto: 'oi' })
    const e = a.db.criaExecucao({
      workspaceId: w.id,
      agenteId: agente.id,
      conversaId: conversa.id,
      pedido: 'oi',
    })
    // o processo "a" pegou o trabalho e caiu sem renovar o lease
    expect(a.db.pegaDaFila('a', 1000)?.id).toBe(e.id)
    const b = processo(arquivo, 'b')
    expect(b.db.execucao(e.id)?.estado).toBe('rodando')
    b.motor.bate(Date.now() + 5000)
    expect(b.db.execucao(e.id)?.estado).toBe('na_fila')
    const aviso = b.db.mensagens(conversa.id).at(-1)
    expect(aviso?.texto).toContain('reiniciado')
    expect(aviso?.execucaoId).toBe(e.id)
    expect(b.db.eventos(w.id, 500).some((r) => r.tipo === 'execucao.interrompida')).toBe(true)
    await b.motor.ocioso()
    expect(b.db.execucao(e.id)?.estado).toBe('pronta')
    // outra batida não interrompe de novo
    b.motor.bate(Date.now() + 9000)
    expect(b.db.eventos(w.id, 500).filter((r) => r.tipo === 'execucao.interrompida')).toHaveLength(1)
  })

  test('aprovação pendente e mensagem na fila sobrevivem ao reinício', async () => {
    const { arquivo, a, p, w, agente, conversa } = cena()
    a.db.criaMensagem({
      conversaId: conversa.id,
      autorTipo: 'pessoa',
      autorId: p.id,
      texto: 'rode `echo ola`',
    })
    const e = a.db.criaExecucao({
      workspaceId: w.id,
      agenteId: agente.id,
      conversaId: conversa.id,
      pedido: 'rode `echo ola`',
    })
    a.motor.enfileira(e)
    await a.motor.ocioso()
    expect(a.db.execucao(e.id)?.estado).toBe('esperando')
    // chega mais uma mensagem enquanto espera: fica na caixa de entrada
    a.motor.recebe({
      workspaceId: w.id,
      agenteId: agente.id,
      tipo: 'mensagem',
      conversaId: conversa.id,
      texto: 'e depois?',
    })
    // reinício: outro processo, mesmo banco
    const b = processo(arquivo, 'b')
    b.motor.bate()
    expect(b.db.execucao(e.id)?.estado).toBe('esperando')
    const [ap] = b.db.aprovacoes(w.id, 'pendente')
    expect(ap?.ferramenta).toBe('rodar_comando')
    expect(b.db.eventosEntrada(w.id).filter((v) => v.estado === 'pendente')).toHaveLength(1)
    b.motor.decide(ap?.id ?? '', 'aprovada', p.id)
    await b.motor.ocioso()
    expect(b.db.execucao(e.id)?.estado).toBe('pronta')
    expect(b.db.mensagens(conversa.id).some((m) => m.texto.includes('ola'))).toBe(true)
    expect(b.db.eventosEntrada(w.id).some((v) => v.estado === 'pendente')).toBe(false)
  })
})

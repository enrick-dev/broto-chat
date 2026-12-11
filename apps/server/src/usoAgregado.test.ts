/** Uso por modelo, agente e conta (#288): preço versionado e nada de credencial ou e-mail. Sem rede. */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { PRECOS, VERSAO_PRECOS } from '@broto/tipos'
import { criaApp } from './app'
import { criaCifra } from './cifra'

setDefaultTimeout(30_000)

const dir = mkdtempSync(join(tmpdir(), 'broto-uso-agregado-'))
const cfg = config({
  DATA_DIR: dir,
  OLLAMA_URL: 'http://127.0.0.1:1',
  PUBLIC_URL: 'http://broto.test',
  CADASTRO_ABERTO: 'true',
  LIMITE_TENTATIVAS: '1000',
})
const banco = new Banco()
let app: ReturnType<typeof criaApp>

beforeAll(async () => {
  app = criaApp({ config: cfg, db: banco, cifra: await criaCifra('s'.repeat(32)) })
})
afterAll(() => {
  app.motor.encerra()
  rmSync(dir, { recursive: true, force: true })
})

test('agrega por modelo, agente e conta, com custo e versão da tabela, sem e-mail nem chave', async () => {
  let cookie = ''
  // biome-ignore lint/suspicious/noExplicitAny: respostas de teste
  const u = async (metodo: string, caminho: string, corpo?: unknown): Promise<any> => {
    const r = await app.app.request(caminho, {
      method: metodo,
      headers: { 'content-type': 'application/json', cookie },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
    })
    const sc = r.headers.get('set-cookie')
    if (sc) cookie = sc.split(';')[0] ?? ''
    const texto = await r.text()
    let dados = null
    try {
      dados = JSON.parse(texto)
    } catch {}
    return { status: r.status, dados, texto }
  }
  const ws = (
    await u('POST', '/api/conta/cadastro', {
      nome: 'Uso',
      email: 'uso@agregado.test',
      senha: 'senha-bem-longa-1',
    })
  ).dados.workspaces[0].id
  const a = (
    await u('POST', `/api/w/${ws}/agentes`, {
      nome: 'Rui',
      provedor: 'anthropic',
      modelo: 'claude-sonnet-5-5',
    })
  ).dados.agente
  const conta = banco.criaContaIa({
    workspaceId: ws,
    provedor: 'anthropic',
    apelido: 'Pessoal',
    email: 'dono.secreto@exemplo.com',
    plano: 'pro',
    ultimos4: 'ZZ99',
    criadoPor: null,
  })
  const e1 = banco.criaExecucao({ workspaceId: ws, agenteId: a.id, pedido: 'um' })
  banco.atualizaExecucao(e1.id, { tokens: { entrada: 1_000_000, saida: 100_000 }, contaId: conta.id })
  const e2 = banco.criaExecucao({ workspaceId: ws, agenteId: a.id, pedido: 'dois' })
  banco.atualizaExecucao(e2.id, { tokens: { entrada: 1_000_000, saida: 100_000 }, contaId: conta.id })

  expect(banco.execucao(e1.id)?.modelo).toBe('claude-sonnet-5-5')

  const r = await u('GET', `/api/w/${ws}/uso/agregado?dias=7`)
  expect(r.status).toBe(200)
  expect(r.dados.versaoPrecos).toBe(VERSAO_PRECOS)
  expect(r.dados.linhas).toHaveLength(1)
  const l = r.dados.linhas[0]
  expect(l.modelo).toBe('claude-sonnet-5-5')
  expect(l.execucoes).toBe(2)
  expect(l.conta).toEqual({ id: conta.id, apelido: 'Pessoal' })
  // 2 x (1M x 2 + 0,1M x 10) = 6 dólares
  expect(l.custo).toBeCloseTo(6, 6)
  expect(r.texto).not.toContain('dono.secreto')
  expect(r.texto).not.toContain('ZZ99')

  // sem login: não vê
  cookie = ''
  expect((await u('GET', `/api/w/${ws}/uso/agregado`)).status).toBe(401)
})

test('conta de outro workspace não aparece no agregado', async () => {
  let cookie = ''
  // biome-ignore lint/suspicious/noExplicitAny: respostas de teste
  const u = async (metodo: string, caminho: string, corpo?: unknown): Promise<any> => {
    const r = await app.app.request(caminho, {
      method: metodo,
      headers: { 'content-type': 'application/json', cookie },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
    })
    const sc = r.headers.get('set-cookie')
    if (sc) cookie = sc.split(';')[0] ?? ''
    const texto = await r.text()
    let dados = null
    try {
      dados = JSON.parse(texto)
    } catch {}
    return { status: r.status, dados, texto }
  }
  const mk = async (email: string) =>
    (await u('POST', '/api/conta/cadastro', { nome: 'X', email, senha: 'senha-bem-longa-1' })).dados
      .workspaces[0].id as string
  const wsA = await mk('a@alheia.test')
  const wsB = await mk('b@alheia.test')
  const agente = (
    await u('POST', `/api/w/${wsB}/agentes`, {
      nome: 'Bia',
      provedor: 'anthropic',
      modelo: 'claude-sonnet-5-5',
    })
  ).dados.agente
  const alheia = banco.criaContaIa({
    workspaceId: wsA,
    provedor: 'anthropic',
    apelido: 'DeOutro',
    email: 'alheio@exemplo.com',
    plano: 'pro',
    ultimos4: 'AB12',
    criadoPor: null,
  })
  const e = banco.criaExecucao({ workspaceId: wsB, agenteId: agente.id, pedido: 'x' })
  banco.atualizaExecucao(e.id, { tokens: { entrada: 10, saida: 10 }, contaId: alheia.id })
  const r = await u('GET', `/api/w/${wsB}/uso/agregado?dias=7`)
  expect(r.status).toBe(200)
  expect(r.texto).not.toContain('DeOutro')
  expect(r.texto).not.toContain('AB12')
  for (const l of r.dados.linhas) expect(l.conta).toBeNull()
})

test('PRECOS e VERSAO_PRECOS mudam juntos', () => {
  // Mudou a tabela? Atualize VERSAO_PRECOS e este par.
  const impressao = JSON.stringify(Object.entries(PRECOS).sort(([x], [y]) => x.localeCompare(y)))
  expect([VERSAO_PRECOS, impressao]).toEqual([PAR_ESPERADO.versao, PAR_ESPERADO.impressao])
})

const PAR_ESPERADO = {
  versao: '2026-12',
  impressao: '[["claude-haiku-5-5",[0.1,0.5]],["claude-opus-5-5",[4,20]],["claude-sonnet-5-5",[2,10]]]',
}

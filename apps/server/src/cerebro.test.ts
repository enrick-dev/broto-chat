import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { aplicaModelo, REGRAS_CEREBRO_PADRAO } from '@broto/tipos'
import { criaApp } from './app'
import { criaCifra } from './cifra'

const dir = mkdtempSync(join(tmpdir(), 'broto-cerebro-'))
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' })
let app: ReturnType<typeof criaApp>
const banco = new Banco()

beforeAll(async () => {
  app = criaApp({ config: cfg, db: banco, cifra: await criaCifra('z'.repeat(32)) })
})
afterAll(() => {
  app.motor.encerra()
  rmSync(dir, { recursive: true, force: true })
})

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any

const navegador = () => {
  let cookie = ''
  return async (
    metodo: string,
    caminho: string,
    corpo?: unknown,
  ): Promise<{ status: number; dados: Json }> => {
    const r = await app.app.request(caminho, {
      method: metodo,
      headers: { 'content-type': 'application/json', cookie },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
    })
    const sc = r.headers.get('set-cookie')
    if (sc) cookie = sc.split(';')[0] ?? ''
    const tipo = r.headers.get('content-type') ?? ''
    return { status: r.status, dados: tipo.includes('json') ? await r.json() : await r.text() }
  }
}

const eu = navegador()
let ws = ''

describe('cérebro', () => {
  test('pessoa escreve nota com tipo; segredo não entra', async () => {
    const r = await eu('POST', '/api/conta/cadastro', {
      nome: 'Rita',
      email: 'rita@cb.com',
      senha: '12345678',
    })
    ws = r.dados.workspaces[0].id
    const n = await eu('POST', `/api/w/${ws}/wiki`, {
      titulo: 'Aprovação de pedidos',
      tipo: 'regra',
      resumo: 'Pedido acima de R$ 500 passa pelo financeiro',
      corpo: '## Regra\n\nAcima de R$ 500, o financeiro aprova.',
      tags: ['financeiro'],
    })
    expect(n.status).toBe(201)
    expect(n.dados.tipo).toBe('regra')
    const ruim = await eu('POST', `/api/w/${ws}/wiki`, { titulo: 'Acesso', corpo: 'senha: superSecreta123' })
    expect(ruim.status).toBe(400)
    expect(ruim.dados.erro).toContain('senha')
    const busca = (await eu('GET', `/api/w/${ws}/cerebro/busca?q=financeiro aprova`)).dados
    expect(busca[0].id).toBe(n.dados.id)
  })

  test('sugestão de agente: aceitar vale, descartar some', async () => {
    const w = banco.workspace(ws)
    if (!w) throw new Error('sem workspace')
    const s = banco.criaPagina({
      workspaceId: ws,
      slug: 'desconto',
      titulo: 'Desconto',
      tipo: 'regra',
      resumo: 'Até 10%',
      corpo: '## Regra\n\n10%',
      estado: 'sugerida',
      autorTipo: 'agente',
      autorId: null,
    })
    expect((await eu('POST', `/api/w/${ws}/wiki/${s.id}/revisao`, { acao: 'aceitar' })).dados.estado).toBe(
      'ativa',
    )
    const n = banco.paginaPorSlug(ws, 'aprovacao-de-pedidos')
    banco.atualizaPagina(n?.id ?? '', {
      proposta: {
        titulo: 'Aprovação',
        resumo: 'novo',
        corpo: 'novo corpo',
        motivo: 'mudou',
        agenteId: 'x',
        em: 1,
      },
      editorTipo: 'pessoa',
      editorId: null,
    })
    const ok = await eu('POST', `/api/w/${ws}/wiki/${n?.id}/revisao`, { acao: 'aceitar' })
    expect(ok.dados.corpo).toBe('novo corpo')
    expect(ok.dados.proposta).toBeNull()
    const saude = (await eu('GET', `/api/w/${ws}/cerebro/saude`)).dados
    expect(saude.total).toBe(2)
  })

  test('regras: aplicar o modelo de desenvolvimento e proibir uma palavra', async () => {
    const r = { ...aplicaModelo(REGRAS_CEREBRO_PADRAO, 'desenvolvimento'), nuncaGuardar: ['salário'] }
    expect((await eu('PATCH', `/api/w/${ws}`, { ajustes: { cerebro: r } })).status).toBe(200)
    const ruim = await eu('POST', `/api/w/${ws}/wiki`, { titulo: 'Salário do time', corpo: 'x' })
    expect(ruim.status).toBe(400)
    expect(banco.workspace(ws)?.ajustes.cerebro.tipos.some((t) => t.id === 'adr')).toBe(true)
  })

  test('exportar em Markdown e importar de volta (Obsidian)', async () => {
    const ex = (await eu('GET', `/api/w/${ws}/cerebro/exportar`)).dados
    expect(ex.arquivos.length).toBe(2)
    expect(ex.arquivos[0].conteudo).toStartWith('---\ntitle:')
    const im = await eu('POST', `/api/w/${ws}/cerebro/importar`, {
      arquivos: [
        { caminho: 'Runbook/deploy.md', conteudo: '# Deploy\n\n## Passo a passo\n\n1. testes' },
        { caminho: 'Regra/segredo.md', conteudo: 'token ghp_abcdefghijklmnopqrstuvwxyz123456' },
        { caminho: ex.arquivos[0].caminho, conteudo: ex.arquivos[0].conteudo },
      ],
    })
    expect(im.dados).toMatchObject({ criadas: 1, atualizadas: 1 })
    expect(im.dados.recusadas.length).toBe(1)
    expect(banco.paginaPorSlug(ws, 'deploy')?.tipo).toBe('runbook')
  })
})

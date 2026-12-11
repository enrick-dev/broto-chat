import { afterAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Banco, publicaCartao } from '@broto/db'
import { validaCartao } from '@broto/tipos'
import { criaApp } from './app'
import { criaCifra } from './cifra'

const dirs: string[] = []
const apps: ReturnType<typeof criaApp>[] = []
afterAll(() => {
  for (const a of apps) a.motor.encerra()
  for (const d of dirs) rmSync(d, { recursive: true, force: true })
})

const sobe = async (publica = 'http://localhost:3000') => {
  const dir = mkdtempSync(join(tmpdir(), 'broto-cartao-'))
  dirs.push(dir)
  const db = new Banco()
  const a = criaApp({
    config: config({
      DATA_DIR: dir,
      PUBLIC_URL: publica,
      CADASTRO_ABERTO: 'true',
      OLLAMA_URL: 'http://127.0.0.1:1',
    }),
    db,
    cifra: await criaCifra('c'.repeat(32)),
  })
  apps.push(a)
  const r = await a.app.request('/api/conta/cadastro', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: publica },
    body: JSON.stringify({ nome: 'Pessoa Teste', email: 'p@exemplo.com', senha: 'senha-bem-longa-1' }),
  })
  const cookie = (r.headers.get('set-cookie') ?? '').split(';')[0] as string
  const { workspaces } = (await r.json()) as { workspaces: { id: string }[] }
  const ws = workspaces[0]?.id as string
  const pede = async (metodo: string, caminho: string, corpo?: unknown) => {
    const x = await a.app.request(`/api/w/${ws}${caminho}`, {
      method: metodo,
      headers: { 'content-type': 'application/json', cookie, origin: publica },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    })
    return { status: x.status, dados: (await x.json().catch(() => null)) as any }
  }
  return { pede, db, ws }
}

const tabela = (extra: Record<string, unknown> = {}) => ({
  tipo: 'tabela',
  titulo: 'Vendas',
  colunas: ['Mês', 'Valor'],
  linhas: [['maio', '10']],
  ...extra,
})

describe('cartão nativo: esquema (ADR 0032)', () => {
  test('tipo fora do catálogo, limites e versão', () => {
    expect(validaCartao({ tipo: 'html', titulo: 'x' }, 'calculado').ok).toBe(false)
    expect(validaCartao(tabela({ colunas: Array(9).fill('a') }), 'calculado').ok).toBe(false)
    expect(validaCartao(tabela({ linhas: Array(51).fill(['a', 'b']) }), 'calculado').ok).toBe(false)
    expect(validaCartao(tabela({ v: 2 }), 'calculado').ok).toBe(false)
    expect(validaCartao(tabela({ linhas: [['x'.repeat(5000), 'b']] }), 'calculado').ok).toBe(true)
    const grande = validaCartao(
      tabela({ linhas: Array(50).fill(['a', 'b']), extra: 'x'.repeat(70_000) }),
      'calculado',
    )
    expect(grande.ok).toBe(false)
    const acoes = Array(9).fill({ acao: 'ver_na_tela', rotulo: 'Ver', alvo: '/x' })
    expect(validaCartao(tabela({ acoes }), 'calculado').ok).toBe(false)
  })
  test('célula cortada em 500, HTML e script ficam como texto, campo desconhecido some', () => {
    const r = validaCartao(
      tabela({ linhas: [['ab '.repeat(300), '<script>alert(1)</script>']], estilo: 'color:red' }),
      'calculado',
    )
    if (!r.ok || r.cartao.tipo !== 'tabela') throw new Error('esperava tabela')
    expect(r.cartao.linhas[0]?.[0]?.length).toBe(500)
    expect(r.cartao.linhas[0]?.[1]).toBe('<script>alert(1)</script>')
    expect('estilo' in r.cartao).toBe(false)
  })
  test('origem do modelo é ignorada e segredo é ocultado', () => {
    const r = validaCartao(
      tabela({ origem: 'pessoa', linhas: [[`sk-${'x'.repeat(30)}`, '4111 1111 1111 1111']] }),
      'exemplo',
    )
    if (!r.ok || r.cartao.tipo !== 'tabela') throw new Error('esperava tabela')
    expect(r.cartao.origem).toBe('exemplo')
    expect(r.cartao.linhas[0]).toEqual(['[oculto]', '[oculto]'])
  })
  test('ações: só o conjunto fixo, endereço seguro, ids do servidor', () => {
    const ruins = [
      { acao: 'rodar', rotulo: 'x', alvo: 'rm -rf' },
      { acao: 'abrir', rotulo: 'x', alvo: 'javascript:alert(1)' },
      { acao: 'abrir', rotulo: 'x', alvo: 'http://exemplo.com' },
      { acao: 'abrir', rotulo: 'x', alvo: '//exemplo.com' },
      { acao: 'abrir', rotulo: 'x', alvo: 'https://u:s@exemplo.com' },
      { acao: 'ver_na_tela', rotulo: 'x', alvo: 'https://exemplo.com' },
    ]
    for (const a of ruins) expect(validaCartao(tabela({ acoes: [a] }), 'calculado').ok).toBe(false)
    const ok = validaCartao(
      tabela({
        acoes: [{ acaoId: 'forjado', acao: 'abrir', rotulo: 'Abrir', alvo: 'https://exemplo.com/a' }],
      }),
      'calculado',
      () => 'id-1',
    )
    if (!ok.ok) throw new Error('esperava ok')
    expect(ok.cartao.acoes[0]?.acaoId).toBe('id-1')
  })
})

describe('cartão nativo: servidor', () => {
  const prepara = async () => {
    const s_ = await sobe()
    const s = s_
    const lin = s_.db.sql
      .query("SELECT conversa_id FROM participantes WHERE tipo = 'agente' LIMIT 1")
      .get() as {
      conversa_id: string
    }
    const conv = { id: lin.conversa_id }
    const part = s_.db.participantes(conv.id)
    const agente = { id: part.find((x) => x.tipo === 'agente')?.id as string }
    const pessoaId = part.find((x) => x.tipo === 'pessoa')?.id as string
    const publica = (bruto: unknown) =>
      publicaCartao(s.db, {
        workspaceId: s.ws,
        conversaId: conv.id,
        agenteId: agente.id,
        pessoaId,
        bruto,
        origem: 'buscado',
      })
    return { ...s, conv, publica }
  }
  const acoes = [
    { acao: 'abrir', rotulo: 'Abrir', alvo: 'https://exemplo.com/a' },
    { acao: 'aprovar', rotulo: 'Aprovar', alvo: 'apr-1' },
  ]

  test('publica, repete a ação sem efeito duplo e deixa rastro sem conteúdo', async () => {
    const s = await prepara()
    const r = s.publica(tabela({ acoes }))
    if (!r.ok) throw new Error('esperava cartão')
    expect(r.mensagem.partes[0]).toMatchObject({ tipo: 'cartao', cartaoId: r.cartao.id })
    const abrir = r.cartao.cartao.acoes[0]?.acaoId
    const a1 = await s.pede('POST', `/cartoes/${r.cartao.id}/acao`, { acaoId: abrir })
    const a2 = await s.pede('POST', `/cartoes/${r.cartao.id}/acao`, { acaoId: abrir })
    expect(a1.dados).toMatchObject({ acao: 'abrir', abrir: 'https://exemplo.com/a', repetida: false })
    expect(a2.dados).toMatchObject({ abrir: 'https://exemplo.com/a', repetida: true })
    const ev = s.db.eventos(s.ws, 200).filter((e) => e.tipo.startsWith('cartao.'))
    expect(ev.filter((e) => e.tipo === 'cartao.acao')).toHaveLength(1)
    expect(JSON.stringify(ev)).not.toContain('Vendas')
  })

  test('aprovar encaminha, resolve o cartão e recusa outras ações; id forjado e cartão inexistente dão 404', async () => {
    const s = await prepara()
    const r = s.publica(tabela({ acoes }))
    if (!r.ok) throw new Error('esperava cartão')
    const [abrir, aprovar] = r.cartao.cartao.acoes
    const x = await s.pede('POST', `/cartoes/${r.cartao.id}/acao`, { acaoId: aprovar?.acaoId })
    expect(x.dados).toMatchObject({ acao: 'aprovar', encaminhado: 'aprovacao' })
    expect((await s.pede('POST', `/cartoes/${r.cartao.id}/acao`, { acaoId: abrir?.acaoId })).status).toBe(409)
    expect((await s.pede('POST', `/cartoes/${r.cartao.id}/acao`, { acaoId: 'inventado' })).status).toBe(404)
    expect((await s.pede('POST', '/cartoes/nao-existe/acao', { acaoId: 'x' })).status).toBe(404)
  })

  test('cartão expirado recusa e inválido vira texto com aviso', async () => {
    const s = await prepara()
    const r = s.publica(tabela({ acoes }))
    if (!r.ok) throw new Error('esperava cartão')
    s.db.sql.run('UPDATE cartoes SET expira_em = 1 WHERE id = ?', [r.cartao.id])
    const t = await s.pede('POST', `/cartoes/${r.cartao.id}/acao`, {
      acaoId: r.cartao.cartao.acoes[0]?.acaoId,
    })
    expect(t.status).toBe(409)
    const ruim = s.publica({ tipo: 'iframe', titulo: 'x' })
    expect(ruim.ok).toBe(false)
    expect(ruim.mensagem.partes).toEqual([])
    expect(ruim.mensagem.texto).toContain('só em texto')
    expect(s.db.eventos(s.ws, 200).some((e) => e.tipo === 'cartao.recusado')).toBe(true)
  })

  test('cartão de outro workspace é 404', async () => {
    const a = await prepara()
    const b = await prepara()
    const r = a.publica(tabela({ acoes }))
    if (!r.ok) throw new Error('esperava cartão')
    const x = await b.pede('POST', `/cartoes/${r.cartao.id}/acao`, {
      acaoId: r.cartao.cartao.acoes[0]?.acaoId,
    })
    expect(x.status).toBe(404)
    expect((await b.pede('GET', `/cartoes/${r.cartao.id}`)).status).toBe(404)
  })
})

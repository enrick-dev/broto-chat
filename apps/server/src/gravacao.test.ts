import { afterAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { criaApp } from './app'
import { criaCifra } from './cifra'

const dirs: string[] = []
const apps: ReturnType<typeof criaApp>[] = []
afterAll(() => {
  for (const a of apps) a.motor.encerra()
  for (const d of dirs) rmSync(d, { recursive: true, force: true })
})

const sobe = async (publica = 'http://localhost:3000') => {
  const dir = mkdtempSync(join(tmpdir(), 'broto-gravacao-'))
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

const passos = [
  { tipo: 'abrir', alvo: 'https://exemplo.com/login' },
  { tipo: 'digitar', alvo: 'Senha', valor: 'hunter2hunter2', campo: 'password' },
  { tipo: 'digitar', alvo: 'Busca', valor: 'relatório' },
]

describe('gravar tarefa (ADR 0031)', () => {
  test('filtra segredo, aprova como proposta, apaga o bruto e só ativa depois da revisão', async () => {
    const s = await sobe()
    const c = await s.pede('POST', '/gravacoes', { titulo: 'Relatório', passos })
    expect(c.status).toBe(201)
    expect(JSON.stringify(c.dados)).not.toContain('hunter2')
    expect(c.dados.passos[1]).toMatchObject({ valor: '[oculto]', sensivel: true })
    const a = await s.pede('POST', `/gravacoes/${c.dados.id}/aprovar`, { nome: 'relatorio-gravado' })
    expect(a.status).toBe(201)
    expect(a.dados).toMatchObject({ estado: 'proposta', versao: 1 })
    expect(a.dados.instrucao).not.toContain('hunter2')
    expect((await s.pede('GET', `/gravacoes/${c.dados.id}`)).status).toBe(404)
    // proposta não vale para agente nenhum
    expect(s.db.habilidadePorNome(s.ws, 'relatorio-gravado')).toBeNull()
    expect(s.db.habilidades(s.ws).some((h) => h.nome === 'relatorio-gravado')).toBe(false)
    const at = await s.pede('POST', `/habilidades/${a.dados.id}/ativar`)
    expect(at.dados.estado).toBe('ativa')
    expect(s.db.habilidadePorNome(s.ws, 'relatorio-gravado')).not.toBeNull()
    const tipos = s.db.eventos(s.ws, 50).map((e) => e.tipo)
    expect(tipos).toEqual(
      expect.arrayContaining(['gravacao.criada', 'gravacao.aprovada', 'habilidade.ativada']),
    )
  })

  test('descartar apaga e deixa rastro sem conteúdo; expira em 24 horas', async () => {
    const s = await sobe()
    const c = await s.pede('POST', '/gravacoes', { titulo: 'X', passos })
    expect((await s.pede('DELETE', `/gravacoes/${c.dados.id}`)).status).toBe(200)
    expect(s.db.gravacao(c.dados.id)).toBeNull()
    const ev = s.db.eventos(s.ws, 50).find((e) => e.tipo === 'gravacao.descartada')
    expect(JSON.stringify(ev)).not.toContain('relatório')
    const d = await s.pede('POST', '/gravacoes', { titulo: 'Y', passos })
    expect(s.db.expiraGravacoes(Date.now() + 24 * 3600 * 1000 + 1).length).toBe(1)
    expect(s.db.gravacao(d.dados.id)).toBeNull()
  })

  test('servidor remoto não grava', async () => {
    const s = await sobe('https://mac.tailnet.ts.net')
    expect((await s.pede('POST', '/gravacoes', { titulo: 'X', passos })).status).toBe(403)
  })
})

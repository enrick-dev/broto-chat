import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { criaApp } from './app'
import { codigoTotp, confereTotp, novoSegredoTotp, passoTotp } from './auth'
import { criaCifra } from './cifra'

const dir = mkdtempSync(join(tmpdir(), 'broto-conta-'))
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' })
let app: ReturnType<typeof criaApp>
const banco = new Banco()

beforeAll(async () => {
  app = criaApp({ config: cfg, db: banco, cifra: await criaCifra('y'.repeat(32)) })
})
afterAll(() => {
  app.motor.encerra()
  rmSync(dir, { recursive: true, force: true })
})

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any

/** Um navegador: guarda o próprio cookie. */
const navegador = () => {
  let cookie = ''
  return async (
    metodo: string,
    caminho: string,
    corpo?: unknown,
    extra: Record<string, string> = {},
  ): Promise<{ status: number; dados: Json }> => {
    const r = await app.app.request(caminho, {
      method: metodo,
      headers: {
        'content-type': 'application/json',
        cookie,
        'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14) Chrome/140',
        ...extra,
      },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
    })
    const sc = r.headers.get('set-cookie')
    if (sc) cookie = sc.split(';')[0] ?? ''
    const tipo = r.headers.get('content-type') ?? ''
    return { status: r.status, dados: tipo.includes('json') ? await r.json() : await r.text() }
  }
}

const dona = navegador()
const caio = navegador()
let ws = ''

describe('conta, convites e preferências', () => {
  test('TOTP confere o código atual e o vizinho', () => {
    const s = novoSegredoTotp()
    const t = 1_700_000_000_000
    expect(confereTotp(s, codigoTotp(s, t), t)).toBe(true)
    expect(confereTotp(s, codigoTotp(s, t - 30_000), t)).toBe(true)
    expect(confereTotp(s, codigoTotp(s, t - 120_000), t)).toBe(false)
  })

  test('TOTP recusa passo já usado e código fora do formato', () => {
    const s = novoSegredoTotp()
    const t = 1_700_000_000_000
    const agora = Math.floor(t / 30_000)
    expect(passoTotp(s, codigoTotp(s, t), t)).toBe(agora)
    expect(passoTotp(s, codigoTotp(s, t), t, agora)).toBeNull()
    expect(passoTotp(s, codigoTotp(s, t + 30_000), t, agora)).toBe(agora + 1)
    expect(passoTotp(s, codigoTotp(s, t - 30_000), t, agora)).toBeNull()
    expect(passoTotp(s, 'abcdef', t)).toBeNull()
  })

  test('TOTP bate com o vetor da RFC 6238 (SHA-1)', () => {
    // segredo "12345678901234567890" em base32
    const s = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'
    expect(codigoTotp(s, 59_000)).toBe('287082')
    expect(codigoTotp(s, 1_111_111_109_000)).toBe('081804')
  })

  test('cadastro, perfil e idioma', async () => {
    const r = await dona('POST', '/api/conta/cadastro', {
      nome: 'Rita Lopes',
      email: 'rita@ex.com',
      senha: '12345678',
    })
    ws = r.dados.workspaces[0].id
    const p = await dona('PATCH', '/api/conta', { nome: 'Rita L.', idioma: 'en' })
    expect(p.dados.nome).toBe('Rita L.')
    expect(p.dados.idioma).toBe('en')
    expect((await dona('PATCH', '/api/conta', { foto: 'data:text/html;base64,x' })).status).toBe(400)
  })

  test('sessões listam o navegador e um token pessoal entra pela API', async () => {
    const s = await dona('GET', '/api/conta/sessoes')
    expect(s.dados[0].nome).toBe('Chrome no macOS')
    expect(s.dados[0].atual).toBe(true)
    const t = await dona('POST', '/api/conta/tokens', { nome: 'CLI do notebook' })
    expect(t.dados.token).toMatch(/^brt_/)
    expect(t.dados.urlInsegura).toBe(false)
    const anonimo = navegador()
    const r = await anonimo('GET', `/api/w/${ws}`, undefined, { authorization: `Bearer ${t.dados.token}` })
    expect(r.status).toBe(200)
    const lista = await dona('GET', '/api/conta/sessoes')
    const tk = lista.dados.find((x: Json) => x.tipo === 'token')
    expect(tk.nome).toBe('CLI do notebook')
    await dona('DELETE', `/api/conta/sessoes/${tk.id}`)
    expect(
      (await anonimo('GET', `/api/w/${ws}`, undefined, { authorization: `Bearer ${t.dados.token}` })).status,
    ).toBe(401)
  })

  test('dois fatores: liga, pede o código ao entrar, desliga com senha e código', async () => {
    const i = await dona('POST', '/api/conta/dois-fatores/iniciar')
    expect(i.dados.link).toContain('otpauth://totp/')
    expect(
      (await dona('POST', '/api/conta/dois-fatores/ligar', { segredo: i.dados.segredo, codigo: '000000' }))
        .status,
    ).toBe(400)
    // cada passo vale uma vez: liga com o anterior, entra com o atual, desliga com o seguinte
    const ok = await dona('POST', '/api/conta/dois-fatores/ligar', {
      segredo: i.dados.segredo,
      codigo: codigoTotp(i.dados.segredo, Date.now() - 30_000),
    })
    expect(ok.dados.doisFatores).toBe(true)
    // com 2FA ligado, a sessão sozinha não troca o autenticador
    const antes = await dona('GET', '/api/conta')
    const troca = await dona('POST', '/api/conta/dois-fatores/ligar', {
      segredo: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP',
      codigo: codigoTotp('JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP'),
    })
    expect(troca.status).toBe(409)
    expect((await dona('GET', '/api/conta')).dados.pessoa.doisFatores).toBe(antes.dados.pessoa.doisFatores)
    // um código só, para o passo não virar entre o entrar e o repetir (máquina lenta)
    const agora = codigoTotp(i.dados.segredo)
    const outro = navegador()
    const sem = await outro('POST', '/api/conta/entrar', { email: 'rita@ex.com', senha: '12345678' })
    expect(sem.status).toBe(401)
    expect(sem.dados.precisaCodigo).toBe(true)
    const com = await outro('POST', '/api/conta/entrar', {
      email: 'rita@ex.com',
      senha: '12345678',
      codigo: agora,
    })
    expect(com.status).toBe(200)
    // o mesmo código não entra de novo (RFC 6238, 5.2)
    const repetido = await navegador()('POST', '/api/conta/entrar', {
      email: 'rita@ex.com',
      senha: '12345678',
      codigo: agora,
    })
    expect(repetido.status).toBe(401)
    expect(repetido.dados.precisaCodigo).toBe(true)
    expect((await dona('POST', '/api/conta/dois-fatores/desligar', { senha: 'errada00' })).status).toBe(403)
    // só a senha não desliga
    const soSenha = await dona('POST', '/api/conta/dois-fatores/desligar', { senha: '12345678' })
    expect(soSenha.status).toBe(401)
    expect(soSenha.dados.precisaCodigo).toBe(true)
    expect(
      (await dona('POST', '/api/conta/dois-fatores/desligar', { senha: '12345678', codigo: '000000' }))
        .status,
    ).toBe(401)
    // trocar a senha com 2FA ligado também pede o código
    const senhaSemCodigo = await dona('POST', '/api/conta/senha', { atual: '12345678', nova: 'novasenha1' })
    expect(senhaSemCodigo.status).toBe(401)
    expect(senhaSemCodigo.dados.precisaCodigo).toBe(true)
    const off = await dona('POST', '/api/conta/dois-fatores/desligar', {
      senha: '12345678',
      codigo: codigoTotp(i.dados.segredo, Date.now() + 30_000),
    })
    expect(off.status).toBe(200)
    expect(off.dados.doisFatores).toBe(false)
  })

  test('trocar a senha fecha as outras sessões', async () => {
    const outro = navegador()
    await outro('POST', '/api/conta/entrar', { email: 'rita@ex.com', senha: '12345678' })
    expect((await outro('GET', '/api/conta')).dados.pessoa).not.toBeNull()
    expect((await dona('POST', '/api/conta/senha', { atual: 'x', nova: 'novasenha1' })).status).toBe(403)
    expect((await dona('POST', '/api/conta/senha', { atual: '12345678', nova: 'novasenha1' })).status).toBe(
      200,
    )
    expect((await outro('GET', '/api/conta')).dados.pessoa).toBeNull()
    expect((await dona('GET', '/api/conta')).dados.pessoa).not.toBeNull()
  })

  test('trocar a senha mantém tokens e diz quantos; apaga quando a pessoa pede', async () => {
    await dona('POST', '/api/conta/tokens', { nome: 'script' })
    const fica = await dona('POST', '/api/conta/senha', { atual: 'novasenha1', nova: 'novasenha2' })
    expect(fica.status).toBe(200)
    expect(fica.dados.tokensMantidos).toBeGreaterThan(0)
    expect(fica.dados.tokensApagados).toBe(0)
    const sai = await dona('POST', '/api/conta/senha', {
      atual: 'novasenha2',
      nova: 'novasenha1',
      apagarTokens: true,
    })
    expect(sai.dados.tokensApagados).toBeGreaterThan(0)
    expect(sai.dados.tokensMantidos).toBe(0)
  })

  test('convite: link público, cadastro entra no time, papel e saída', async () => {
    const cv = await dona('POST', `/api/w/${ws}/convites`, { email: 'caio@ex.com', cargo: 'membro' })
    expect(cv.status).toBe(201)
    expect(cv.dados.enviado).toBe(false)
    const token = cv.dados.link.split('/convite/')[1]
    const info = await caio('GET', `/api/convite/${token}`)
    expect(info.dados.email).toBe('caio@ex.com')
    const r = await caio('POST', '/api/conta/cadastro', {
      nome: 'Caio',
      email: 'caio@ex.com',
      senha: '12345678',
      convite: token,
    })
    expect(r.dados.workspaces.map((w: Json) => w.id)).toEqual([ws])
    expect((await caio('GET', `/api/convite/${token}`)).status).toBe(404)
    const caioId = r.dados.pessoa.id
    // membro não convida nem muda papel
    expect((await caio('POST', `/api/w/${ws}/convites`, { email: 'z@ex.com' })).status).toBe(403)
    expect((await dona('PATCH', `/api/w/${ws}/membros/${caioId}`, { cargo: 'admin' })).status).toBe(200)
    // a única dona não pode deixar de ser dona
    const eu = (await dona('GET', '/api/conta')).dados.pessoa.id
    expect((await dona('PATCH', `/api/w/${ws}/membros/${eu}`, { cargo: 'membro' })).status).toBe(409)
    expect((await caio('DELETE', `/api/w/${ws}/membros/${caioId}`)).status).toBe(200)
    expect((await caio('GET', `/api/w/${ws}`)).status).toBe(404)
  })

  test('preferências por pessoa', async () => {
    const p = (await dona('GET', `/api/w/${ws}/preferencias`)).dados
    expect(p.notificacoes.tipos.aprovacoes).toBe(true)
    p.conversas.fixadas = ['x1']
    p.notificacoes.silencio = { de: '22:00', ate: '08:00' }
    await dona('PUT', `/api/w/${ws}/preferencias`, p)
    const de_novo = (await dona('GET', `/api/w/${ws}/preferencias`)).dados
    expect(de_novo.conversas.fixadas).toEqual(['x1'])
    expect(de_novo.notificacoes.silencio.de).toBe('22:00')
  })

  test('agente pausado não responde; duplicar copia o jeito', async () => {
    const painel = (await dona('GET', `/api/w/${ws}`)).dados
    const seiva = painel.agentes[0]
    await dona('PATCH', `/api/w/${ws}/agentes/${seiva.id}`, { pausado: true, sitesLiberados: ['github.com'] })
    const conv = painel.conversas.find((c: Json) => c.agenteId === seiva.id)
    await dona('POST', `/api/w/${ws}/conversas/${conv.id}/mensagens`, { texto: 'oi' })
    await app.motor.ocioso()
    const ex = (await dona('GET', `/api/w/${ws}/execucoes`)).dados[0]
    expect(ex.estado).toBe('falhou')
    expect(ex.erro).toContain('pausado')
    const d = await dona('POST', `/api/w/${ws}/agentes/${seiva.id}/duplicar`)
    expect(d.dados.agente.nome).toBe('Seiva 2')
    expect(d.dados.agente.sitesLiberados).toEqual(['github.com'])
    expect(d.dados.agente.pausado).toBe(false)
  })

  test('versões das instruções vêm da auditoria', async () => {
    const seiva = (await dona('GET', `/api/w/${ws}`)).dados.agentes[0]
    await dona('PATCH', `/api/w/${ws}/agentes/${seiva.id}`, { instrucoes: 'Seja breve.' })
    const v = (await dona('GET', `/api/w/${ws}/agentes/${seiva.id}/versoes`)).dados
    expect(v[0].instrucoes).toContain('Ajude no que for preciso')
  })

  test('tarefa com prazo, prioridade, comentário e arquivo', async () => {
    const t = (
      await dona('POST', `/api/w/${ws}/tarefas`, {
        titulo: 'Fechar o beta',
        prazo: Date.now() + 86_400_000,
        prioridade: 'alta',
      })
    ).dados
    expect(t.prioridade).toBe('alta')
    const c = (await dona('POST', `/api/w/${ws}/tarefas/${t.id}/comentarios`, { texto: 'falta o celular' }))
      .dados
    expect(c.comentarios[0].texto).toBe('falta o celular')
    await dona('PATCH', `/api/w/${ws}/tarefas/${t.id}`, { estado: 'feita' })
    await dona('POST', `/api/w/${ws}/tarefas/arquivar-feitas`)
    expect((await dona('GET', `/api/w/${ws}/tarefas`)).dados[0].arquivada).toBe(true)
  })

  test('cofre: validade, escopo sem sobrescrever e histórico', async () => {
    const seiva = (await dona('GET', `/api/w/${ws}`)).dados.agentes[0]
    const it = (
      await dona('POST', `/api/w/${ws}/cofre`, {
        tipo: 'chave',
        nome: 'API_X',
        valor: 'segredo',
        agentes: [seiva.id],
      })
    ).dados
    await dona('PATCH', `/api/w/${ws}/cofre/${it.id}`, { expiraEm: Date.now() + 1000 })
    const depois = (await dona('GET', `/api/w/${ws}/cofre`)).dados.find((x: Json) => x.id === it.id)
    expect(depois.agentes).toEqual([seiva.id])
    expect(depois.expiraEm).toBeGreaterThan(0)
    const h = (await dona('GET', `/api/w/${ws}/cofre/${it.id}/historico`)).dados
    expect(h.map((e: Json) => e.tipo)).toEqual(['cofre.alterado', 'cofre.criado'])
  })

  test('teto do workspace e preços próprios', async () => {
    const w = await dona('PATCH', `/api/w/${ws}`, {
      ajustes: { tetoMensal: 50, precos: { 'modelo-x': { entrada: 1, saida: 2 } } },
    })
    expect(w.dados.ajustes.tetoMensal).toBe(50)
    expect(w.dados.ajustes.precos['modelo-x'].saida).toBe(2)
  })

  test('auditoria filtra por pessoa e período', async () => {
    const eu = (await dona('GET', '/api/conta')).dados.pessoa.id
    const tudo = (await dona('GET', `/api/w/${ws}/auditoria?ator=${eu}`)).dados
    expect(tudo.length).toBeGreaterThan(3)
    expect(tudo.every((e: Json) => e.atorId === eu)).toBe(true)
    expect((await dona('GET', `/api/w/${ws}/auditoria?desde=${Date.now() + 60_000}`)).dados).toEqual([])
  })

  test('exportar e apagar o workspace', async () => {
    const x = await dona('GET', `/api/w/${ws}/exportar`)
    expect(x.dados.formato).toBe('broto.chat/1')
    expect(x.dados.cofre[0].valor).toBeUndefined()
    const novo = (await dona('POST', '/api/workspaces', { nome: 'Outro time' })).dados
    expect((await dona('DELETE', `/api/w/${novo.id}`, { confirma: 'errado' })).status).toBe(400)
    expect((await dona('DELETE', `/api/w/${novo.id}`, { confirma: 'Outro time' })).status).toBe(200)
    expect((await dona('GET', `/api/w/${novo.id}`)).status).toBe(404)
  })
})

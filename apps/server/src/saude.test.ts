import { afterAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import type { SaudeServidor } from '@broto/tipos'
import { criaApp } from './app'
import { criaCifra } from './cifra'
import { comparaVersao, type EntradaSaude, montaSaude, registraVersao } from './saude'

const DIA = 86_400_000
const base: EntradaSaude = {
  versao: '0.2.0',
  canal: 'estavel',
  publicUrl: 'https://broto.exemplo.com',
  versaoRegistrada: { atual: '0.2.0', anterior: '0.1.0', voltou: false, desde: 1 },
  copia: { em: 1_000_000, destino: '/dados/copia.db' },
  disco: { livre: 50 * 1024 ** 3, total: 100 * 1024 ** 3 },
  maquinas: [],
  agora: 1_000_000 + DIA,
}
const linha = (s: SaudeServidor, id: string) => s.linhas.find((l) => l.id === id)

describe('montaSaude', () => {
  test('tudo certo: tudo ok e sem ação', () => {
    const s = montaSaude(base)
    expect(s.estado).toBe('ok')
    expect(s.linhas.every((l) => l.acao === null)).toBe(true)
  })

  test('HTTP em endereço público é problema; local e https são ok', () => {
    expect(linha(montaSaude({ ...base, publicUrl: 'http://broto.exemplo.com' }), 'https')).toMatchObject({
      estado: 'problema',
      acao: { id: 'https' },
    })
    expect(linha(montaSaude({ ...base, publicUrl: 'http://localhost:3000' }), 'https')?.estado).toBe('ok')
  })

  test('cópia: nunca feita é atenção, velha é atenção e muito velha é problema', () => {
    expect(linha(montaSaude({ ...base, copia: null }), 'copia')).toMatchObject({
      estado: 'atencao',
      acao: { id: 'copiar', rotulo: 'Fazer cópia agora' },
    })
    expect(linha(montaSaude({ ...base, agora: base.agora + 4 * DIA }), 'copia')?.estado).toBe('atencao')
    expect(linha(montaSaude({ ...base, agora: base.agora + 9 * DIA }), 'copia')?.estado).toBe('problema')
  })

  test('disco: pouco espaço vira atenção e depois problema', () => {
    const gb = 1024 ** 3
    expect(linha(montaSaude({ ...base, disco: { livre: 10 * gb, total: 100 * gb } }), 'disco')?.estado).toBe(
      'atencao',
    )
    expect(linha(montaSaude({ ...base, disco: { livre: 3 * gb, total: 100 * gb } }), 'disco')?.estado).toBe(
      'problema',
    )
    expect(linha(montaSaude({ ...base, disco: null }), 'disco')?.estado).toBe('atencao')
  })

  test('atualização que voltou é problema', () => {
    const s = montaSaude({
      ...base,
      versaoRegistrada: { atual: '0.1.0', anterior: '0.2.0', voltou: true, desde: 1 },
    })
    expect(linha(s, 'atualizacao')?.estado).toBe('problema')
    expect(s.estado).toBe('problema')
  })

  test('máquinas: ligada na mesma versão ok; versão diferente e desligada atenção; erro problema', () => {
    const m = (id: string, estado: 'ligada' | 'desligada' | 'erro', versao = '0.2.0') => ({
      id,
      nome: id,
      estado,
      erro: estado === 'erro' ? 'sem sinal' : null,
      ultimoSinal: null,
      sistema: { so: 'linux', host: 'h', cpus: 2, memoriaMb: 1, tela: false, navegador: false, versao },
    })
    const s = montaSaude({
      ...base,
      maquinas: [m('a', 'ligada'), m('b', 'ligada', '0.1.0'), m('c', 'desligada'), m('d', 'erro')],
    })
    expect(['a', 'b', 'c', 'd'].map((i) => linha(s, `maquina:${i}`)?.estado)).toEqual([
      'ok',
      'atencao',
      'atencao',
      'problema',
    ])
  })
})

test('comparaVersao', () => {
  expect(comparaVersao('0.2.0', '0.10.0')).toBe(-1)
  expect(comparaVersao('1.0.0', '1.0.0')).toBe(0)
  expect(comparaVersao('1.0.1', '1.0.0-beta')).toBe(1)
})

test('registraVersao guarda a anterior, marca retorno e não repete', () => {
  const db = new Banco()
  expect(registraVersao(db, '0.2.0', 10)).toMatchObject({ anterior: null, voltou: false })
  expect(registraVersao(db, '0.2.0', 20).desde).toBe(10)
  expect(registraVersao(db, '0.3.0', 30)).toMatchObject({ anterior: '0.2.0', voltou: false, desde: 30 })
  expect(registraVersao(db, '0.2.0', 40)).toMatchObject({ anterior: '0.3.0', voltou: true })
  db.fecha()
})

describe('rota /servidor/saude', () => {
  const dir = mkdtempSync(join(tmpdir(), 'broto-saude-'))
  afterAll(() => rmSync(dir, { recursive: true, force: true }))

  async function sobe(extra: Record<string, string> = {}) {
    const cfg = config({
      DATA_DIR: dir,
      OLLAMA_URL: 'http://127.0.0.1:1',
      APP_TOKEN: 'a'.repeat(40),
      CADASTRO_ABERTO: 'true',
      ...extra,
    })
    const r = criaApp({
      disco: () => ({ livre: 50 * 1024 ** 3, total: 100 * 1024 ** 3 }),
      config: cfg,
      db: new Banco(),
      cifra: await criaCifra('s'.repeat(32)),
    })
    const pede = (caminho: string, o: { corpo?: unknown; cookie?: string; metodo?: string } = {}) =>
      r.app.request(caminho, {
        method: o.metodo ?? (o.corpo ? 'POST' : 'GET'),
        headers: { 'content-type': 'application/json', ...(o.cookie ? { cookie: o.cookie } : {}) },
        ...(o.corpo ? { body: JSON.stringify(o.corpo) } : {}),
      })
    const cadastra = async (email: string, convite?: string) => {
      const x = await pede('/api/conta/cadastro', {
        corpo: { nome: 'Pessoa', email, senha: 'senha-bem-longa-1', ...(convite ? { convite } : {}) },
      })
      return {
        cookie: (x.headers.get('set-cookie') ?? '').split(';')[0] as string,
        ws: ((await x.json()) as { workspaces: { id: string }[] }).workspaces[0]?.id as string,
      }
    }
    return { ...r, pede, cadastra }
  }

  test('sem login 401; a dona vê as linhas; membro sem ajustes recebe 403', async () => {
    const s = await sobe()
    expect((await s.pede('/api/w/x/servidor/saude')).status).toBe(401)
    const dona = await s.cadastra('dona@x.com')
    const r = await s.pede(`/api/w/${dona.ws}/servidor/saude`, { cookie: dona.cookie })
    expect(r.status).toBe(200)
    const j = (await r.json()) as SaudeServidor
    expect(j.linhas.map((l) => l.id)).toEqual(
      expect.arrayContaining(['versao', 'atualizacao', 'copia', 'https', 'disco']),
    )

    const cv = await s.pede(`/api/w/${dona.ws}/convites`, {
      cookie: dona.cookie,
      corpo: { email: 'm@x.com', cargo: 'membro' },
    })
    const token = ((await cv.json()) as { link: string }).link.split('/convite/')[1]
    const membro = await s.cadastra('m@x.com', token)
    expect((await s.pede(`/api/w/${dona.ws}/servidor/saude`, { cookie: membro.cookie })).status).toBe(403)
    s.motor.encerra()
  }, 30_000)

  test('problema (HTTP público) cai na caixa de entrada da dona e o health traz a máquina', async () => {
    const s = await sobe({ PUBLIC_URL: 'http://broto.exemplo.com' })
    const dona = await s.cadastra('dona2@x.com')
    const cx = (await (await s.pede(`/api/w/${dona.ws}/caixa`, { cookie: dona.cookie })).json()) as {
      itens: { tipo: string; titulo: string; alvo: { tela: string } }[]
    }
    const item = cx.itens.find((i) => i.tipo === 'servidor')
    expect(item?.titulo).toBe('Servidor: HTTPS')
    expect(item?.alvo).toEqual({ tela: 'servidor' })
    const h = (await (await s.pede('/api/health')).json()) as { maquina: { so: string } }
    expect(typeof h.maquina.so).toBe('string')
    s.motor.encerra()
  }, 30_000)
})

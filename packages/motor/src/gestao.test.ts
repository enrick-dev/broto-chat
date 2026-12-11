import { afterEach, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Banco } from '@broto/db'
import { limpaDadosCofre } from '@broto/tipos'
import { disponiveis } from './ferramentas'
import { aplicaItem, confereItem, desfaz, type GanchosGestao } from './gestao'
import type { Chamada, Pedido, Provedor, Resposta } from './historico'
import { Motor } from './motor'

const pastas: string[] = []
afterEach(() => {
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true })
})

function roteiro(respostas: ((p: Pedido) => Resposta)[]): Provedor & { pedidos: Pedido[] } {
  const pedidos: Pedido[] = []
  return {
    pedidos,
    async responde(p) {
      pedidos.push({ ...p, turnos: structuredClone(p.turnos) })
      const r = respostas[Math.min(pedidos.length - 1, respostas.length - 1)]
      return r ? r(p) : { texto: 'ok', chamadas: [], uso: { entrada: 1, saida: 1 } }
    },
  }
}
const fala = (texto: string) => () => ({ texto, chamadas: [], uso: { entrada: 1, saida: 1 } })
const chama = (nome: string, argumentos: Record<string, unknown>) => (): Resposta => ({
  texto: '',
  chamadas: [{ id: `c${Math.random().toString(36).slice(2, 7)}`, nome, argumentos } as Chamada],
  uso: { entrada: 1, saida: 1 },
})

function cena(provedor: Provedor) {
  const dataDir = mkdtempSync(join(tmpdir(), 'broto-gestao-'))
  pastas.push(dataDir)
  const db = new Banco()
  const dona = db.criaPessoa('rita@a.com', 'Rita', 'x')
  const w = db.criaWorkspace('Time', dona.id)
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
  const novo = (nome: string) =>
    db.criaAgente(w.id, {
      nome,
      funcao: '',
      cor: 'ouro',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'demo',
      responsavelId: dona.id,
    })
  const seiva = novo('Seiva')
  const teo = novo('Teo')
  db.atualizaWorkspace(w.id, { ajustes: { principalId: seiva.id } })
  const conversa = motor.direta(w.id, dona.id, seiva)
  const pede = (texto: string, pessoaId = dona.id) => {
    const e = db.criaExecucao({
      workspaceId: w.id,
      agenteId: seiva.id,
      conversaId: conversa.id,
      pessoaId,
      pedido: texto,
    })
    motor.enfileira(e)
    return e
  }
  return { db, w, dona, seiva, teo, motor, conversa, pede }
}

describe('braço direito', () => {
  test('só o agente principal tem as ferramentas de gestão (sem marcar nada)', async () => {
    const prov = roteiro([fala('ok')])
    const { teo, pede, motor } = cena(prov)
    pede('oi')
    await motor.ocioso()
    const nomes = prov.pedidos[0]?.ferramentas.map((f) => f.nome) ?? []
    expect(nomes).toContain('alterar_agente')
    expect(nomes).toContain('propor_mudancas')
    expect(prov.pedidos[0]?.sistema).toContain('braço direito')
    expect(disponiveis(teo.acessos).some((f) => f.grupo === 'gestao')).toBe(false)
  })

  test('no padrão, mudar outro agente pede ok; aprovado, aplica e entra no histórico', async () => {
    const prov = roteiro([
      chama('alterar_agente', {
        agente: 'Teo',
        mudancas: { modelo: 'claude-sonnet-5-5', provedor: 'anthropic' },
        motivo: 'mais capaz',
      }),
      fala('pronto'),
    ])
    const { db, w, dona, teo, pede, motor } = cena(prov)
    const e = pede('troque o modelo do Teo para o Sonnet')
    await motor.ocioso()
    const [ap] = db.aprovacoes(w.id, 'pendente')
    expect(ap?.motivo).toContain('Gestão do time')
    expect(db.agente(teo.id)?.modelo).toBe('demo')
    motor.decide(ap?.id as string, 'aprovada', dona.id)
    await motor.ocioso()
    expect(db.execucao(e.id)?.estado).toBe('pronta')
    expect(db.agente(teo.id)?.modelo).toBe('claude-sonnet-5-5')
    const [m] = db.mudancas(w.id)
    expect(m).toMatchObject({ alvoId: teo.id, autorTipo: 'agente', emNomeDe: dona.id, motivo: 'mais capaz' })
    expect(m?.antes).toEqual({ modelo: 'demo', provedor: 'demo' })
    // o cartão da mudança vai na resposta, com o id para desfazer
    const partes = db.mensagens(db.execucao(e.id)?.conversaId as string).flatMap((x) => x.partes)
    expect(partes.some((p) => p.tipo === 'mudanca' && p.mudancaId === m?.id)).toBe(true)
    // desfazer volta o valor de antes e também entra no histórico
    desfaz(db, m?.id as string, dona.id, () => {})
    expect(db.agente(teo.id)?.modelo).toBe('demo')
    expect(db.mudanca(m?.id as string)?.desfeitaEm).not.toBeNull()
    expect(db.mudancas(w.id)[0]?.acao).toBe('desfazer')
  })

  test('nunca passa do que a pessoa pode: membro sem permissão não muda o agente de outra pessoa', async () => {
    const prov = roteiro([
      chama('alterar_agente', { agente: 'Teo', mudancas: { pausado: true }, motivo: 'x' }),
      fala('não deu'),
    ])
    const { db, w, teo, pede, motor } = cena(prov)
    const caio = db.criaPessoa('caio@a.com', 'Caio', 'x')
    db.adicionaMembro(w.id, caio.id, 'membro')
    const atual = db.workspace(w.id)?.ajustes.autonomia
    if (atual)
      db.atualizaWorkspace(w.id, { ajustes: { autonomia: { ...atual, modo: 'autonomo', regras: [] } } })
    pede('pause o Teo', caio.id)
    await motor.ocioso()
    expect(db.agente(teo.id)?.pausado).toBe(false)
    expect(JSON.stringify(prov.pedidos[1]?.turnos.at(-1))).toContain('não tem permissão')
    expect(db.mudancas(w.id)).toHaveLength(0)
  })

  test('propor junta várias mudanças sem aplicar nada; criar agente e rotina validam nomes e cron', async () => {
    const prov = roteiro([
      chama('propor_mudancas', {
        titulo: 'Time de vendas',
        porque: 'Hoje ninguém cuida de propostas.',
        itens: [
          {
            tipo: 'criar_agente',
            dados: { nome: 'Max', funcao: 'Vendas', instrucoes: 'Prepare propostas.' },
          },
          { tipo: 'alterar_agente', agente: 'Teo', dados: { funcao: 'Dev e suporte' } },
          {
            tipo: 'criar_rotina',
            agente: 'Teo',
            dados: { nome: 'Bom dia', quando: '0 9 * * 1-5', instrucao: 'resuma' },
          },
        ],
      }),
      chama('propor_mudancas', {
        titulo: 'x',
        porque: 'y',
        itens: [
          { tipo: 'criar_rotina', agente: 'Teo', dados: { nome: 'a', quando: 'toda hora', instrucao: 'b' } },
        ],
      }),
      fala('ok'),
    ])
    const { db, w, teo, pede, motor } = cena(prov)
    pede('organize o time')
    await motor.ocioso()
    const [p] = db.propostas(w.id, 'aberta')
    expect(p?.itens).toHaveLength(3)
    expect(p?.itens[1]).toMatchObject({ tipo: 'alterar_agente', agenteId: teo.id })
    expect(db.agentePorNome(w.id, 'Max')).toBeNull()
    expect(db.mudancas(w.id)).toHaveLength(0)
    // a segunda proposta tinha um cron inválido: nada foi criado e o erro voltou ao agente
    expect(db.propostas(w.id)).toHaveLength(1)
  })

  test('agente somente local não troca para a nuvem pela gestão', () => {
    const { db, w, dona } = cena(roteiro([fala('ok')]))
    const ws = db.workspace(w.id) as NonNullable<ReturnType<typeof db.workspace>>
    const a = db.criaAgente(w.id, {
      nome: 'Loc',
      funcao: '',
      cor: 'ouro',
      instrucoes: '',
      provedor: 'ollama',
      modelo: 'llama3',
    })
    db.atualizaAgente(a.id, { somenteLocal: true })
    const autor = { tipo: 'pessoa' as const, id: dona.id, emNomeDe: dona.id }
    expect(() =>
      aplicaItem(
        db,
        ws,
        { tipo: 'alterar_agente', agenteId: a.id, dados: { provedor: 'anthropic' } },
        autor,
        () => {},
      ),
    ).toThrow('somente local')
    expect(db.agente(a.id)?.provedor).toBe('ollama')
  })

  test('propor_time monta setor e agentes numa proposta só; aplicar põe cada um no setor novo', async () => {
    const prov = roteiro([chama('propor_time', { modelo: 'marketing' }), fala('ok')])
    const { db, w, dona, pede, motor } = cena(prov)
    pede('monte um time de marketing')
    await motor.ocioso()
    const [p] = db.propostas(w.id, 'aberta')
    expect(p?.itens.map((i) => i.tipo)).toEqual(['criar_setor', 'criar_agente', 'criar_agente'])
    // nada muda antes de aplicar
    expect(db.agentePorNome(w.id, 'Max')).toBeNull()
    expect(db.setores(w.id)).toHaveLength(0)
    const ws = db.workspace(w.id) as NonNullable<ReturnType<typeof db.workspace>>
    for (const item of p?.itens ?? [])
      aplicaItem(db, ws, item, { tipo: 'pessoa', id: dona.id, emNomeDe: dona.id }, () => {})
    const setor = db.setores(w.id).find((s) => s.nome === 'Marketing')
    expect(setor).toBeTruthy()
    expect(db.agentePorNome(w.id, 'Max')?.setorId).toBe(setor?.id)
    expect(db.agentePorNome(w.id, 'Rui')?.setorId).toBe(setor?.id)
  })

  test('propor_time deixa de fora quem já existe e recusa modelo desconhecido', async () => {
    const prov = roteiro([
      chama('propor_time', { modelo: 'circo' }),
      chama('propor_time', { modelo: 'desenvolvimento' }),
      fala('ok'),
    ])
    const { db, w, pede, motor } = cena(prov)
    db.criaAgente(w.id, {
      nome: 'Paula',
      funcao: 'PM',
      cor: 'ouro',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'demo',
    })
    pede('monte um time')
    await motor.ocioso()
    expect(JSON.stringify(prov.pedidos[1]?.turnos.at(-1))).toContain('modelo: um de')
    const [p] = db.propostas(w.id, 'aberta')
    const nomes = p?.itens.map((i) => (i.tipo === 'criar_agente' ? i.dados.nome : i.tipo))
    expect(nomes).toEqual(['criar_setor', 'Bia'])
  })

  test('mandar_fazer cria a tarefa já começada na caixa do outro agente', async () => {
    const prov = roteiro([
      chama('mandar_fazer', { agentes: ['Teo'], titulo: 'Revisar PR', pedido: 'olhe o PR 12' }),
      fala('mandei'),
    ])
    const { db, w, teo, pede, motor } = cena(prov)
    pede('peça ao Teo para revisar o PR 12')
    await motor.ocioso()
    const [t] = db.tarefas(w.id)
    expect(t).toMatchObject({ titulo: 'Revisar PR', agenteId: teo.id })
    expect(db.execucoes(w.id).some((x) => x.agenteId === teo.id && x.tarefaId === t?.id)).toBe(true)
  })
})

describe('braço direito: pessoas, cargos, setores, cofre, apps e máquinas', () => {
  const pessoa = (id: string) => ({ tipo: 'pessoa' as const, id, emNomeDe: id })

  test('ninguém dá o que não tem, e o papel de dono não passa pela gestão', () => {
    const { db, w, dona } = cena(roteiro([]))
    const ws = db.workspace(w.id) as NonNullable<ReturnType<typeof db.workspace>>
    const rh = db.criaCargoTime(w.id, {
      nome: 'RH',
      cor: 'bleu',
      descricao: '',
      permissoes: ['pessoas.gerenciar', 'cargos.gerenciar'],
    })
    const caio = db.criaPessoa('caio@a.com', 'Caio', 'x')
    db.adicionaMembro(w.id, caio.id, 'membro')
    db.mudaCargosDoMembro(w.id, caio.id, [rh.id])
    const cria = (permissoes: string[]) =>
      confereItem(db, ws, { tipo: 'criar_cargo', dados: { nome: 'Novo', permissoes } as never }, caio.id)
    expect(() => cria(['custos.ver'])).toThrow('não pode dar')
    expect(() => cria(['pessoas.gerenciar'])).not.toThrow()
    // dar a alguém um cargo com mais do que eu tenho também não
    const fin = db.criaCargoTime(w.id, {
      nome: 'Fin',
      cor: 'bleu',
      descricao: '',
      permissoes: ['custos.ver'],
    })
    const ana = db.criaPessoa('ana@a.com', 'Ana', 'x')
    db.adicionaMembro(w.id, ana.id, 'membro')
    const muda = (dados: Record<string, unknown>) =>
      confereItem(db, ws, { tipo: 'alterar_pessoa', pessoaId: ana.id, alvo: 'Ana', dados }, caio.id)
    expect(() => muda({ cargos: [fin.id] })).toThrow('não pode dar')
    expect(() => muda({ cargos: [rh.id] })).not.toThrow()
    expect(() => muda({ cargo: 'admin' })).toThrow('só quem é dono')
    // nem a dona tira um dono (nem a si mesma) por aqui
    const remove = (id: string, quem: string) =>
      confereItem(db, ws, { tipo: 'remover_pessoa', pessoaId: id, alvo: '?' }, quem)
    expect(() => remove(dona.id, dona.id)).toThrow('tela')
    expect(() => remove(ana.id, caio.id)).not.toThrow()
  })

  test('apagar cargo e setor e desfazer devolve os dois para quem tinha', () => {
    const { db, w, dona, teo } = cena(roteiro([]))
    const ws = db.workspace(w.id) as NonNullable<ReturnType<typeof db.workspace>>
    const ct = db.criaCargoTime(w.id, {
      nome: 'Vendas',
      cor: 'bleu',
      descricao: '',
      permissoes: ['custos.ver'],
    })
    const st = db.criaSetor(w.id, { nome: 'Comercial', cor: 'ouro', responsavelId: dona.id })
    const ana = db.criaPessoa('ana@a.com', 'Ana', 'x')
    db.adicionaMembro(w.id, ana.id, 'membro')
    db.mudaCargosDoMembro(w.id, ana.id, [ct.id])
    db.atualizaAgente(teo.id, { setorId: st.id })
    const m1 = aplicaItem(
      db,
      ws,
      { tipo: 'apagar_cargo', cargoId: ct.id, alvo: ct.nome },
      pessoa(dona.id),
      () => {},
    )
    const m2 = aplicaItem(
      db,
      ws,
      { tipo: 'apagar_setor', setorId: st.id, alvo: st.nome },
      pessoa(dona.id),
      () => {},
    )
    expect(db.cargosTime(w.id)).toHaveLength(0)
    expect(db.agente(teo.id)?.setorId).toBeNull()
    expect(db.membro(w.id, ana.id)?.cargos).toEqual([])
    desfaz(db, m1.id, dona.id, () => {})
    desfaz(db, m2.id, dona.id, () => {})
    const [novoCargo] = db.cargosTime(w.id)
    expect(novoCargo).toMatchObject({ nome: 'Vendas', permissoes: ['custos.ver'] })
    expect(db.membro(w.id, ana.id)?.cargos).toEqual([novoCargo?.id as string])
    const [novoSetor] = db.setores(w.id)
    expect(novoSetor?.nome).toBe('Comercial')
    expect(db.agente(teo.id)?.setorId).toBe(novoSetor?.id)
  })

  test('tirar alguém do time e desfazer devolve papel, cargos, setores e o que vê', () => {
    const { db, w, dona } = cena(roteiro([]))
    const ws = db.workspace(w.id) as NonNullable<ReturnType<typeof db.workspace>>
    const ct = db.criaCargoTime(w.id, { nome: 'Vendas', cor: 'bleu', descricao: '', permissoes: [] })
    const st = db.criaSetor(w.id, { nome: 'Comercial', cor: 'ouro' })
    const ana = db.criaPessoa('ana@a.com', 'Ana', 'x')
    db.adicionaMembro(w.id, ana.id, 'admin')
    db.mudaCargosDoMembro(w.id, ana.id, [ct.id])
    db.mudaVisaoDoMembro(w.id, ana.id, { setores: [st.id], escopo: 'setores' })
    const m = aplicaItem(
      db,
      ws,
      { tipo: 'remover_pessoa', pessoaId: ana.id, alvo: 'Ana' },
      pessoa(dona.id),
      () => {},
    )
    expect(db.membro(w.id, ana.id)).toBeNull()
    expect(m.acao).toBe('apagar')
    desfaz(db, m.id, dona.id, () => {})
    expect(db.membro(w.id, ana.id)).toMatchObject({
      cargo: 'admin',
      cargos: [ct.id],
      setores: [st.id],
      escopo: 'setores',
    })
  })

  test('convite manda o e-mail pelo gancho e desfazer cancela o convite', () => {
    const { db, w, dona } = cena(roteiro([]))
    const ws = db.workspace(w.id) as NonNullable<ReturnType<typeof db.workspace>>
    const mandados: string[] = []
    const ganchos: GanchosGestao = { convidou: (c) => mandados.push(c.email) }
    const item = { tipo: 'convidar_pessoa' as const, dados: { email: 'bia@a.com', cargo: 'membro' as const } }
    confereItem(db, ws, item, dona.id)
    const m = aplicaItem(db, ws, item, pessoa(dona.id), () => {}, ganchos)
    expect(mandados).toEqual(['bia@a.com'])
    expect(db.convites(w.id)).toHaveLength(1)
    desfaz(db, m.id, dona.id, () => {})
    expect(db.convites(w.id)).toHaveLength(0)
  })

  test('cofre: o segredo nunca passa; quem usa muda e volta; apagar não volta', () => {
    const { db, w, dona, teo } = cena(roteiro([]))
    const ws = db.workspace(w.id) as NonNullable<ReturnType<typeof db.workspace>>
    expect(() => limpaDadosCofre({ valor: 'abc' })).toThrow('só mudam pela tela')
    const it = db.criaItemCofre(
      {
        workspaceId: w.id,
        tipo: 'chave',
        nome: 'GITHUB_TOKEN',
        site: '',
        usuario: '',
        descricao: '',
        agentes: null,
        criadoPor: dona.id,
      },
      'cifrado',
    )
    const m = aplicaItem(
      db,
      ws,
      { tipo: 'alterar_cofre', itemId: it.id, alvo: it.nome, dados: { agentes: [teo.id] } },
      pessoa(dona.id),
      () => {},
    )
    expect(db.itemCofre(it.id)?.agentes).toEqual([teo.id])
    desfaz(db, m.id, dona.id, () => {})
    expect(db.itemCofre(it.id)?.agentes).toBeNull()
    const ap = aplicaItem(
      db,
      ws,
      { tipo: 'apagar_cofre', itemId: it.id, alvo: it.nome },
      pessoa(dona.id),
      () => {},
    )
    expect(db.itemCofre(it.id)).toBeNull()
    expect(() => desfaz(db, ap.id, dona.id, () => {})).toThrow('não volta')
  })

  test('pelo agente: cria cargo direto; apagar um app sem volta só vai por proposta', async () => {
    const prov = roteiro([
      chama('gerir_cargos', {
        acao: 'criar',
        dados: { nome: 'Financeiro', permissoes: ['custos.ver'] },
        motivo: 'pediu',
      }),
      chama('gerir_apps', { acao: 'apagar', app: 'GitHub', motivo: 'não usa' }),
      chama('propor_mudancas', {
        titulo: 'Limpar apps',
        porque: 'ninguém usa',
        itens: [{ tipo: 'apagar_conexao', app: 'GitHub' }],
      }),
      chama('gerir_apps', { acao: 'desligar', app: 'GitHub', motivo: 'pausa' }),
      fala('ok'),
    ])
    const { db, w, pede, motor } = cena(prov)
    const cx = db.criaConexao({
      workspaceId: w.id,
      app: 'github',
      nome: 'GitHub',
      slug: 'github',
      transporte: 'http',
      url: 'https://x',
      args: [],
      autenticacao: 'nenhuma',
    })
    const atual = db.workspace(w.id)?.ajustes.autonomia
    if (atual)
      db.atualizaWorkspace(w.id, { ajustes: { autonomia: { ...atual, modo: 'autonomo', regras: [] } } })
    pede('organize os acessos')
    await motor.ocioso()
    expect(db.cargosTime(w.id).map((c) => c.nome)).toEqual(['Financeiro'])
    expect(JSON.stringify(prov.pedidos[2]?.turnos.at(-1))).toContain('propor_mudancas')
    const [p] = db.propostas(w.id, 'aberta')
    expect(p?.itens[0]).toMatchObject({ tipo: 'apagar_conexao', conexaoId: cx.id, alvo: 'GitHub' })
    expect(db.conexao(cx.id)?.estado).toBe('desligada')
    const tipos = db.mudancas(w.id).map((m) => m.alvoTipo)
    expect(tipos).toEqual(['conexao', 'cargo'])
  })
})

describe('braço direito: canais', () => {
  test('criar canal passa pela autonomia, entra todo mundo mais os agentes e desfaz', async () => {
    const prov = roteiro([
      chama('gerir_canais', {
        acao: 'criar',
        nome: '#Vendas Time',
        tema: 'Propostas e clientes',
        entram: ['@Teo'],
        motivo: 'time de vendas precisa de um lugar',
      }),
      fala('criei'),
    ])
    const { db, w, dona, teo, pede, motor } = cena(prov)
    pede('crie um canal para vendas')
    await motor.ocioso()
    // gestão do time pede ok no padrão: nada criado antes de aprovar
    const [ap] = db.aprovacoes(w.id, 'pendente')
    expect(ap?.motivo).toContain('Gestão do time')
    expect(db.canais(w.id).some((c) => c.nome === 'vendas-time')).toBe(false)
    motor.decide(ap?.id as string, 'aprovada', dona.id)
    await motor.ocioso()
    const canal = db.canais(w.id).find((c) => c.nome === 'vendas-time')
    expect(canal?.descricao).toBe('Propostas e clientes')
    const membros = db.participantes(canal?.id as string)
    expect(membros).toContainEqual({ tipo: 'pessoa', id: dona.id })
    expect(membros).toContainEqual({ tipo: 'agente', id: teo.id })
    const [m] = db.mudancas(w.id)
    expect(m).toMatchObject({ alvoTipo: 'canal', acao: 'criar', alvoNome: 'vendas-time' })
    expect(m?.depois.entram).toContain('@Teo')
    desfaz(db, m?.id as string, dona.id, () => {})
    expect(db.conversa(canal?.id as string)).toBeNull()
  })

  test('alterar canal muda nome, tema e membros e desfazer volta tudo', () => {
    const { db, w, dona, teo } = cena(roteiro([]))
    const ws = db.workspace(w.id) as NonNullable<ReturnType<typeof db.workspace>>
    const c = db.criaConversa(w.id, 'canal', 'geral', [{ tipo: 'pessoa', id: dona.id }], {
      descricao: 'Tudo',
    })
    const autor = { tipo: 'pessoa' as const, id: dona.id, emNomeDe: dona.id }
    const item = {
      tipo: 'alterar_canal' as const,
      conversaId: c.id,
      alvo: 'geral',
      dados: { nome: 'avisos', descricao: 'Só avisos', entram: [{ tipo: 'agente' as const, id: teo.id }] },
    }
    confereItem(db, ws, item, dona.id)
    const m = aplicaItem(db, ws, item, autor, () => {})
    expect(db.conversa(c.id)).toMatchObject({ nome: 'avisos', descricao: 'Só avisos' })
    expect(db.participantes(c.id)).toContainEqual({ tipo: 'agente', id: teo.id })
    expect(m.antes).toMatchObject({ nome: 'geral', descricao: 'Tudo' })
    desfaz(db, m.id, dona.id, () => {})
    expect(db.conversa(c.id)).toMatchObject({ nome: 'geral', descricao: 'Tudo' })
    expect(db.participantes(c.id)).not.toContainEqual({ tipo: 'agente', id: teo.id })
  })

  test('nome repetido e quem não tem permissão no canal são barrados', () => {
    const { db, w, dona } = cena(roteiro([]))
    const ws = db.workspace(w.id) as NonNullable<ReturnType<typeof db.workspace>>
    db.criaConversa(w.id, 'canal', 'geral', [{ tipo: 'pessoa', id: dona.id }])
    const outro = db.criaConversa(w.id, 'canal', 'dev', [{ tipo: 'pessoa', id: dona.id }])
    expect(() => confereItem(db, ws, { tipo: 'criar_canal', dados: { nome: 'Geral' } }, dona.id)).toThrow(
      'já existe o canal',
    )
    const caio = db.criaPessoa('caio@a.com', 'Caio', 'x')
    db.adicionaMembro(w.id, caio.id, 'membro')
    const apaga = { tipo: 'apagar_canal' as const, conversaId: outro.id, alvo: 'dev' }
    expect(() => confereItem(db, ws, apaga, caio.id)).toThrow('permissão')
    // uma exceção do canal dá a quem não tinha o direito de gerenciar
    db.atualizaConversa(outro.id, { permissoes: [{ alvo: `pessoa:${caio.id}`, gerenciar: 'permitir' }] })
    expect(() => confereItem(db, ws, apaga, caio.id)).not.toThrow()
  })

  test('apagar canal nunca é direto: só por proposta, aplicada por uma pessoa, sem volta', async () => {
    const prov = roteiro([
      chama('gerir_canais', { acao: 'apagar', canal: 'velho', motivo: 'ninguém usa' }),
      chama('propor_mudancas', {
        titulo: 'Limpar canais',
        porque: 'O #velho não é usado.',
        itens: [{ tipo: 'apagar_canal', canal: 'velho' }],
      }),
      fala('proposto'),
    ])
    const { db, w, dona, pede, motor } = cena(prov)
    const atual = db.workspace(w.id)?.ajustes.autonomia
    if (atual)
      db.atualizaWorkspace(w.id, { ajustes: { autonomia: { ...atual, modo: 'autonomo', regras: [] } } })
    const velho = db.criaConversa(w.id, 'canal', 'velho', [{ tipo: 'pessoa', id: dona.id }])
    pede('apague o canal velho')
    await motor.ocioso()
    expect(JSON.stringify(prov.pedidos[1]?.turnos.at(-1))).toContain('propor_mudancas')
    expect(db.conversa(velho.id)).not.toBeNull()
    const [p] = db.propostas(w.id, 'aberta')
    expect(p?.itens[0]).toMatchObject({ tipo: 'apagar_canal', alvo: 'velho' })
    const ws = db.workspace(w.id) as NonNullable<ReturnType<typeof db.workspace>>
    const m = aplicaItem(
      db,
      ws,
      p?.itens[0] as NonNullable<typeof p>['itens'][number],
      { tipo: 'pessoa', id: dona.id, emNomeDe: dona.id },
      () => {},
    )
    expect(db.conversa(velho.id)).toBeNull()
    expect(() => desfaz(db, m.id, dona.id, () => {})).toThrow('não volta')
  })
})

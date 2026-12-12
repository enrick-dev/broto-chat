import {
  type Acesso,
  type Agente,
  acessoEfetivo,
  type CamadasAutonomia,
  type Conexao,
  chaveApp,
  type EscopoEfetivo,
  GRUPOS_FERRAMENTAS,
  type Id,
  type ItemEscopo,
  type ItemForaDoEscopo,
  type Maquina,
  nomeCategoria,
  type ReducoesEscopo,
  rotuloSeguro,
} from '@broto/tipos'

/**
 * O escopo efetivo de um agente numa conversa (#562): o que ele pode mexer e o que não pode,
 * com a mesma regra de acesso que o motor usa para montar as ferramentas da execução. Funções
 * puras, sem banco e sem rede. O servidor busca as entradas e chama (#561).
 */

export interface EntradaEscopo {
  agente: Pick<Agente, 'id' | 'acessos' | 'maquinaId'>
  /** o agente principal do workspace (a gestão é dele sem marcar nada) */
  principalId: Id | null
  /** as conexões do workspace; só as ligadas contam */
  conexoes: Pick<Conexao, 'id' | 'nome' | 'estado'>[]
  /** a máquina do agente, quando tem */
  maquina: Pick<Maquina, 'id' | 'nome'> | null
  /** camadas de autonomia: regras "nunca" viram itens do que não pode */
  camadas?: CamadasAutonomia | null
  /** o que esta conversa já tirou do agente */
  reducoes?: ReducoesEscopo
}

/** Acesso como o motor enxerga: sem valor é "nenhum", menos a gestão do principal. */
function acessoNoMotor(e: EntradaEscopo, grupo: string): Acesso {
  if (grupo === 'gestao') return acessoEfetivo(e.agente, grupo, e.principalId)
  return e.agente.acessos[grupo] ?? 'nenhum'
}

const comNivel = (nome: string, a: Acesso) => (a === 'ler' ? `${nome} (só ler)` : nome)

/** O escopo efetivo, já com as reduções desta conversa aplicadas. */
export function escopoEfetivo(e: EntradaEscopo): EscopoEfetivo {
  const pode: ItemEscopo[] = []
  const naoPode: ItemForaDoEscopo[] = []
  const temMaquina = Boolean(e.agente.maquinaId && e.maquina && e.maquina.id === e.agente.maquinaId)

  const arquivos = acessoNoMotor(e, 'arquivos')
  if (arquivos !== 'nenhum')
    pode.push({ chave: 'pasta', tipo: 'pasta', rotulo: comNivel('Pasta do agente', arquivos) })
  else naoPode.push({ chave: 'pasta', rotulo: 'Pasta do agente' })

  if (temMaquina && e.maquina)
    pode.push({ chave: `maquina:${e.maquina.id}`, tipo: 'maquina', rotulo: rotuloSeguro(e.maquina.nome) })

  for (const g of GRUPOS_FERRAMENTAS) {
    if (g.id === 'arquivos') continue
    const a = acessoNoMotor(e, g.id)
    // sem máquina, nada de tela nem navegador (igual ao motor)
    if (a === 'nenhum' || (g.id === 'computador' && !temMaquina))
      naoPode.push({ chave: `grupo:${g.id}`, rotulo: g.nome })
    else pode.push({ chave: `grupo:${g.id}`, tipo: 'ferramenta', rotulo: comNivel(g.nome, a) })
  }

  for (const c of e.conexoes) {
    if (c.estado !== 'ligada') continue
    const chave = chaveApp(c.id)
    const a = e.agente.acessos[chave] ?? 'nenhum'
    if (a === 'nenhum') naoPode.push({ chave, rotulo: rotuloSeguro(c.nome) })
    else pode.push({ chave, tipo: 'conta', rotulo: comNivel(rotuloSeguro(c.nome), a) })
  }

  const camadas = e.camadas
  if (camadas) {
    const regras = [
      ...camadas.workspace.regras,
      ...(camadas.setor?.politica.regras ?? []),
      ...camadas.agente.politica.regras,
    ]
    const vistas = new Set<string>()
    for (const r of regras) {
      if (r.decisao !== 'negar' || vistas.has(r.alvo)) continue
      vistas.add(r.alvo)
      const alvo = r.alvo.startsWith('cat:')
        ? nomeCategoria(r.alvo.slice(4))
        : r.alvo.slice('ferramenta:'.length)
      naoPode.push({ chave: `regra:${r.alvo}`, rotulo: rotuloSeguro(alvo) })
    }
  }

  const reduzidas = new Set(e.reducoes ?? [])
  return {
    pode: pode.filter((i) => !reduzidas.has(i.chave)),
    naoPode: [
      ...pode
        .filter((i) => reduzidas.has(i.chave))
        .map((i) => ({
          chave: i.chave,
          rotulo: i.rotulo.replace(/ \(só ler\)$/, ''),
          reduzido: true as const,
        })),
      ...naoPode,
    ],
  }
}

export type ResultadoReducao =
  | { ok: true; reducoes: ReducoesEscopo }
  | { ok: false; motivo: string; reducoes: ReducoesEscopo }

/**
 * Tira uma chave do escopo desta conversa. Só aceita o que o agente pode agora; nunca devolve
 * nada que já foi tirado (ampliar vai pelo cartão de aprovação, #166).
 */
export function reduzEscopo(e: EntradaEscopo, chave: string): ResultadoReducao {
  const atuais = [...new Set(e.reducoes ?? [])]
  if (atuais.includes(chave)) return { ok: true, reducoes: atuais }
  const escopo = escopoEfetivo({ ...e, reducoes: atuais })
  if (!escopo.pode.some((i) => i.chave === chave))
    return {
      ok: false,
      motivo: 'Só dá para tirar o que o agente pode agora. Para dar mais, peça pelo cartão de aprovação.',
      reducoes: atuais,
    }
  return { ok: true, reducoes: [...atuais, chave] }
}

/**
 * O agente como o motor deve usar nesta conversa: cada redução só zera acesso ou tira a
 * máquina. Nunca liga nada. Tirar a máquina tira também terminal e tela, para os comandos não
 * irem parar em outro lugar.
 */
export function aplicaReducoes<T extends Pick<Agente, 'acessos' | 'maquinaId'>>(
  agente: T,
  reducoes: ReducoesEscopo,
): T {
  if (!reducoes.length) return agente
  const acessos: Record<string, Acesso> = { ...agente.acessos }
  let maquinaId = agente.maquinaId
  for (const chave of reducoes) {
    if (chave === 'pasta') acessos.arquivos = 'nenhum'
    else if (chave.startsWith('grupo:')) acessos[chave.slice(6)] = 'nenhum'
    else if (chave.startsWith('app:')) acessos[chave] = 'nenhum'
    else if (chave.startsWith('maquina:') && chave.slice(8) === agente.maquinaId) {
      maquinaId = null
      acessos.computador = 'nenhum'
      acessos.comandos = 'nenhum'
    }
  }
  return { ...agente, acessos, maquinaId }
}

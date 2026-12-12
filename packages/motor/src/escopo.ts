import {
  type Acesso,
  type Agente,
  acessoEfetivo,
  type EscopoConversa,
  escopoConversa,
  GRUPOS_FERRAMENTAS,
  type Id,
  menorAcesso,
  type ReducoesConversa,
  reducoesValidas,
} from '@broto/tipos'

/**
 * O escopo da conversa como o motor enxerga (#562, base da #294 e da #561). O contrato e as
 * regras ficam em `@broto/tipos` (escopoConversa.ts); aqui o motor só garante que a tela e a
 * execução usam o mesmo acesso. Funções puras, sem banco e sem rede.
 */

type AgenteMotor = Pick<Agente, 'id' | 'acessos' | 'maquinaId'>

/**
 * O acesso que o motor dá ao grupo hoje: sem valor marcado é nenhum (o motor não usa o padrão do
 * grupo), a gestão do principal vem de `acessoEfetivo` e sem máquina não há tela nem navegador.
 */
export function acessoNoMotor(agente: AgenteMotor, grupo: string, principalId: Id | null): Acesso {
  if (grupo === 'gestao') return acessoEfetivo(agente, grupo, principalId)
  if (grupo === 'computador' && !agente.maquinaId) return 'nenhum'
  return agente.acessos[grupo] ?? 'nenhum'
}

/** O agente com cada grupo no acesso que o motor dá, para a regra de `@broto/tipos` ler igual. */
function comoNoMotor<T extends AgenteMotor>(agente: T, principalId: Id | null): T {
  const acessos: Record<string, Acesso> = { ...agente.acessos }
  for (const g of GRUPOS_FERRAMENTAS) acessos[g.id] = acessoNoMotor(agente, g.id, principalId)
  return { ...agente, acessos }
}

/**
 * O escopo efetivo desta conversa para a tela: o mesmo de `escopoConversa`, mas com o acesso que
 * a execução vai ter de verdade. `reducoes` null (falha de leitura) vale o mais restrito.
 */
export function escopoDoMotor(
  agente: AgenteMotor,
  principalId: Id | null,
  reducoes: unknown,
): EscopoConversa {
  const r = reducoes === null ? null : reducoesValidas(reducoes)
  return escopoConversa(comoNoMotor(agente, principalId), principalId, r)
}

/**
 * O agente como a execução desta conversa deve usar. Cada redução só baixa o acesso, nunca sobe.
 * Reduções vêm do banco e passam por `reducoesValidas` (acesso inválido vira nenhum). Com
 * `reducoes` null (falha de leitura), nada passa: todo grupo e toda conta conectada ficam em
 * nenhum e a máquina sai.
 */
export function aplicaReducoes<T extends AgenteMotor>(
  agente: T,
  principalId: Id | null,
  reducoes: unknown,
): T {
  if (reducoes === null) {
    const acessos: Record<string, Acesso> = {}
    for (const chave of Object.keys(agente.acessos)) acessos[chave] = 'nenhum'
    for (const g of GRUPOS_FERRAMENTAS) acessos[g.id] = 'nenhum'
    return { ...agente, acessos, maquinaId: null }
  }
  const validas: ReducoesConversa = reducoesValidas(reducoes)
  const base = comoNoMotor(agente, principalId)
  const acessos: Record<string, Acesso> = { ...base.acessos }
  for (const [grupo, pedido] of Object.entries(validas)) {
    acessos[grupo] = menorAcesso(base.acessos[grupo] ?? 'nenhum', pedido)
  }
  return { ...agente, acessos }
}

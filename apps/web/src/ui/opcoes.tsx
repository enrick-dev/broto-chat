import type { Agente } from '@broto/tipos'
import { Broto } from './Broto'
import type { Opcao } from './Escolha'

/** Um agente como opção de uma Escolha: o Broto dele na frente do nome. */
export const opcaoAgente = (a: Agente, sub?: string): Opcao => ({
  valor: a.id,
  rotulo: a.nome,
  ...(sub ? { sub } : {}),
  marca: <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={18} />,
})

/** Os agentes como opções, com opções fixas antes (Sem agente, Todos…). */
export const opcoesAgentes = (agentes: Agente[], antes: Opcao[] = []): Opcao[] => [
  ...antes,
  ...agentes.map((a) => opcaoAgente(a, a.funcao || undefined)),
]

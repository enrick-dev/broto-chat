import type { Agente, Cargo, CargoTime, Setor } from '@broto/tipos'
import { corAgente } from '@broto/tokens'
import type { Membro } from '../api'
import { Broto } from './Broto'
import { iniciais } from './base'
import type { Opcao } from './Escolha'

/** Pessoas, cargos e setores: avatares, nomes e opções para as Escolhas. */

export const NOME_CARGO: Record<Cargo, string> = { dono: 'Dono', admin: 'Admin', membro: 'Membro' }

export function AvatarPessoa({
  nome,
  tamanho = 24,
  voce,
}: {
  nome: string
  tamanho?: number
  voce?: boolean
}) {
  return (
    <span
      className={`avatar-pessoa ${voce ? 'voce' : ''}`}
      style={{ width: tamanho, height: tamanho, fontSize: Math.max(9, Math.round(tamanho * 0.4)) }}
      aria-hidden
    >
      {iniciais(nome)}
    </span>
  )
}

/** Uma pessoa como opção de uma Escolha. */
export const opcaoPessoa = (m: Membro, eu?: string, sub?: string): Opcao => ({
  valor: m.id,
  rotulo: m.id === eu ? `${m.nome} (você)` : m.nome,
  sub: sub ?? NOME_CARGO[m.cargo],
  marca: <AvatarPessoa nome={m.nome} tamanho={18} />,
})

export const opcoesPessoas = (membros: Membro[], eu?: string, antes: Opcao[] = []): Opcao[] => [
  ...antes,
  ...membros.map((m) => opcaoPessoa(m, eu)),
]

/** Ponto colorido do setor (a cor do Broto dele). */
export function MarcaSetor({ setor, tamanho = 10 }: { setor: Pick<Setor, 'cor'> | null; tamanho?: number }) {
  return (
    <span
      className="marca-setor"
      style={{
        width: tamanho,
        height: tamanho,
        background: setor ? (corAgente[setor.cor] ?? corAgente.violet) : undefined,
      }}
      aria-hidden
    />
  )
}

export const opcoesSetores = (setores: Setor[], antes: Opcao[] = []): Opcao[] => [
  ...antes,
  ...setores.map((s) => ({ valor: s.id, rotulo: s.nome, marca: <MarcaSetor setor={s} /> })),
]

export const opcoesAgentesMini = (agentes: Agente[], antes: Opcao[] = []): Opcao[] => [
  ...antes,
  ...agentes.map((a) => ({
    valor: a.id,
    rotulo: a.nome,
    ...(a.funcao ? { sub: a.funcao } : {}),
    marca: <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={18} />,
  })),
]

/** "Admin", "Membro · Líder de área, Vendas" */
export function cargosDe(m: Membro, cargosTime: CargoTime[]) {
  const proprios = m.cargos.map((id) => cargosTime.find((c) => c.id === id)?.nome).filter(Boolean)
  return [NOME_CARGO[m.cargo], ...proprios].join(' · ')
}

export const dinheiro = (v: number) =>
  v < 0.01 && v > 0
    ? '< US$ 0,01'
    : `US$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

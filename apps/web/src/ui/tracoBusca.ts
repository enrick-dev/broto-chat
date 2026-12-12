import type { Passo } from '@broto/tipos'

type Busca = NonNullable<Passo['busca']>
type Liberada = Busca['liberadas'][number]

/** Quantas etiquetas o passo da busca mostra antes do "+N" (#647). */
export const MAX_ETIQUETAS = 6

/**
 * Texto do passo da busca já feita: "Procurou ferramentas: <consulta> · liberou N do <app>",
 * "liberou N em K apps" com apps diferentes ou "nenhuma achada" (#647).
 */
export function textoDaBusca(b: Busca): {
  texto: string
  resultado: string
  vazio: boolean
  variosApps: boolean
} {
  const texto = `Procurou ferramentas: ${b.consulta}`
  const n = b.liberadas.length
  if (!n) return { texto, resultado: 'nenhuma achada', vazio: true, variosApps: false }
  const apps = new Set(b.liberadas.map((f) => f.app))
  const de = apps.size === 1 ? `do ${[...apps][0]}` : `em ${apps.size} apps`
  return { texto, resultado: `liberou ${n} ${de}`, vazio: false, variosApps: apps.size > 1 }
}

/** As liberadas com as do app que mais aparece primeiro (empate: ordem de chegada). */
export function etiquetasEmOrdem(liberadas: Liberada[]): Liberada[] {
  const conta = new Map<string, number>()
  for (const f of liberadas) conta.set(f.app, (conta.get(f.app) ?? 0) + 1)
  const ordemApp = [...conta.keys()]
  return [...liberadas].sort(
    (a, b) =>
      (conta.get(b.app) ?? 0) - (conta.get(a.app) ?? 0) || ordemApp.indexOf(a.app) - ordemApp.indexOf(b.app),
  )
}

/**
 * Rodapé do traço: carregadas = as do começo + as liberadas pelas buscas; sob demanda = as que
 * continuaram fora. null para execuções sem esses dados (antigas ou sem busca).
 */
export function ferramentasDoRodape(passos: Passo[]): string | null {
  const kit = passos.find((p) => p.kit)?.kit
  if (!kit) return null
  const liberadas = new Set(passos.flatMap((p) => p.busca?.liberadas.map((f) => f.nome) ?? []))
  const carregadas = kit.carregadas + liberadas.size
  const sobDemanda = Math.max(0, kit.sobDemanda - liberadas.size)
  if (!carregadas && !sobDemanda) return null
  const total = `${carregadas.toLocaleString('pt-BR')} ${carregadas === 1 ? 'ferramenta' : 'ferramentas'}`
  if (!sobDemanda) return total
  return `${total} ${carregadas === 1 ? 'carregada' : 'carregadas'}, ${sobDemanda.toLocaleString('pt-BR')} sob demanda`
}

export const DICA_RODAPE =
  'Carregadas desde o começo ou liberadas pela busca. As sob demanda ficam fora até o agente precisar.'

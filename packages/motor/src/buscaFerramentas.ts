import type { DefinicaoFerramenta, Turno } from './historico'

/**
 * Ferramentas sob demanda (ADR 0041). Quando o agente tem ferramentas demais, as dos conectores
 * (grupo `app:`) saem da lista inicial e o modelo as acha pela ferramenta `buscar_ferramentas`.
 * A busca só olha o kit da execução, que já vem filtrado pelo acesso do agente: o que ele não
 * pode usar nunca aparece. Risco e aprovação continuam os da ferramenta achada.
 */

export const BUSCAR_FERRAMENTAS = 'buscar_ferramentas'

/** Padrão: acima de 60 ferramentas, as dos conectores ficam adiadas. 0 desliga o adiamento. */
export const LIMITE_PADRAO = 60

/** Consulta mais longa que isso é cortada (o mesmo teto da busca BM25 da própria API). */
export const MAX_CONSULTA = 500
/** Termos distintos que contam numa consulta; o resto é ignorado. */
export const MAX_TERMOS = 20

interface Item {
  nome: string
  grupo: string
  descricao: string
  parametros: Record<string, unknown>
}

/** Adia só ferramentas de conector, e só quando o total passa do limite. */
export function separa<T extends Item>(kit: T[], limite = LIMITE_PADRAO): { carregadas: T[]; adiadas: T[] } {
  if (limite <= 0 || kit.length <= limite) return { carregadas: kit, adiadas: [] }
  const carregadas: T[] = []
  const adiadas: T[] = []
  for (const f of kit) (f.grupo.startsWith('app:') ? adiadas : carregadas).push(f)
  return { carregadas, adiadas }
}

/** A definição da ferramenta de busca, igual em toda chamada (não quebra o cache de prompt). */
export const definicaoBusca = (total: number): DefinicaoFerramenta => ({
  nome: BUSCAR_FERRAMENTAS,
  descricao: `Acha ferramentas de apps conectados que não estão na sua lista (${total} disponíveis). Descreva o que quer fazer, com palavras do app ou da ação (ex.: "abrir issue no GitHub"). As achadas ficam liberadas pelo resto da tarefa.`,
  parametros: {
    type: 'object',
    properties: {
      consulta: { type: 'string', description: 'o que você quer fazer, em poucas palavras' },
      limite: { type: 'number', description: 'quantas devolver (padrão 5, no máximo 20)' },
    },
    required: ['consulta'],
  },
})

const normaliza = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Quebra nomes (create_issue, createIssue, github__x) e texto em palavras. */
function palavras(s: string): string[] {
  return normaliza(s.replace(/([a-z])([A-Z])/g, '$1 $2'))
    .split(/[^a-z0-9]+/)
    .filter((p) => p.length > 1)
}

/** Uma é começo da outra, ou as duas dividem um radical de 5 letras ou mais. */
function parecida(a: string, b: string) {
  if (a.length < 3 || b.length < 3) return false
  if (a.startsWith(b) || b.startsWith(a)) return true
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  return i >= 5
}

/** Nomes e descrições dos parâmetros também contam na busca. */
function textoDosParametros(p: Record<string, unknown>): string {
  const props = (p.properties ?? {}) as Record<string, { description?: unknown }>
  return Object.entries(props)
    .map(([k, v]) => `${k} ${typeof v?.description === 'string' ? v.description : ''}`)
    .join(' ')
}

/**
 * BM25 em memória sobre nome (peso 3), descrição e parâmetros. Sem banco e sem rede: o catálogo
 * é pequeno (centenas) e muda a cada execução.
 */
export function busca<T extends Item>(consulta: string, catalogo: T[], max = 5): T[] {
  // o custo cresce com termos × ferramentas × vocabulário: a consulta tem teto de tamanho e de termos
  const termos = [...new Set(palavras(consulta.slice(0, MAX_CONSULTA)))].slice(0, MAX_TERMOS)
  if (!termos.length || !catalogo.length) return []
  const docs = catalogo.map((f) => {
    const nome = palavras(f.nome)
    const toks = [
      ...nome,
      ...nome,
      ...nome,
      ...palavras(f.descricao),
      ...palavras(textoDosParametros(f.parametros)),
    ]
    const tf = new Map<string, number>()
    for (const t of toks) tf.set(t, (tf.get(t) ?? 0) + 1)
    return { f, tf, tam: toks.length }
  })
  const media = docs.reduce((s, d) => s + d.tam, 0) / docs.length
  const n = docs.length
  const k1 = 1.2
  const b = 0.75
  const idf = new Map(
    termos.map((t) => {
      const df = docs.filter((d) => d.tf.has(t) || [...d.tf.keys()].some((k) => parecida(t, k))).length
      return [t, Math.log(1 + (n - df + 0.5) / (df + 0.5))]
    }),
  )
  const pontos = docs.map((d) => {
    let s = 0
    for (const t of termos) {
      // palavra parecida conta pela metade: "issue" acha "issues", "comentarios" acha "comentar"
      let freq = d.tf.get(t) ?? 0
      if (!freq) for (const [k, v] of d.tf) if (parecida(t, k)) freq += v / 2
      if (!freq) continue
      s += (idf.get(t) ?? 0) * ((freq * (k1 + 1)) / (freq + k1 * (1 - b + (b * d.tam) / media)))
    }
    return { f: d.f, s }
  })
  return pontos
    .filter((p) => p.s > 0)
    .sort((a, z) => z.s - a.s)
    .slice(0, Math.max(1, Math.min(20, Math.floor(max) || 5)))
    .map((p) => p.f)
}

/**
 * O que o passo da busca guarda (#648): a consulta, cortada no mesmo teto da busca, e o nome e o
 * app de cada ferramenta liberada. A descrição vem do servidor do app e nunca entra aqui.
 */
export function registroDaBusca(
  consulta: string,
  achadas: Pick<Item, 'nome' | 'grupo'>[],
  appDe: (grupo: string) => string,
): { consulta: string; liberadas: { nome: string; app: string }[] } {
  return {
    consulta: consulta.slice(0, MAX_CONSULTA),
    liberadas: achadas.map((f) => ({ nome: f.nome, app: appDe(f.grupo) })),
  }
}

/** Texto do resultado: para provedores sem adiamento nativo, o modelo lê o que achou. */
export function textoDaBusca(achadas: Item[]): string {
  if (!achadas.length)
    return 'Nenhuma ferramenta achada. Tente outras palavras (o nome do app ou a ação em inglês).'
  return `Liberei ${achadas.length} ferramenta(s); já pode chamar:\n${achadas
    .map((f) => `- ${f.nome}: ${f.descricao.slice(0, 200)}`)
    .join('\n')}`
}

/**
 * As ferramentas já liberadas, lidas do histórico (sobrevive a aprovação e reinício, porque o
 * histórico é o que fica salvo).
 */
export function liberadasDe(historico: Turno[]): Set<string> {
  const s = new Set<string>()
  for (const t of historico)
    if (t.papel === 'ferramenta')
      for (const r of t.resultados)
        if (r.nome === BUSCAR_FERRAMENTAS) for (const n of r.referencias ?? []) s.add(n)
  return s
}

/**
 * Tira do histórico as referências a ferramentas que saíram da lista (um conector desligado entre
 * a busca e a retomada, por exemplo). A API recusa um tool_reference sem definição na lista; o
 * texto do resultado fica, para o modelo saber o que tinha achado. Não muda o histórico recebido.
 */
export function semReferenciasOrfas(historico: Turno[], nomes: Set<string>): Turno[] {
  let mudou = false
  const saida = historico.map((t) => {
    if (t.papel !== 'ferramenta' || !t.resultados.some((r) => r.referencias?.some((n) => !nomes.has(n))))
      return t
    mudou = true
    return {
      ...t,
      resultados: t.resultados.map((r) => {
        if (!r.referencias?.some((n) => !nomes.has(n))) return r
        const { referencias, ...resto } = r
        const ficam = referencias.filter((n) => nomes.has(n))
        return ficam.length ? { ...resto, referencias: ficam } : resto
      }),
    }
  })
  return mudou ? saida : historico
}

/** Tamanho, em caracteres, da lista de ferramentas como vai ao provedor. */
export const tamanhoDaLista = (lista: DefinicaoFerramenta[]) =>
  lista.reduce((s, f) => s + f.nome.length + f.descricao.length + JSON.stringify(f.parametros).length, 0)

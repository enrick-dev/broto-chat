/**
 * Transformar uma execução que deu certo em habilidade proposta (#590, ADR 0031). A próxima rodada
 * segue os passos em vez de pensar de novo. Usa o mesmo formato e o mesmo filtro de segredos da
 * gravação: argumentos nunca entram, só o nome da ferramenta e o título do passo, filtrado. Passo
 * de risco alto, que pediu aprovação, do cofre ou de comando vira sensível e pede cartão ao rodar.
 * Título de passo que repete texto digitado perde o texto; e-mail vira marcador; todo título fica
 * numa linha e cortado, porque a instrução é seguida pelo agente na próxima rodada.
 * Função pura: quem grava (servidor, como habilidade `proposta`) é o banco.
 */
import { type Execucao, filtraPassos, OCULTO, type PassoGravado, type Risco } from '@broto/tipos'
import type { Turno } from './historico'

/** O que a função precisa saber de cada ferramenta: o título do passo e o risco da chamada. */
export interface FerramentaDaHabilidade {
  grupo: string
  risco: (args: Record<string, unknown>) => Risco
  titulo: (args: Record<string, unknown>) => string
}

export interface HabilidadeDaExecucao {
  titulo: string
  instrucao: string
  passos: PassoGravado[]
  /** de onde veio, para comparar o custo da próxima rodada pela habilidade com a original */
  origem: { execucaoId: string; tokensEntrada: number; tokensSaida: number }
}

/** Ferramentas que não são passo da tarefa: achar ferramenta, ler ou salvar habilidade, lembrar. */
const FORA = new Set([
  'buscar_ferramentas',
  'usar_habilidade',
  'salvar_habilidade',
  'memorizar',
  'buscar_memoria',
])
/** Grupos em que o próprio passo é sensível, seja qual for o título. */
const GRUPOS_SENSIVEIS = new Set(['cofre', 'comandos'])
const NOMES_SENSIVEIS = /^(cofre_|rodar_comando$)/
export const MAX_PASSOS_HABILIDADE = 50
/** Título de passo vai para a instrução que o agente segue: curto e numa linha só. */
export const MAX_TITULO_PASSO = 80
/** Argumentos de texto livre: o que a pessoa ou o agente digitou nunca vira título. */
const ARGS_DE_TEXTO = ['texto', 'conteudo', 'corpo', 'mensagem', 'segredo', 'senha', 'valor']
/** Texto bruto maior que isso é cortado antes de qualquer regex; o título final é bem menor. */
const CORTE_ANTES_DO_EMAIL = 300
export const TITULO_SEM_TEXTO = 'Digitar um texto (o texto não é guardado)'
const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu

/** Troca todo endereço de e-mail por um marcador. */
export function mascaraEmail(s: string): string {
  return s.replace(EMAIL, '[e-mail]')
}

/** Uma linha só, sem caracteres de controle, sem e-mail, cortada no limite. */
export function limpaTitulo(s: string, max = MAX_TITULO_PASSO): string {
  // corta antes da regex de e-mail: o tempo dela cresce com o tamanho do texto (revisão #290)
  const t = mascaraEmail(
    s
      .slice(0, CORTE_ANTES_DO_EMAIL)
      .replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  )
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t
}

/** Título que repete um argumento de texto livre (digitar, preencher) perde o texto. */
function semTextoDigitado(titulo: string, args: Record<string, unknown>): string {
  for (const k of ARGS_DE_TEXTO) {
    const v = args[k]
    if (typeof v !== 'string' || !v.trim()) continue
    const amostra = v.trim().slice(0, 12)
    if (titulo.includes(amostra)) return TITULO_SEM_TEXTO
  }
  return titulo
}

export class ErroHabilidade extends Error {}

/**
 * Monta a habilidade proposta a partir de uma execução pronta. Recusa execução com erro, parada,
 * ainda rodando ou esperando. Só entram as chamadas que deram certo; `aprovadas` são os ids das
 * chamadas que passaram por cartão de aprovação (continuam pedindo cartão).
 */
export function habilidadeDaExecucao(
  e: Pick<Execucao, 'id' | 'estado' | 'titulo' | 'pedido' | 'tokensEntrada' | 'tokensSaida'>,
  historico: Turno[],
  acha: (nome: string) => FerramentaDaHabilidade | undefined,
  aprovadas: ReadonlySet<string> = new Set(),
): HabilidadeDaExecucao {
  if (e.estado !== 'pronta')
    throw new ErroHabilidade('Só uma execução concluída com sucesso vira habilidade.')
  const erros = new Set<string>()
  for (const t of historico)
    if (t.papel === 'ferramenta') for (const r of t.resultados) if (r.erro) erros.add(r.chamadaId)
  const feitos = new Set<string>()
  for (const t of historico)
    if (t.papel === 'ferramenta') for (const r of t.resultados) if (!r.erro) feitos.add(r.chamadaId)

  const brutos: { alvo: string; valor: string; sensivel: boolean }[] = []
  for (const t of historico) {
    if (t.papel !== 'assistente') continue
    for (const c of t.chamadas) {
      if (FORA.has(c.nome) || erros.has(c.id) || !feitos.has(c.id)) continue
      const f = acha(c.nome)
      // ferramenta que sumiu (app desligado): fica o nome, sem título nenhum
      let titulo = ''
      let risco: Risco = 'alto'
      // segredo no título original marca o passo, mesmo que o texto saia do título
      let segredo = false
      if (f) {
        try {
          const original = f.titulo(c.argumentos).slice(0, CORTE_ANTES_DO_EMAIL)
          segredo = Boolean(filtraPassos([{ tipo: 'digitar', alvo: c.nome, valor: original }])[0]?.sensivel)
          titulo = limpaTitulo(semTextoDigitado(original, c.argumentos))
          risco = f.risco(c.argumentos)
        } catch {
          titulo = ''
          risco = 'alto'
        }
      }
      const sensivel =
        !f ||
        segredo ||
        risco === 'alto' ||
        aprovadas.has(c.id) ||
        GRUPOS_SENSIVEIS.has(f.grupo) ||
        NOMES_SENSIVEIS.test(c.nome)
      brutos.push({ alvo: c.nome, valor: titulo, sensivel })
    }
  }
  if (!brutos.length) throw new ErroHabilidade('Esta execução não tem passos para virar habilidade.')
  if (brutos.length > MAX_PASSOS_HABILIDADE)
    throw new ErroHabilidade(`Passos demais (${brutos.length}); o máximo é ${MAX_PASSOS_HABILIDADE}.`)

  // o mesmo filtro da gravação: o título vai como valor digitado e o nome da ferramenta como alvo
  const filtrados = filtraPassos(brutos.map((b) => ({ tipo: 'digitar', alvo: b.alvo, valor: b.valor })))
  const passos: PassoGravado[] = filtrados.map((p, i) => {
    const sensivel = p.sensivel || Boolean(brutos[i]?.sensivel)
    // passo sensível nunca leva o título (pode citar destino, valor ou conta)
    return { ...p, valor: sensivel ? OCULTO : p.valor, sensivel }
  })
  const [titulo] = filtraPassos([
    { tipo: 'digitar', alvo: 'titulo', valor: limpaTitulo(e.titulo || e.pedido, 120) },
  ])
  return {
    titulo: limpaTitulo(titulo?.valor ?? OCULTO, 120) || 'Habilidade sem título',
    instrucao: instrucaoDaExecucao(passos),
    passos,
    origem: { execucaoId: e.id, tokensEntrada: e.tokensEntrada, tokensSaida: e.tokensSaida },
  }
}

/** Texto da habilidade: ferramenta e título; passo sensível só diz que ali há um cartão. */
export function instrucaoDaExecucao(passos: PassoGravado[]): string {
  return passos
    .map((p) => {
      const v = p.valor && !p.sensivel ? `: ${p.valor}` : ''
      const aviso = p.sensivel ? ' (passo sensível: pede cartão de aprovação)' : ''
      return `${p.ordem}. ${p.alvo}${v}${aviso}`
    })
    .join('\n')
}

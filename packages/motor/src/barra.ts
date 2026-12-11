// Comandos da barra ⌘K (#266). Registro, leitura do texto e execução idempotente.
// O motor não aprova nem executa o que pede ok: devolve o cartão pendente.

export type TelaBarra = 'conversa' | 'maquinas' | 'agentes' | 'geral'

export type ComandoBarra = {
  nome: string
  descricao: string
  telas: TelaBarra[] | 'todas'
  permissao: string
  pedeOk: boolean
}

export const COMANDOS_BARRA: ComandoBarra[] = [
  { nome: 'ir', descricao: 'Abre uma tela ou conversa', telas: 'todas', permissao: 'ver', pedeOk: false },
  {
    nome: 'nova conversa',
    descricao: 'Começa uma conversa nova',
    telas: 'todas',
    permissao: 'conversar',
    pedeOk: false,
  },
  {
    nome: 'pausar',
    descricao: 'Pausa a execução em curso',
    telas: 'todas',
    permissao: 'conversar',
    pedeOk: false,
  },
  {
    nome: 'continuar',
    descricao: 'Retoma a execução pausada',
    telas: 'todas',
    permissao: 'conversar',
    pedeOk: false,
  },
  {
    nome: 'assumir',
    descricao: 'Assume o controle da máquina',
    telas: ['maquinas'],
    permissao: 'maquinas',
    pedeOk: true,
  },
]

export function comandosDisponiveis(tela: TelaBarra, permissoes: string[]): ComandoBarra[] {
  return COMANDOS_BARRA.filter(
    (c) => (c.telas === 'todas' || c.telas.includes(tela)) && permissoes.includes(c.permissao),
  )
}

export type Leitura =
  | { tipo: 'comando'; comando: ComandoBarra; argumento: string }
  | { tipo: 'pedido'; texto: string }
  | { tipo: 'desconhecido'; texto: string }

export function leTexto(texto: string, disponiveis: ComandoBarra[]): Leitura {
  const t = texto.trim()
  if (!t.startsWith('/')) return { tipo: 'pedido', texto: t }
  const corpo = t.slice(1).trim()
  const minusculo = corpo.toLowerCase()
  const achado = [...COMANDOS_BARRA]
    .sort((a, b) => b.nome.length - a.nome.length)
    .find((c) => minusculo === c.nome || minusculo.startsWith(`${c.nome} `))
  if (!achado || !disponiveis.some((d) => d.nome === achado.nome)) {
    return { tipo: 'desconhecido', texto: t }
  }
  return { tipo: 'comando', comando: achado, argumento: corpo.slice(achado.nome.length).trim() }
}

export type PedidoBarra = {
  chave: string
  pessoa: string
  texto: string
  tela: TelaBarra
  permissoes: string[]
  origem: 'barra'
}

export type ResultadoBarra =
  | { estado: 'feito'; detalhe?: string }
  | { estado: 'pede_ok'; cartaoId: string }
  | { estado: 'pedido'; detalhe?: string }
  | { estado: 'recusado'; motivo: string }

export type GanchosBarra = {
  executa: (c: ComandoBarra, argumento: string, p: PedidoBarra) => Promise<ResultadoBarra>
  criaCartao: (c: ComandoBarra, argumento: string, p: PedidoBarra) => Promise<string>
  enviaASeiva: (texto: string, p: PedidoBarra) => Promise<ResultadoBarra>
  registra: (p: PedidoBarra, r: ResultadoBarra, em: Date) => void
  // Detalhe do erro vai só para o rastro, nunca para a pessoa.
  erro?: (e: unknown, p: PedidoBarra) => void
  // Filtro de segredos aplicado ao texto antes de registrar e de enviar à Seiva.
  filtra?: (texto: string) => string
}

const PADRAO_SEGREDO =
  /\b(sk-[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9]{20,}|xox[abprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16}|Bearer\s+[A-Za-z0-9._-]{16,})/g

export function filtroSegredosPadrao(texto: string): string {
  return texto.replace(PADRAO_SEGREDO, '[segredo]')
}

const TETO_FEITOS = 1000
const VALIDADE_MS = 10 * 60 * 1000

type Feito = { assinatura: string; trabalho: Promise<ResultadoBarra>; em: number }

export class Barra {
  private feitos = new Map<string, Feito>()
  constructor(
    private ganchos: GanchosBarra,
    private agora: () => Date = () => new Date(),
  ) {}

  executa(p: PedidoBarra): Promise<ResultadoBarra> {
    const chave = JSON.stringify([p.pessoa, p.chave])
    const assinatura = JSON.stringify([p.texto, p.tela, [...p.permissoes].sort()])
    const agora = this.agora().getTime()
    this.limpa(agora)
    const ja = this.feitos.get(chave)
    if (ja) {
      if (ja.assinatura !== assinatura) {
        return Promise.resolve({ estado: 'recusado', motivo: 'Chave já usada com outro pedido' })
      }
      return ja.trabalho
    }
    const trabalho = this.roda(p).then((r) => {
      // Falha transitória não fica guardada: a pessoa pode tentar de novo.
      if (r.estado === 'recusado' && r.motivo === MOTIVO_FALHA) this.feitos.delete(chave)
      return r
    })
    this.feitos.set(chave, { assinatura, trabalho, em: agora })
    return trabalho
  }

  private limpa(agora: number) {
    for (const [k, v] of this.feitos) {
      if (agora - v.em > VALIDADE_MS) this.feitos.delete(k)
    }
    while (this.feitos.size >= TETO_FEITOS) {
      const primeira = this.feitos.keys().next().value
      if (primeira === undefined) break
      this.feitos.delete(primeira)
    }
  }

  private async roda(p: PedidoBarra): Promise<ResultadoBarra> {
    const filtra = this.ganchos.filtra ?? filtroSegredosPadrao
    const limpo: PedidoBarra = { ...p, texto: filtra(p.texto) }
    const leitura = leTexto(p.texto, comandosDisponiveis(p.tela, p.permissoes))
    let r: ResultadoBarra
    try {
      if (leitura.tipo === 'desconhecido') r = { estado: 'recusado', motivo: 'Comando não disponível aqui' }
      else if (leitura.tipo === 'pedido') r = await this.ganchos.enviaASeiva(filtra(leitura.texto), limpo)
      else if (leitura.comando.pedeOk) {
        r = {
          estado: 'pede_ok',
          cartaoId: await this.ganchos.criaCartao(leitura.comando, filtra(leitura.argumento), limpo),
        }
      } else r = await this.ganchos.executa(leitura.comando, filtra(leitura.argumento), limpo)
    } catch (e) {
      this.avisaErro(e, limpo)
      r = { estado: 'recusado', motivo: MOTIVO_FALHA }
    }
    try {
      this.ganchos.registra(limpo, r, this.agora())
    } catch (e) {
      this.avisaErro(e, limpo)
    }
    return r
  }

  private avisaErro(e: unknown, p: PedidoBarra) {
    try {
      this.ganchos.erro?.(e, p)
    } catch {
      // o rastro de erro nunca derruba o pedido
    }
  }
}

const MOTIVO_FALHA = 'Não deu certo. Tente de novo'

// Executa só comando que não pede ok. A execução pós-aprovação terá caminho próprio na integração (revalida permissão e confere o cartão).
export async function executaSemOk(
  g: GanchosBarra,
  c: ComandoBarra,
  argumento: string,
  p: PedidoBarra,
): Promise<ResultadoBarra> {
  if (c.pedeOk) return { estado: 'recusado', motivo: 'Precisa do cartão de ok' }
  return g.executa(c, argumento, p)
}

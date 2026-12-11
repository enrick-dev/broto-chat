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
  const corpo = t.slice(1).trim().toLowerCase()
  const achado = [...COMANDOS_BARRA]
    .sort((a, b) => b.nome.length - a.nome.length)
    .find((c) => corpo === c.nome || corpo.startsWith(`${c.nome} `))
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
}

export class Barra {
  private feitos = new Map<string, Promise<ResultadoBarra>>()
  constructor(
    private ganchos: GanchosBarra,
    private agora: () => Date = () => new Date(),
  ) {}

  executa(p: PedidoBarra): Promise<ResultadoBarra> {
    const chave = `${p.pessoa}:${p.chave}`
    const ja = this.feitos.get(chave)
    if (ja) return ja
    const trabalho = this.roda(p)
    this.feitos.set(chave, trabalho)
    return trabalho
  }

  private async roda(p: PedidoBarra): Promise<ResultadoBarra> {
    const leitura = leTexto(p.texto, comandosDisponiveis(p.tela, p.permissoes))
    let r: ResultadoBarra
    try {
      if (leitura.tipo === 'desconhecido') r = { estado: 'recusado', motivo: 'Comando não disponível aqui' }
      else if (leitura.tipo === 'pedido') r = await this.ganchos.enviaASeiva(leitura.texto, p)
      else if (leitura.comando.pedeOk) {
        r = {
          estado: 'pede_ok',
          cartaoId: await this.ganchos.criaCartao(leitura.comando, leitura.argumento, p),
        }
      } else r = await this.ganchos.executa(leitura.comando, leitura.argumento, p)
    } catch (e) {
      r = { estado: 'recusado', motivo: e instanceof Error ? e.message : 'Falhou' }
    }
    this.ganchos.registra(p, r, this.agora())
    return r
  }
}

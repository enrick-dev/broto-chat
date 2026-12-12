/**
 * Sono e ordens em andamento da máquina (#538).
 *
 * Quando o computador dorme, os relógios param. Ao acordar, a conexão com o servidor costuma
 * estar morta sem que ninguém tenha avisado (o TCP só percebe muito depois). O vigia compara o
 * tempo de parede entre duas batidas: se passou muito mais que o intervalo, a máquina dormiu.
 */

/** de quanto em quanto tempo o vigia confere o relógio */
export const BATIDA_MS = 5_000
/** um salto maior que isso além da batida conta como sono */
export const FOLGA_SONO_MS = 20_000

export interface OpcoesVigia {
  /** chamado ao acordar, com quanto tempo a máquina ficou parada */
  acordou: (dormiuMs: number) => void
  agora?: () => number
  batidaMs?: number
  folgaMs?: number
  /** para os testes: quem agenda a batida */
  agenda?: (f: () => void, ms: number) => { para: () => void }
}

const agendaPadrao = (f: () => void, ms: number) => {
  const t = setInterval(f, ms)
  // o vigia sozinho não segura o processo ligado
  ;(t as { unref?: () => void }).unref?.()
  return { para: () => clearInterval(t) }
}

/** Liga o vigia de sono. Devolve a função que o desliga. */
export function vigiaSono(o: OpcoesVigia) {
  const agora = o.agora ?? Date.now
  const batida = o.batidaMs ?? BATIDA_MS
  const folga = o.folgaMs ?? FOLGA_SONO_MS
  let ultima = agora()
  const confere = () => {
    const t = agora()
    const passou = t - ultima
    ultima = t
    if (passou > batida + folga) o.acordou(passou - batida)
  }
  const relogio = (o.agenda ?? agendaPadrao)(confere, batida)
  return { para: relogio.para, confere }
}

/** Uma ordem que chegou e ainda não foi respondida. */
export interface OrdemEmAndamento {
  id: string
  tipo: string
  /** em qual conexão ela chegou: a resposta só volta por essa mesma */
  conexao: number
  desde: number
}

/**
 * As ordens em andamento por conexão. Quando a conexão cai (sono, rede), as que estavam nela
 * ficam interrompidas: o servidor já falhou o pedido com motivo, e a resposta atrasada não vai
 * para a conexão nova. A chave é conexão mais id, porque os ids do servidor (o1, o2...) recomeçam
 * do zero quando ele reinicia: um o1 velho não pode apagar nem engolir o o1 da conexão nova.
 */
export class Andamento {
  private ordens = new Map<string, OrdemEmAndamento>()
  private conexao = 0

  constructor(private agora: () => number = Date.now) {}

  /** começa uma conexão nova e devolve o número dela */
  novaConexao() {
    this.conexao += 1
    return this.conexao
  }

  get atual() {
    return this.conexao
  }

  /** a ordem chegou pela conexão `conexao` (a da mensagem, não a atual) */
  comeca(conexao: number, id: string, tipo: string) {
    const o = { id, tipo, conexao, desde: this.agora() }
    this.ordens.set(chave(conexao, id), o)
    return o
  }

  /** a ordem terminou: diz se a resposta ainda pode ir (a conexão dela é a atual) */
  termina(conexao: number, id: string) {
    const k = chave(conexao, id)
    const o = this.ordens.get(k)
    this.ordens.delete(k)
    return Boolean(o && conexao === this.conexao)
  }

  /** a conexão caiu: tira da lista e devolve as ordens dela que ficaram sem resposta */
  interrompidas(conexao: number) {
    const fora: OrdemEmAndamento[] = []
    for (const [k, o] of this.ordens) {
      if (o.conexao !== conexao) continue
      fora.push(o)
      this.ordens.delete(k)
    }
    return fora
  }

  get total() {
    return this.ordens.size
  }
}

const chave = (conexao: number, id: string) => `${conexao}:${id}`

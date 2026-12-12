// O estado do ajudante: o que o app mandou mostrar e o que a pessoa pode fazer com isso.
// Sem AppKit e sem rede: o painel (passo 2) só lê este estado e chama `acao`.
// O ajudante não fala com o servidor e não guarda sessão nem segredo.

import Foundation

/// O que a pessoa fez no notch.
public enum AcaoPessoa: Equatable {
  case permitir(String)
  case recusar(String)
  case abrir(String?)
}

/// De onde veio a ação (#504). Decidir só por clique no notch, ou por tecla com o painel em foco:
/// uma tecla digitada em outro app (atalho global, Esc) nunca permite nem recusa um pedido.
public enum Origem: Equatable {
  case clique
  case teclado(painelEmFoco: Bool)
}

public final class Ajudante {
  public private(set) var time: [Agente] = []
  public private(set) var pedeVoce = 0
  public private(set) var pedidos: [Pedido] = []
  public private(set) var execucoes: [Execucao] = []
  public private(set) var ultimaReacao: (agente: String, reacao: TipoReacao, texto: String)?
  public private(set) var encerrado = false
  /// pedidos com uma decisão a caminho do servidor: o botão fica desligado até a resposta (#504)
  public private(set) var decidindo: Set<String> = []
  /// a última resposta do servidor, para o cartão dizer o que houve
  public private(set) var ultimoResultado: (id: String, resultado: ResultadoDecisao)?

  /// Pedido pendente segura o notch aberto: ele só recolhe quando não há nada esperando a pessoa.
  public var seguraAberto: Bool { !pedidos.isEmpty }

  // Movimento (passo 5): a vista vem do painel; energia e movimento reduzido, do sistema.
  public private(set) var vista: Vista = .recolhido
  public private(set) var energia: Energia = .tomada
  public private(set) var reduzMovimento = false
  /// Chamado quando o movimento muda; o painel e o WKWebView aplicam o novo valor.
  public var aoMudarMovimento: ((Movimento) -> Void)?
  /// Chamado quando qualquer coisa que a tela mostra mudou (estado, pedidos, vista, movimento).
  /// O painel refaz a cena. Roda na fila do ajudante.
  public var aoMudar: (() -> Void)?

  /// O aviso (3 s) está na tela: veio uma reação e o tempo ainda não acabou.
  public private(set) var avisoAtivo = false
  /// Conta cada reação nova: o painel agenda o fim do aviso e só vale se a conta não mudou.
  public private(set) var avisoSeq = 0
  /// O mouse está sobre o notch aberto (ou a pessoa o abriu por atalho).
  public private(set) var abertoPelaPessoa = false
  /// Quanto dura o aviso, em segundos.
  public static let duracaoAviso: Double = 3

  /// Quanto o Broto se mexe agora.
  public var movimentoAtual: Movimento {
    NotchPonte.movimento(vista: vista, energia: energia, reduzMovimento: reduzMovimento)
  }

  public init() {}

  /// A vista que vale agora: aberto vence aviso, aviso vence recolhido.
  public var vistaAtual: Vista {
    if abertoPelaPessoa { return .aberto }
    return avisoAtivo ? .aviso : .recolhido
  }

  /// Mouse entrou ou saiu da área do notch aberto. Saindo com pedido pendente, recolhe igual:
  /// o pedido segue na lista e o "pede você" continua no notch recolhido.
  public func mudaAberto(_ aberto: Bool) {
    guard aberto != abertoPelaPessoa else { return }
    abertoPelaPessoa = aberto
    atualizaVista()
  }

  /// O tempo do aviso acabou. `seq` é o que o painel agendou: reação mais nova segura o aviso.
  public func fimDoAviso(seq: Int) {
    guard seq == avisoSeq, avisoAtivo else { return }
    avisoAtivo = false
    atualizaVista()
  }

  private func atualizaVista() {
    mudaVista(vistaAtual)
    aoMudar?()
  }

  public func mudaVista(_ v: Vista) { mudaMovimento { vista = v } }
  public func mudaEnergia(_ e: Energia) { mudaMovimento { energia = e } }
  public func mudaReduzMovimento(_ r: Bool) { mudaMovimento { reduzMovimento = r } }

  private func mudaMovimento(_ muda: () -> Void) {
    let antes = movimentoAtual
    muda()
    let depois = movimentoAtual
    if depois != antes {
      aoMudarMovimento?(depois)
      aoMudar?()
    }
  }

  /// A primeira linha: as versões que o ajudante fala.
  public func inicio() -> String { escreve(.pronto(versoes: [versaoNotch])) }

  /// Lê uma linha do app e devolve as linhas de resposta (só erros: o resto não tem resposta).
  public func recebe(_ linha: String) -> [String] {
    if linha.isEmpty { return [] }
    switch leEntrada(linha) {
    case .recusada(let motivo, let recebida):
      return [escreve(.erro(motivo: motivo, recebida: recebida))]
    case .ok(let m):
      aplica(m)
      aoMudar?()
      return []
    }
  }

  private func aplica(_ m: Entrada) {
    switch m {
    case .estado(let t, let n):
      time = t
      pedeVoce = n
    case .pedidos(let l):
      pedidos = l
      // pedido que saiu da lista não espera mais resposta; o que ficou segue travado até ela
      decidindo = decidindo.filter { id in l.contains(where: { $0.id == id }) }
    case .decisao(let id, let resultado):
      guard decidindo.contains(id) else { return }
      decidindo.remove(id)
      ultimoResultado = (id, resultado)
    case .execucoes(let l):
      execucoes = l
    case .reacao(let agente, let reacao, let texto):
      ultimaReacao = (agente, reacao, texto)
      avisoSeq += 1
      avisoAtivo = true
      mudaVista(vistaAtual)
    case .encerrar:
      encerrado = true
    }
  }

  /// A linha para o app quando a pessoa age. Pedido que o app não mandou: nada.
  /// Risco alto não se aprova no notch: permitir vira abrir o app.
  /// Permitir e recusar levam a versão do pedido que está na tela (#557), valem uma vez só até
  /// o app responder (`decisao`) e só por clique ou por tecla com o painel em foco (#504).
  public func acao(_ a: AcaoPessoa, origem: Origem = .clique) -> String? {
    switch a {
    case .permitir(let id), .recusar(let id):
      guard let p = pedidos.first(where: { $0.id == id }) else { return nil }
      if case .teclado(painelEmFoco: false) = origem { return nil }
      if decidindo.contains(id) { return nil }
      if case .permitir = a, p.risco == .alto { return escreve(.abrir(id: id)) }
      decidindo.insert(id)
      aoMudar?()
      if case .permitir = a { return escreve(.permitir(id: id, versao: p.versao)) }
      return escreve(.recusar(id: id, versao: p.versao))
    case .abrir(let id):
      if let id, !pedidos.contains(where: { $0.id == id }) { return nil }
      return escreve(.abrir(id: id))
    }
  }

  /// Permitir e recusar ficam desligados enquanto a decisão deste pedido não volta.
  public func podeDecidir(_ id: String) -> Bool {
    pedidos.contains(where: { $0.id == id }) && !decidindo.contains(id)
  }

  /// O botão que o cartão mostra no lugar de Permitir.
  public func podePermitirNoNotch(_ id: String) -> Bool {
    pedidos.first(where: { $0.id == id }).map { $0.risco != .alto } ?? false
  }
}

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

public final class Ajudante {
  public private(set) var time: [Agente] = []
  public private(set) var pedeVoce = 0
  public private(set) var pedidos: [Pedido] = []
  public private(set) var execucoes: [Execucao] = []
  public private(set) var ultimaReacao: (agente: String, reacao: TipoReacao, texto: String)?
  public private(set) var encerrado = false

  public init() {}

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
    case .execucoes(let l):
      execucoes = l
    case .reacao(let agente, let reacao, let texto):
      ultimaReacao = (agente, reacao, texto)
    case .encerrar:
      encerrado = true
    }
  }

  /// A linha para o app quando a pessoa age. Pedido que o app não mandou: nada.
  /// Risco alto não se aprova no notch: permitir vira abrir o app.
  /// Permitir e recusar levam a versão do pedido que está na tela (#557).
  public func acao(_ a: AcaoPessoa) -> String? {
    switch a {
    case .permitir(let id):
      guard let p = pedidos.first(where: { $0.id == id }) else { return nil }
      return escreve(p.risco == .alto ? .abrir(id: id) : .permitir(id: id, versao: p.versao))
    case .recusar(let id):
      guard let p = pedidos.first(where: { $0.id == id }) else { return nil }
      return escreve(.recusar(id: id, versao: p.versao))
    case .abrir(let id):
      if let id, !pedidos.contains(where: { $0.id == id }) { return nil }
      return escreve(.abrir(id: id))
    }
  }

  /// O botão que o cartão mostra no lugar de Permitir.
  public func podePermitirNoNotch(_ id: String) -> Bool {
    pedidos.first(where: { $0.id == id }).map { $0.risco != .alto } ?? false
  }
}

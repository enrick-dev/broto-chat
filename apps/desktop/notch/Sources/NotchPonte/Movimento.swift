// Quanto o Broto do notch se mexe (ADR 0039, passo 5). Regra pura, sem AppKit: o painel e o
// WKWebView só leem o resultado. Quem mede a bateria e o movimento reduzido é o `Sistema`, no
// executável; aqui só se decide.
//
// - Economia de energia ligada, ou bateria baixa (na bateria e com 20% ou menos): nada se mexe.
// - Movimento reduzido nos ajustes de acessibilidade do Mac: nada se mexe.
// - Recolhido: poucos quadros por segundo.
// - Aviso ou aberto: animação cheia.

import Foundation

/// O que o notch mostra agora.
public enum Vista: String, Equatable {
  case recolhido
  case aviso
  case aberto
}

/// A energia do Mac, como o ajudante a vê.
public struct Energia: Equatable {
  /// tirando energia da bateria (fora da tomada)
  public var naBateria: Bool
  /// carga da bateria, de 0 a 100; nil sem bateria (Mac de mesa) ou sem leitura
  public var nivel: Int?
  /// modo de economia de energia (Pouca energia) ligado
  public var economia: Bool

  public init(naBateria: Bool = false, nivel: Int? = nil, economia: Bool = false) {
    self.naBateria = naBateria
    self.nivel = nivel
    self.economia = economia
  }

  /// Na tomada, sem economia: o normal.
  public static let tomada = Energia()
}

/// Quanto o Broto se mexe.
public enum Movimento: Equatable {
  /// congelado num quadro só
  case parado
  /// alguns quadros por segundo
  case poucosQuadros(Int)
  /// animação cheia
  case cheio
}

/// Na bateria com esta carga ou menos, a bateria é baixa.
public let bateriaBaixa = 20
/// Quadros por segundo do Broto recolhido.
public let quadrosRecolhido = 4

/// Economia ou bateria baixa: a animação para inteira.
public func poupaEnergia(_ e: Energia) -> Bool {
  if e.economia { return true }
  guard e.naBateria, let nivel = e.nivel else { return false }
  return nivel <= bateriaBaixa
}

/// A regra: quanto o Broto se mexe nesta vista, com esta energia e este ajuste de movimento.
public func movimento(vista: Vista, energia: Energia, reduzMovimento: Bool) -> Movimento {
  if poupaEnergia(energia) || reduzMovimento { return .parado }
  switch vista {
  case .recolhido: return .poucosQuadros(quadrosRecolhido)
  case .aviso, .aberto: return .cheio
  }
}

// Onde o painel do notch fica (ADR 0039, passo 2). Sem AppKit: o painel mede as telas com
// NSScreen e passa os números para cá, então a conta é testável sem tela.
// Coordenadas como as do AppKit: origem embaixo à esquerda, y cresce para cima.

import Foundation

public struct Retangulo: Equatable {
  public var x: Double
  public var y: Double
  public var largura: Double
  public var altura: Double

  public init(x: Double, y: Double, largura: Double, altura: Double) {
    self.x = x
    self.y = y
    self.largura = largura
    self.altura = altura
  }

  public var maxX: Double { x + largura }
  public var maxY: Double { y + altura }
  public var meioX: Double { x + largura / 2 }

  /// O mesmo retângulo com `folga` a mais de cada lado (negativa encolhe).
  public func com(folga: Double) -> Retangulo {
    Retangulo(x: x - folga, y: y - folga, largura: largura + 2 * folga, altura: altura + 2 * folga)
  }

  public func contem(_ p: Ponto) -> Bool {
    p.x >= x && p.x <= maxX && p.y >= y && p.y <= maxY
  }

  /// Distância do ponto até a borda mais perto; 0 dentro.
  public func distancia(ate p: Ponto) -> Double {
    let dx = max(x - p.x, 0, p.x - maxX)
    let dy = max(y - p.y, 0, p.y - maxY)
    return (dx * dx + dy * dy).squareRoot()
  }
}

public struct Ponto: Equatable {
  public var x: Double
  public var y: Double

  public init(x: Double, y: Double) {
    self.x = x
    self.y = y
  }
}

/// O que o painel sabe de uma tela.
public struct Tela: Equatable {
  /// UUID do monitor (`CGDisplayCreateUUIDFromDisplayID`). Fica igual ao religar o cabo, ao
  /// contrário do `NSScreenNumber`.
  public var id: String
  /// `NSScreen.frame`
  public var quadro: Retangulo
  /// `NSScreen.visibleFrame.maxY`: onde a barra de menu termina, embaixo.
  public var visivelTopo: Double
  /// `NSScreen.safeAreaInsets.top`: a altura do notch; 0 em tela sem notch.
  public var topoSeguro: Double
  /// `NSScreen.auxiliaryTopLeftArea` e `auxiliaryTopRightArea`: a faixa de cada lado do notch.
  public var auxEsquerda: Retangulo?
  public var auxDireita: Retangulo?

  public init(
    id: String, quadro: Retangulo, visivelTopo: Double? = nil, topoSeguro: Double = 0,
    auxEsquerda: Retangulo? = nil, auxDireita: Retangulo? = nil
  ) {
    self.id = id
    self.quadro = quadro
    self.visivelTopo = visivelTopo ?? quadro.maxY
    self.topoSeguro = topoSeguro
    self.auxEsquerda = auxEsquerda
    self.auxDireita = auxDireita
  }

  public var temNotch: Bool { topoSeguro > 0 }

  /// Altura da barra de menu. Com a barra oculta, `visibleFrame` vai até o topo e a conta dá 0:
  /// aí vale a espessura da barra do sistema.
  public func alturaBarra(espessuraSistema: Double) -> Double {
    let medida = quadro.maxY - visivelTopo
    return medida > 0 ? medida : espessuraSistema
  }

  /// O notch real: largura da tela menos as duas faixas auxiliares, altura do topo seguro e
  /// centrado entre elas. Sem as faixas (o macOS às vezes não as dá), uma largura reserva no
  /// meio da tela. Nil em tela sem notch.
  public var notch: Retangulo? {
    guard temNotch else { return nil }
    let y = quadro.maxY - topoSeguro
    if let e = auxEsquerda, let d = auxDireita {
      let largura = quadro.largura - e.largura - d.largura
      if largura > 0 {
        return Retangulo(x: quadro.x + e.largura, y: y, largura: largura, altura: topoSeguro)
      }
    }
    let l = Medidas.notchReserva
    return Retangulo(x: quadro.meioX - l / 2, y: y, largura: l, altura: topoSeguro)
  }
}

public enum Forma: Equatable {
  /// Encaixado no notch, com uma asa de cada lado para o Broto do time.
  case notch
  /// Mac sem notch ou monitor externo: pílula centralizada no topo.
  case pilula
}

public enum Medidas {
  /// Largura de cada asa ao lado do notch, onde fica o Broto (spec #476).
  public static let asa: Double = 36
  /// Largura do notch quando o macOS não dá as faixas auxiliares (o do MacBook Pro 14").
  public static let notchReserva: Double = 185
  public static let pilulaLargura: Double = 200
  /// A pílula nunca passa disto, nem da altura da barra de menu.
  public static let pilulaAlturaMax: Double = 24
  /// O painel tem tamanho fixo: o estado aberto (#476) mais folga para a mola. A forma cresce
  /// dentro dele, e a janela não muda de tamanho a cada quadro da animação.
  public static let painelLargura: Double = 560
  public static let painelAltura: Double = 320
  /// Folga da área de passar o mouse em volta do notch. Sem notch é zero, para não roubar o
  /// clique da barra do app logo abaixo.
  public static let folgaPonteiroNotch: Double = 6
}

/// Onde tudo fica numa tela: o painel (fixo) e a ilha (a forma preta) dentro dele.
public struct Posicao: Equatable {
  public var forma: Forma
  /// UUID da tela escolhida.
  public var tela: String
  /// Quadro do painel, em coordenadas da tela.
  public var painel: Retangulo
  /// A ilha recolhida, em coordenadas da tela.
  public var ilha: Retangulo
  /// Onde o ponteiro faz o painel aceitar clique; fora dele o clique atravessa.
  public var areaPonteiro: Retangulo

  /// A ilha em coordenadas do painel (para desenhar).
  public var ilhaNoPainel: Retangulo {
    Retangulo(
      x: ilha.x - painel.x, y: ilha.y - painel.y, largura: ilha.largura, altura: ilha.altura)
  }
}

/// A tela do notch: a preferida pelo UUID, se ainda está ligada; senão a com notch; senão a
/// primeira da lista (a da barra de menu). Nenhuma tela: nil, e o painel fica escondido.
public func escolheTela(_ telas: [Tela], preferida: String? = nil) -> Tela? {
  if let id = preferida, let t = telas.first(where: { $0.id == id }) { return t }
  return telas.first(where: { $0.temNotch }) ?? telas.first
}

/// O painel e a ilha numa tela.
public func posicao(em t: Tela, espessuraBarra: Double) -> Posicao {
  let forma: Forma
  let ilha: Retangulo
  if let n = t.notch {
    forma = .notch
    ilha = Retangulo(
      x: n.x - Medidas.asa, y: n.y, largura: n.largura + 2 * Medidas.asa, altura: n.altura)
  } else {
    forma = .pilula
    let altura = min(Medidas.pilulaAlturaMax, t.alturaBarra(espessuraSistema: espessuraBarra))
    // centrada na faixa da barra de menu
    let barra = t.alturaBarra(espessuraSistema: espessuraBarra)
    ilha = Retangulo(
      x: t.quadro.meioX - Medidas.pilulaLargura / 2,
      y: t.quadro.maxY - barra + (barra - altura) / 2,
      largura: Medidas.pilulaLargura, altura: altura)
  }
  let painel = Retangulo(
    x: ilha.meioX - Medidas.painelLargura / 2, y: t.quadro.maxY - Medidas.painelAltura,
    largura: Medidas.painelLargura, altura: Medidas.painelAltura)
  let folga = forma == .notch ? Medidas.folgaPonteiroNotch : 0
  var area = ilha.com(folga: folga)
  // a folga não sobe além da borda da tela
  area.altura = min(area.maxY, t.quadro.maxY) - area.y
  return Posicao(forma: forma, tela: t.id, painel: painel, ilha: ilha, areaPonteiro: area)
}

/// Escolhe a tela e calcula a posição de uma vez.
public func posicao(telas: [Tela], preferida: String? = nil, espessuraBarra: Double = 24)
  -> Posicao?
{
  guard let t = escolheTela(telas, preferida: preferida) else { return nil }
  return posicao(em: t, espessuraBarra: espessuraBarra)
}

/// De quanto em quanto tempo ler o ponteiro. Perto ou aberto, 60 Hz; na faixa em volta, 20 Hz;
/// longe, 8 Hz. Ler por Timer, e não por evento global de mouse, deixa o recolhido quase sem CPU.
public enum Ritmo {
  public static let faixa: Double = 80

  public static func hertz(distancia: Double, aberto: Bool) -> Double {
    if aberto || distancia <= 0 { return 60 }
    if distancia <= faixa { return 20 }
    return 8
  }
}

/// Uma janela de outro app, como o `CGWindowListCopyWindowInfo` devolve (coordenadas do
/// Quartz: origem em cima à esquerda da tela principal).
public struct JanelaDeFora: Equatable {
  public var camada: Int
  public var limites: Retangulo
  public var doProprioAjudante: Bool

  public init(camada: Int, limites: Retangulo, doProprioAjudante: Bool = false) {
    self.camada = camada
    self.limites = limites
    self.doProprioAjudante = doProprioAjudante
  }
}

/// Converte um quadro do AppKit para o Quartz, dada a altura da tela principal.
public func paraQuartz(_ r: Retangulo, alturaPrincipal: Double) -> Retangulo {
  Retangulo(x: r.x, y: alturaPrincipal - r.maxY, largura: r.largura, altura: r.altura)
}

/// Há um app em tela cheia nesta tela? Uma janela normal (camada 0) de outro app cobrindo a
/// tela inteira, barra de menu incluída. Janela maximizada não conta: ela deixa a barra de menu.
public func emTelaCheia(janelas: [JanelaDeFora], telaQuartz: Retangulo) -> Bool {
  janelas.contains { j in
    !j.doProprioAjudante && j.camada == 0 && cobre(j.limites, telaQuartz)
  }
}

private func cobre(_ j: Retangulo, _ t: Retangulo) -> Bool {
  let folga = 1.0
  return j.x <= t.x + folga && j.y <= t.y + folga && j.maxX >= t.maxX - folga
    && j.maxY >= t.maxY - folga
}

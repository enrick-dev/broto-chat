// Onde o notch fica na tela (ADR 0039, passo 2). Só contas, sem AppKit: o painel lê as telas do
// NSScreen, passa para cá e só aplica o resultado. Assim cada caso (com notch, sem notch, monitor
// externo, tela cheia) tem teste sem precisar de tela.
//
// Coordenadas: as do AppKit (origem no canto de baixo da tela principal, y para cima), salvo onde
// o nome diz CG (origem no canto de cima, y para baixo, como o CGWindowList devolve).

import CoreGraphics

/// O que o painel precisa saber de uma tela, lido do NSScreen.
public struct DadosTela: Equatable {
  /// UUID do monitor (estável entre religadas, ao contrário do número da tela)
  public let id: String?
  /// `frame`
  public let quadro: CGRect
  /// `visibleFrame`: sem a barra de menu e o Dock
  public let visivel: CGRect
  /// `safeAreaInsets.top`: maior que zero só em tela com notch
  public let topoSeguro: CGFloat
  /// `auxiliaryTopLeftArea` e `auxiliaryTopRightArea`: a barra de menu de cada lado do notch
  public let auxEsquerda: CGRect?
  public let auxDireita: CGRect?

  public init(
    id: String?, quadro: CGRect, visivel: CGRect, topoSeguro: CGFloat, auxEsquerda: CGRect?,
    auxDireita: CGRect?
  ) {
    self.id = id
    self.quadro = quadro
    self.visivel = visivel
    self.topoSeguro = topoSeguro
    self.auxEsquerda = auxEsquerda
    self.auxDireita = auxDireita
  }

  /// Tem notch: área segura no topo. Só tela com notch tem `safeAreaInsets.top` maior que zero.
  public var temNotch: Bool { topoSeguro > 0 }

  /// O vão entre as duas áreas auxiliares, quando dá para medir: maior que zero e menor que a
  /// tela. Sem isso, o notch fica com a largura padrão, centrado.
  public var vaoMedido: (x: CGFloat, largura: CGFloat)? {
    guard let e = auxEsquerda, let d = auxDireita else { return nil }
    let l = quadro.width - e.width - d.width
    guard l > 0, l < quadro.width else { return nil }
    return (quadro.minX + e.width, l)
  }
}

/// Medidas do painel. O painel já nasce do tamanho do notch aberto (passo 3); fora da ilha o
/// clique atravessa.
public enum Medidas {
  /// largura e altura do notch aberto (pedidos, execuções), como na spec v2 da #476
  public static let larguraAberta: CGFloat = 600
  public static let alturaAberta: CGFloat = 160
  /// recolhido: uma aba de cada lado do notch, para o broto do time e o "pede você" (#476)
  public static let abaRecolhida: CGFloat = 72
  /// notch sem as áreas auxiliares medidas: a largura dos MacBook com notch
  public static let larguraNotchPadrao: CGFloat = 184
  /// sem notch: a pílula no topo
  public static let larguraPilula: CGFloat = 180
  /// folga da pílula até a borda de cima e até a de baixo da barra de menu
  public static let folgaPilula: CGFloat = 2
  /// barra de menu quando ela está escondida (some sozinha ou tela cheia)
  public static let alturaBarraPadrao: CGFloat = 24
}

/// Onde pôr o painel numa tela.
public struct Posicao: Equatable {
  /// o quadro do painel (NSPanel.setFrame)
  public let painel: CGRect
  /// a ilha recolhida, o que aparece: o notch com uma aba de cada lado para o broto do time, ou a
  /// pílula em tela sem notch. É também a área do mouse: dentro dela o painel recebe o clique;
  /// fora, o clique atravessa para a janela de baixo.
  public let ilha: CGRect
  /// o notch de verdade, medido; nil em tela sem notch
  public let notch: CGRect?

  public var temNotch: Bool { notch != nil }
}

/// Calcula onde fica o notch na tela.
/// - Com notch: o notch é o vão entre as duas áreas auxiliares, da altura da área segura do topo.
///   Sem as áreas medidas, a largura padrão, centrado. A ilha é ele com uma aba de 72 pt de cada
///   lado, para o broto do time (passo 3).
/// - Sem notch (Mac sem notch ou monitor externo): uma pílula centralizada dentro da barra de
///   menu. A área do mouse não cresce além dela, para não roubar clique da janela de baixo.
public func posicao(em tela: DadosTela, alturaBarra: CGFloat = Medidas.alturaBarraPadrao) -> Posicao {
  let q = tela.quadro
  if tela.temNotch {
    let altura = tela.topoSeguro
    let largura = min(Medidas.larguraNotchPadrao, q.width)
    let vao = tela.vaoMedido ?? (q.midX - largura / 2, largura)
    let notch = CGRect(x: vao.x, y: q.maxY - altura, width: vao.largura, height: altura)
    let ilha = notch.insetBy(dx: -Medidas.abaRecolhida, dy: 0).intersection(q)
    let painel = painelCentrado(em: notch.midX, quadro: q, largura: max(Medidas.larguraAberta, ilha.width))
    return Posicao(painel: painel, ilha: ilha, notch: notch)
  }
  let barra = alturaDaBarra(tela, padrao: alturaBarra)
  let alturaPilula = max(barra - 2 * Medidas.folgaPilula, 8)
  let pilula = CGRect(
    x: q.midX - Medidas.larguraPilula / 2, y: q.maxY - Medidas.folgaPilula - alturaPilula,
    width: Medidas.larguraPilula, height: alturaPilula)
  let painel = painelCentrado(em: q.midX, quadro: q, largura: Medidas.larguraAberta)
  return Posicao(painel: painel, ilha: pilula, notch: nil)
}

/// A altura da barra de menu nesta tela. Escondida (some sozinha ou tela cheia), a padrão.
public func alturaDaBarra(_ tela: DadosTela, padrao: CGFloat = Medidas.alturaBarraPadrao) -> CGFloat {
  let medida = tela.quadro.maxY - tela.visivel.maxY
  return medida > 0 ? medida : padrao
}

private func painelCentrado(em meio: CGFloat, quadro q: CGRect, largura: CGFloat) -> CGRect {
  let l = min(largura, q.width)
  let x = min(max(meio - l / 2, q.minX), q.maxX - l)
  let h = min(Medidas.alturaAberta, q.height)
  return CGRect(x: x, y: q.maxY - h, width: l, height: h)
}

/// Qual tela recebe o notch: a que a pessoa escolheu (pelo UUID, se ainda estiver ligada), senão
/// a que tem notch, senão a da barra de menu (a primeira). Com o Mac fechado, a tela embutida some
/// da lista e o notch vai para a da barra de menu.
public func indiceDaTela(_ telas: [DadosTela], escolhida: String? = nil) -> Int? {
  guard !telas.isEmpty else { return nil }
  if let escolhida, let i = telas.firstIndex(where: { $0.id == escolhida }) { return i }
  return telas.firstIndex(where: { $0.temNotch }) ?? 0
}

/// Uma janela da lista do sistema (CGWindowListCopyWindowInfo, só as visíveis). Camada, dono e
/// quadro não pedem a permissão de gravar a tela.
public struct JanelaVisivel: Equatable {
  public let camada: Int
  public let pid: Int32
  public let quadroCG: CGRect

  public init(camada: Int, pid: Int32, quadroCG: CGRect) {
    self.camada = camada
    self.pid = pid
    self.quadroCG = quadroCG
  }
}

/// O quadro de uma tela nas coordenadas CG. `alturaPrincipal`: a altura da tela da barra de menu,
/// que é a origem das duas.
public func quadroCG(_ quadro: CGRect, alturaPrincipal: CGFloat) -> CGRect {
  CGRect(x: quadro.minX, y: alturaPrincipal - quadro.maxY, width: quadro.width, height: quadro.height)
}

/// Algum app está em tela cheia nesta tela: uma janela comum (camada 0), de outro processo, que
/// cobre a tela inteira, barra de menu inclusive. Janela só maximizada não cobre a barra e não
/// conta. O painel já não entra no espaço de tela cheia (sem `fullScreenAuxiliary`); isto cobre
/// também apresentação e jogo que tomam a tela sem criar espaço próprio.
public func emTelaCheia(_ janelas: [JanelaVisivel], telaCG: CGRect, meuPid: Int32) -> Bool {
  janelas.contains { j in
    j.camada == 0 && j.pid != meuPid && quaseIgual(j.quadroCG, telaCG)
  }
}

private func quaseIgual(_ a: CGRect, _ b: CGRect) -> Bool {
  abs(a.minX - b.minX) <= 1 && abs(a.minY - b.minY) <= 1 && abs(a.width - b.width) <= 1
    && abs(a.height - b.height) <= 1
}

/// O que o notch mostra, do ponto de vista da área: recolhido, aviso ou aberto.
public enum AreaVista: Equatable {
  case recolhido
  case aviso
  case aberto
}

extension Medidas {
  /// o aviso cresce até esta largura e ganha esta altura abaixo da ilha
  public static let larguraAviso: CGFloat = 440
  public static let alturaAvisoExtra: CGFloat = 30
}

/// A área que a vista ocupa na tela, nas coordenadas da tela: o que se desenha e onde o painel
/// recebe o mouse. Sempre dentro do painel. Recolhido é a ilha; aviso é a ilha mais larga e mais
/// alta; aberto é o painel inteiro (600 × 160).
public func areaDaVista(_ p: Posicao, _ v: AreaVista) -> CGRect {
  switch v {
  case .recolhido:
    return p.ilha
  case .aberto:
    return p.painel
  case .aviso:
    let largura = min(max(p.ilha.width, Medidas.larguraAviso), p.painel.width)
    let altura = min(p.ilha.height + Medidas.alturaAvisoExtra, p.painel.height)
    let meio = p.notch?.midX ?? p.ilha.midX
    let x = min(max(meio - largura / 2, p.painel.minX), p.painel.maxX - largura)
    return CGRect(x: x, y: p.painel.maxY - altura, width: largura, height: altura)
  }
}

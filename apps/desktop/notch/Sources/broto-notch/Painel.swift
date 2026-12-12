// O painel do notch (ADR 0039, passo 2): sem borda, sem roubar o foco, acima da barra de menu.
// Tamanho fixo e transparente; a forma preta (a ilha) é desenhada dentro dele. Encaixa no notch
// real ou vira pílula, refaz a posição quando as telas mudam e some com app em tela cheia.
// O Broto e os estados (recolhido, aviso, aberto) entram no passo 3.

import AppKit
import NotchPonte

/// NSPanel que o macOS não empurra para baixo da barra de menu.
final class JanelaDoNotch: NSPanel {
  override var canBecomeKey: Bool { true }
  override var canBecomeMain: Bool { false }

  override func constrainFrameRect(_ frameRect: NSRect, to screen: NSScreen?) -> NSRect {
    frameRect
  }
}

/// Desenha só a ilha: preta como o notch. Com notch, reta em cima e arredondada embaixo; sem
/// notch, pílula. O resto do painel é transparente.
final class FormaView: NSView {
  var forma: Forma = .notch { didSet { needsDisplay = true } }
  var ilha: NSRect = .zero { didSet { needsDisplay = true } }

  override var isFlipped: Bool { false }

  override func draw(_ dirtyRect: NSRect) {
    NSColor.black.setFill()
    let r = ilha
    switch forma {
    case .pilula:
      NSBezierPath(roundedRect: r, xRadius: r.height / 2, yRadius: r.height / 2).fill()
    case .notch:
      let raio = min(10, r.height / 2)
      let p = NSBezierPath()
      p.move(to: NSPoint(x: r.minX, y: r.maxY))
      p.line(to: NSPoint(x: r.maxX, y: r.maxY))
      p.line(to: NSPoint(x: r.maxX, y: r.minY + raio))
      p.appendArc(
        withCenter: NSPoint(x: r.maxX - raio, y: r.minY + raio), radius: raio, startAngle: 0,
        endAngle: 270, clockwise: true)
      p.line(to: NSPoint(x: r.minX + raio, y: r.minY))
      p.appendArc(
        withCenter: NSPoint(x: r.minX + raio, y: r.minY + raio), radius: raio, startAngle: 270,
        endAngle: 180, clockwise: true)
      p.close()
      p.fill()
    }
  }
}

final class Painel {
  private let janela: JanelaDoNotch
  private let vista = FormaView()
  private let ponteiro = Ponteiro()
  private var posicaoAtual: Posicao?
  private var observadores: [(NotificationCenter, NSObjectProtocol)] = []
  /// Tela escolhida pelo UUID. Fica igual quando o monitor é religado.
  var telaPreferida: String?

  init() {
    janela = JanelaDoNotch(
      contentRect: NSRect(x: 0, y: 0, width: Medidas.painelLargura, height: Medidas.painelAltura),
      styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: true)
    janela.isFloatingPanel = true
    janela.becomesKeyOnlyIfNeeded = true
    janela.hidesOnDeactivate = false
    // acima da barra de menu
    janela.level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.mainMenuWindow)) + 3)
    // em todas as mesas; sem .fullScreenAuxiliary: não aparece sobre app em tela cheia
    janela.collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle]
    janela.isOpaque = false
    janela.backgroundColor = .clear
    janela.hasShadow = false
    janela.isMovable = false
    janela.isReleasedWhenClosed = false
    // o clique atravessa o painel; só a ilha o pega, com o ponteiro em cima
    janela.ignoresMouseEvents = true
    janela.contentView = vista
    ponteiro.aoLer = { [weak self] p in self?.ponteiroEm(p) }
  }

  func liga() {
    observa(NotificationCenter.default, NSApplication.didChangeScreenParametersNotification) {
      $0.atualiza()
    }
    let espaco = NSWorkspace.shared.notificationCenter
    for nome in [
      NSWorkspace.activeSpaceDidChangeNotification, NSWorkspace.didActivateApplicationNotification,
      NSWorkspace.didWakeNotification,
    ] {
      observa(espaco, nome) { painel in
        painel.atualiza()
        // a animação de entrar e sair da tela cheia termina depois do aviso
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { [weak painel] in painel?.atualiza() }
      }
    }
    ponteiro.liga()
    atualiza()
  }

  func desliga() {
    for (centro, o) in observadores { centro.removeObserver(o) }
    observadores.removeAll()
    ponteiro.desliga()
    janela.orderOut(nil)
  }

  private func observa(_ centro: NotificationCenter, _ nome: Notification.Name, _ faz: @escaping (Painel) -> Void) {
    let o = centro.addObserver(forName: nome, object: nil, queue: .main) { [weak self] _ in
      if let self { faz(self) }
    }
    observadores.append((centro, o))
  }

  /// Mede as telas de novo e reposiciona, sempre e sem animação, mesmo se a tela é a mesma
  /// (a barra ou a resolução podem ter mudado). Depois decide se aparece.
  func atualiza() {
    let telas = Telas.todas()
    guard
      let p = posicao(
        telas: telas.map(\.0), preferida: telaPreferida, espessuraBarra: Telas.espessuraBarra),
      let screen = telas.first(where: { $0.0.id == p.tela })?.1
    else {
      posicaoAtual = nil
      ponteiro.alvo = nil
      janela.orderOut(nil)
      return
    }
    posicaoAtual = p
    ponteiro.alvo = p.ilha
    vista.forma = p.forma
    vista.ilha = Telas.rect(p.ilhaNoPainel)
    let quadro = Telas.rect(p.painel)
    if janela.frame != quadro { janela.setFrame(quadro, display: false) }
    if Telas.telaCheia(em: screen) {
      janela.orderOut(nil)
    } else {
      janela.orderFrontRegardless()
    }
  }

  private func ponteiroEm(_ p: Ponto) {
    let dentro = posicaoAtual?.areaPonteiro.contem(p) ?? false
    if janela.ignoresMouseEvents == dentro { janela.ignoresMouseEvents = !dentro }
  }
}

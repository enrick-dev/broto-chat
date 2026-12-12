// O painel do notch (ADR 0039, passo 2): um NSPanel sem borda, que não rouba o foco, acima da
// barra de menu. As contas de posição ficam em NotchTela; aqui só se lê o NSScreen e se aplica.
// O conteúdo (o broto num WKWebView e os estados) entra no passo 3.

import AppKit
import NotchTela

/// O painel não vira janela principal nem chave: o foco fica no app em que a pessoa está.
final class PainelNotch: NSPanel {
  override var canBecomeKey: Bool { false }
  override var canBecomeMain: Bool { false }

  /// Sem isto o AppKit empurra o painel para baixo da barra de menu.
  override func constrainFrameRect(_ frameRect: NSRect, to screen: NSScreen?) -> NSRect { frameRect }
}

/// Preto do hardware: a ilha tem de sumir no notch, não é cor de marca. Vai apontar para o token
/// `notch` (#000) quando ele existir em packages/tokens.
let corDoNotch = NSColor.black

/// Desenha a ilha recolhida: preta, como o notch. Com notch, os cantos de cima são retos (ela sai
/// da borda da tela) e os de baixo, redondos; sem notch, uma pílula.
final class VistaIlha: NSView {
  var ilha: CGRect = .zero {
    didSet { if ilha != oldValue { needsDisplay = true } }
  }
  var temNotch = true {
    didSet { if temNotch != oldValue { needsDisplay = true } }
  }

  override var isOpaque: Bool { false }

  override func draw(_ dirtyRect: NSRect) {
    guard !ilha.isEmpty else { return }
    corDoNotch.setFill()
    if temNotch {
      caminhoComCantosDeBaixo(ilha, raio: min(ilha.height / 3, 12)).fill()
    } else {
      NSBezierPath(roundedRect: ilha, xRadius: ilha.height / 2, yRadius: ilha.height / 2).fill()
    }
  }

  private func caminhoComCantosDeBaixo(_ r: CGRect, raio: CGFloat) -> NSBezierPath {
    let p = NSBezierPath()
    p.move(to: CGPoint(x: r.minX, y: r.maxY))
    p.line(to: CGPoint(x: r.maxX, y: r.maxY))
    p.line(to: CGPoint(x: r.maxX, y: r.minY + raio))
    p.appendArc(
      withCenter: CGPoint(x: r.maxX - raio, y: r.minY + raio), radius: raio, startAngle: 0, endAngle: 270,
      clockwise: true)
    p.line(to: CGPoint(x: r.minX + raio, y: r.minY))
    p.appendArc(
      withCenter: CGPoint(x: r.minX + raio, y: r.minY + raio), radius: raio, startAngle: 270, endAngle: 180,
      clockwise: true)
    p.close()
    return p
  }
}

/// Acima da barra de menu (e dos menus dela), como o notch.
let nivelDoNotch = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.mainMenuWindow)) + 3)

/// Liga o painel às telas: escolhe a tela, posiciona, some em tela cheia e deixa o clique
/// atravessar fora da ilha. Tudo por aviso do sistema, sem relógio fixo: parado, não gasta nada.
final class Notch {
  let painel: PainelNotch
  private let vista = VistaIlha()
  /// A página do broto (WKWebView). Sem os arquivos dela, o painel cai na ilha preta de antes.
  private var pagina: PaginaDoNotch?
  private(set) var posicaoAtual: Posicao?
  private var areaVista: AreaVista = .recolhido
  private var ultimaCena: String?
  /// o mouse entrou na área do notch (abre) ou saiu dela (fecha); roda na linha principal
  var aoMouse: ((Bool) -> Void)?
  /// a pessoa clicou em algo da página
  var aoAgir: ((PedidoDaPagina) -> Void)?
  private var mouseDentro = false
  /// UUID da tela escolhida pela pessoa (o ajuste vem no passo 5); nil: a de notch ou a da barra
  var telaEscolhida: String? {
    didSet { if telaEscolhida != oldValue { atualiza() } }
  }
  private var observadores: [(NotificationCenter, NSObjectProtocol)] = []
  private var monitores: [Any] = []
  private var conferencia: DispatchWorkItem?
  /// O aviso do sistema chega antes de a lista de janelas mudar (um app que sai da tela cheia ou
  /// fecha ainda aparece nela por um instante). Por isso cada aviso confere de novo depois disso.
  static let esperaDaLista: TimeInterval = 0.6

  init() {
    painel = PainelNotch(
      contentRect: .zero, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
    // isFloatingPanel volta o nível para .floating: tem de vir antes do nível
    painel.isFloatingPanel = true
    // acima da barra de menu, em todos os espaços, fora do Exposé e do ⌘Tab. Sem
    // fullScreenAuxiliary: o painel não entra no espaço de um app em tela cheia (ADR 0039).
    painel.level = nivelDoNotch
    painel.collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle]
    painel.hidesOnDeactivate = false
    painel.becomesKeyOnlyIfNeeded = true
    painel.isOpaque = false
    painel.backgroundColor = .clear
    painel.hasShadow = false
    painel.isMovable = false
    painel.isReleasedWhenClosed = false
    painel.animationBehavior = .none
    painel.acceptsMouseMovedEvents = true
    // por padrão o clique atravessa; só dentro da ilha o painel o recebe
    painel.ignoresMouseEvents = true
    vista.autoresizingMask = [.width, .height]
    painel.contentView = vista
    if let pasta = pastaDaPagina() {
      let p = PaginaDoNotch(pasta: pasta)
      p.vista.frame = vista.bounds
      p.vista.autoresizingMask = [.width, .height]
      p.aoAgir = { [weak self] a in self?.aoAgir?(a) }
      vista.addSubview(p.vista)
      pagina = p
    } else {
      FileHandle.standardError.write(Data("broto-notch: sem a pasta notch-web; só a ilha preta\n".utf8))
    }

    observa(NotificationCenter.default, NSApplication.didChangeScreenParametersNotification)
    let ws = NSWorkspace.shared.notificationCenter
    observa(ws, NSWorkspace.activeSpaceDidChangeNotification)
    observa(ws, NSWorkspace.didActivateApplicationNotification)
    observa(ws, NSWorkspace.didDeactivateApplicationNotification)
    observa(ws, NSWorkspace.didHideApplicationNotification)
    observa(ws, NSWorkspace.didUnhideApplicationNotification)
    observa(ws, NSWorkspace.didTerminateApplicationNotification)
    observa(ws, NSWorkspace.didWakeNotification)
    observa(ws, NSWorkspace.screensDidWakeNotification)

    if let m = NSEvent.addGlobalMonitorForEvents(matching: [.mouseMoved], handler: { [weak self] _ in
      self?.acompanhaMouse()
    }) {
      monitores.append(m)
    }
    if let m = NSEvent.addLocalMonitorForEvents(
      matching: [.mouseMoved, .mouseExited],
      handler: { [weak self] e in
        self?.acompanhaMouse()
        return e
      })
    {
      monitores.append(m)
    }
    atualiza()
  }

  deinit {
    for (centro, o) in observadores { centro.removeObserver(o) }
    for m in monitores { NSEvent.removeMonitor(m) }
    conferencia?.cancel()
  }

  private func observa(_ centro: NotificationCenter, _ nome: Notification.Name) {
    let o = centro.addObserver(forName: nome, object: nil, queue: .main) { [weak self] _ in
      self?.atualiza()
      self?.confereDepois()
    }
    observadores.append((centro, o))
  }

  /// Uma só conferência pendente: avisos em rajada (troca de espaço) viram uma leitura.
  private func confereDepois() {
    conferencia?.cancel()
    let c = DispatchWorkItem { [weak self] in self?.atualiza() }
    conferencia = c
    DispatchQueue.main.asyncAfter(deadline: .now() + Notch.esperaDaLista, execute: c)
  }

  /// Refaz tudo: tela, posição e se aparece. Chamado ao abrir e a cada mudança de tela ou espaço.
  func atualiza() {
    let telas = NSScreen.screens
    let dados = telas.map(Notch.dados)
    guard let i = indiceDaTela(dados, escolhida: telaEscolhida) else {
      posicaoAtual = nil
      painel.orderOut(nil)
      return
    }
    let p = posicao(em: dados[i], alturaBarra: NSStatusBar.system.thickness)
    if p != posicaoAtual {
      posicaoAtual = p
      painel.setFrame(p.painel, display: false)
      // com a página, é ela que desenha; sem ela, a ilha preta
      vista.ilha = pagina == nil ? p.ilha.offsetBy(dx: -p.painel.minX, dy: -p.painel.minY) : .zero
      vista.temNotch = p.temNotch
      empurra()
    }
    // a tela da barra de menu é a origem das coordenadas CG
    let alturaPrincipal = telas.first?.frame.height ?? 0
    let cheia = emTelaCheia(
      Notch.janelasVisiveis(), telaCG: quadroCG(dados[i].quadro, alturaPrincipal: alturaPrincipal),
      meuPid: getpid())
    if cheia {
      painel.orderOut(nil)
    } else {
      painel.orderFrontRegardless()
    }
    acompanhaMouse()
  }

  /// A cena nova do ajudante e a vista dela. Na linha principal.
  func aplica(cena: String, vista nova: AreaVista) {
    ultimaCena = cena
    areaVista = nova
    empurra()
    acompanhaMouse()
  }

  /// Manda a cena e a geometria da vista de agora para a página.
  private func empurra() {
    guard let p = posicaoAtual, let cena = ultimaCena else { return }
    pagina?.envia(cena: cena, geo: geoJSON(p, area: areaDaVista(p, areaVista)))
  }

  private func acompanhaMouse() {
    guard let p = posicaoAtual, painel.isVisible else { return }
    let dentro = areaDaVista(p, areaVista).contains(NSEvent.mouseLocation)
    if painel.ignoresMouseEvents == dentro { painel.ignoresMouseEvents = !dentro }
    // aberto, vale a área aberta; recolhido ou aviso, entrar na área abre
    if dentro != mouseDentro {
      mouseDentro = dentro
      aoMouse?(dentro)
    }
  }

  static func dados(_ s: NSScreen) -> DadosTela {
    DadosTela(
      id: uuid(s), quadro: s.frame, visivel: s.visibleFrame, topoSeguro: s.safeAreaInsets.top,
      auxEsquerda: s.auxiliaryTopLeftArea, auxDireita: s.auxiliaryTopRightArea)
  }

  /// UUID do monitor: o número da tela muda ao religar o cabo ou reiniciar; o UUID não.
  static func uuid(_ s: NSScreen) -> String? {
    guard let n = s.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber,
      let u = CGDisplayCreateUUIDFromDisplayID(n.uint32Value)?.takeRetainedValue()
    else { return nil }
    return CFUUIDCreateString(nil, u) as String
  }

  /// As janelas visíveis agora. Só camada, dono e quadro: nada que peça permissão de gravar a tela.
  static func janelasVisiveis() -> [JanelaVisivel] {
    guard
      let lista = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID)
        as? [[String: Any]]
    else { return [] }
    return lista.compactMap { d in
      guard let camada = (d[kCGWindowLayer as String] as? NSNumber)?.intValue,
        let pid = (d[kCGWindowOwnerPID as String] as? NSNumber)?.int32Value,
        let b = d[kCGWindowBounds as String] as? NSDictionary,
        let r = CGRect(dictionaryRepresentation: b as CFDictionary)
      else { return nil }
      return JanelaVisivel(camada: camada, pid: pid, quadroCG: r)
    }
  }
}

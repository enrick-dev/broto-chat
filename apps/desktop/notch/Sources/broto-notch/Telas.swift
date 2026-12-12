// Lê as telas do AppKit e do Quartz e entrega números para a geometria (NotchPonte).

import AppKit
import NotchPonte

enum Telas {
  /// As telas ligadas, medidas, com o NSScreen de cada uma.
  static func todas() -> [(Tela, NSScreen)] {
    NSScreen.screens.map { (mede($0), $0) }
  }

  static func mede(_ s: NSScreen) -> Tela {
    var t = Tela(id: uuid(de: s), quadro: ret(s.frame), visivelTopo: Double(s.visibleFrame.maxY))
    if #available(macOS 12.0, *) {
      t.topoSeguro = Double(s.safeAreaInsets.top)
      t.auxEsquerda = s.auxiliaryTopLeftArea.map(ret)
      t.auxDireita = s.auxiliaryTopRightArea.map(ret)
    }
    return t
  }

  /// UUID do monitor: fica igual ao religar o cabo. Sem ele, o número da tela.
  static func uuid(de s: NSScreen) -> String {
    let chave = NSDeviceDescriptionKey("NSScreenNumber")
    guard let numero = s.deviceDescription[chave] as? NSNumber else { return "sem-numero" }
    let id = CGDirectDisplayID(numero.uint32Value)
    if let u = CGDisplayCreateUUIDFromDisplayID(id)?.takeRetainedValue(),
      let texto = CFUUIDCreateString(nil, u) as String?
    {
      return texto
    }
    return "tela-\(id)"
  }

  static var espessuraBarra: Double { Double(NSStatusBar.system.thickness) }

  static func ret(_ r: NSRect) -> Retangulo {
    Retangulo(x: Double(r.minX), y: Double(r.minY), largura: Double(r.width), altura: Double(r.height))
  }

  static func rect(_ r: Retangulo) -> NSRect {
    NSRect(x: r.x, y: r.y, width: r.largura, height: r.altura)
  }

  /// Algum app em tela cheia nesta tela? Lê só camada, limites e dono de cada janela visível:
  /// sem nome nem conteúdo, e sem pedir permissão de gravação de tela.
  static func telaCheia(em tela: NSScreen) -> Bool {
    guard
      let lista = CGWindowListCopyWindowInfo(
        [.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]],
      let principal = NSScreen.screens.first
    else { return false }
    let meu = Int(ProcessInfo.processInfo.processIdentifier)
    let janelas: [JanelaDeFora] = lista.compactMap { info in
      guard let camada = info[kCGWindowLayer as String] as? Int,
        let b = info[kCGWindowBounds as String] as? [String: Any],
        let limites = CGRect(dictionaryRepresentation: b as CFDictionary)
      else { return nil }
      let dono = info[kCGWindowOwnerPID as String] as? Int
      return JanelaDeFora(camada: camada, limites: ret(limites), doProprioAjudante: dono == meu)
    }
    let alvo = paraQuartz(ret(tela.frame), alturaPrincipal: Double(principal.frame.height))
    return emTelaCheia(janelas: janelas, telaQuartz: alvo)
  }
}

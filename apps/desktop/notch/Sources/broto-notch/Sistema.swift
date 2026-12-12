// O que o ajudante lê do Mac (ADR 0039, passo 5): se a tela tem notch, a bateria, o modo de
// economia de energia e o movimento reduzido. Só leitura local: sem rede, sem arquivo.

import AppKit
import Foundation
import IOKit.ps
import NotchPonte

/// Alguma tela deste Mac tem notch (a área segura do topo é maior que zero).
func temNotch() -> Bool {
  NSScreen.screens.contains { $0.safeAreaInsets.top > 0 }
}

/// Bateria e economia de energia agora.
func energiaAgora() -> Energia {
  var e = Energia(economia: ProcessInfo.processInfo.isLowPowerModeEnabled)
  guard let info = IOPSCopyPowerSourcesInfo()?.takeRetainedValue(),
    let fontes = IOPSCopyPowerSourcesList(info)?.takeRetainedValue() as? [CFTypeRef]
  else { return e }
  for fonte in fontes {
    guard let d = IOPSGetPowerSourceDescription(info, fonte)?.takeUnretainedValue() as? [String: Any],
      d[kIOPSTypeKey] as? String == kIOPSInternalBatteryType
    else { continue }
    e.naBateria = d[kIOPSPowerSourceStateKey] as? String == kIOPSBatteryPowerValue
    if let atual = d[kIOPSCurrentCapacityKey] as? Int, let max = d[kIOPSMaxCapacityKey] as? Int, max > 0 {
      e.nivel = atual * 100 / max
    }
  }
  return e
}

/// Movimento reduzido nos ajustes de acessibilidade.
func reduzMovimentoAgora() -> Bool {
  NSWorkspace.shared.accessibilityDisplayShouldReduceMotion
}

/// Acompanha energia e movimento reduzido e avisa quando mudam. As notificações do sistema
/// chegam na hora; a conferência de tempos em tempos cobre a carga da bateria caindo aos poucos.
final class Sistema {
  private let fila: DispatchQueue
  private let aoMudar: (Energia, Bool) -> Void
  private var relogio: DispatchSourceTimer?
  private var observadores: [NSObjectProtocol] = []

  init(fila: DispatchQueue, aoMudar: @escaping (Energia, Bool) -> Void) {
    self.fila = fila
    self.aoMudar = aoMudar
  }

  func comeca(intervalo: TimeInterval = 30) {
    let confere: (Notification) -> Void = { [weak self] _ in self?.confere() }
    observadores.append(
      NotificationCenter.default.addObserver(
        forName: Notification.Name.NSProcessInfoPowerStateDidChange, object: nil, queue: nil, using: confere))
    observadores.append(
      NSWorkspace.shared.notificationCenter.addObserver(
        forName: NSWorkspace.accessibilityDisplayOptionsDidChangeNotification, object: nil, queue: nil,
        using: confere))
    let t = DispatchSource.makeTimerSource(queue: fila)
    t.schedule(deadline: .now(), repeating: intervalo)
    t.setEventHandler { [weak self] in self?.confere() }
    t.resume()
    relogio = t
  }

  private func confere() {
    let e = energiaAgora()
    let r = reduzMovimentoAgora()
    fila.async { self.aoMudar(e, r) }
  }
}

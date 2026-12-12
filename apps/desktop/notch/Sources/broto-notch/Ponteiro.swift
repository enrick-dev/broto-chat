// Lê o ponteiro por Timer, em ritmo que muda com a distância (60, 20 ou 8 vezes por segundo),
// em vez de evento global de mouse. Para por completo com a tela apagada ou bloqueada.

import AppKit
import NotchPonte

final class Ponteiro {
  /// Chamado a cada leitura com a posição do ponteiro na tela.
  var aoLer: (Ponto) -> Void = { _ in }
  /// A área de onde medir a distância (a ilha) e se o painel está aberto.
  var alvo: Retangulo?
  var aberto = false

  private var timer: Timer?
  private var hertzAtual: Double = 0
  private var parado = false
  private var observadores: [(NotificationCenter, NSObjectProtocol)] = []

  func liga() {
    let espaco = NSWorkspace.shared.notificationCenter
    let distribuido = DistributedNotificationCenter.default()
    observa(espaco, NSWorkspace.screensDidSleepNotification) { $0.pausa() }
    observa(espaco, NSWorkspace.screensDidWakeNotification) { $0.retoma() }
    observa(distribuido, Notification.Name("com.apple.screenIsLocked")) { $0.pausa() }
    observa(distribuido, Notification.Name("com.apple.screenIsUnlocked")) { $0.retoma() }
    agenda(hertz: 8)
  }

  func desliga() {
    for (centro, o) in observadores { centro.removeObserver(o) }
    observadores.removeAll()
    timer?.invalidate()
    timer = nil
  }

  private func observa(_ centro: NotificationCenter, _ nome: Notification.Name, _ faz: @escaping (Ponteiro) -> Void) {
    let o = centro.addObserver(forName: nome, object: nil, queue: .main) { [weak self] _ in
      if let self { faz(self) }
    }
    observadores.append((centro, o))
  }

  private func pausa() {
    parado = true
    timer?.invalidate()
    timer = nil
    hertzAtual = 0
  }

  private func retoma() {
    guard parado else { return }
    parado = false
    agenda(hertz: 8)
  }

  private func le() {
    let m = NSEvent.mouseLocation
    let p = Ponto(x: Double(m.x), y: Double(m.y))
    aoLer(p)
    let distancia = alvo?.distancia(ate: p) ?? .infinity
    agenda(hertz: Ritmo.hertz(distancia: distancia, aberto: aberto))
  }

  private func agenda(hertz: Double) {
    guard !parado, hertz != hertzAtual else { return }
    timer?.invalidate()
    hertzAtual = hertz
    let intervalo = 1 / hertz
    let t = Timer(timeInterval: intervalo, repeats: true) { [weak self] _ in self?.le() }
    // folga para o macOS juntar o disparo com outros e poupar energia
    t.tolerance = intervalo * 0.2
    RunLoop.main.add(t, forMode: .common)
    timer = t
  }
}

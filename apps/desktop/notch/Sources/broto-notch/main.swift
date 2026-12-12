// Ajudante do notch do Mac (ADR 0039, passo 2: ponte e painel; o Broto entra no passo 3).
// Lê do stdin um JSON por linha, responde no stdout. Sai quando o app manda encerrar ou fecha o
// stdin. Não abre rede, não lê arquivo, não guarda nada.

import AppKit
import Foundation
import NotchPonte

let ajudante = Ajudante()
let saida = FileHandle.standardOutput

// sem o app do outro lado do pipe, o ajudante não tem para quem falar: encerra em silêncio
signal(SIGPIPE, SIG_IGN)

func manda(_ linha: String) {
  do {
    try saida.write(contentsOf: Data(linha.utf8))
  } catch {
    exit(0)
  }
}

let app = NSApplication.shared
// sem ícone no Dock e sem menu: o ajudante nunca vira o app da frente
app.setActivationPolicy(.accessory)
let painel = Painel()

manda(ajudante.inicio())

// O stdin bloqueia: lê numa thread à parte e aplica no main, onde vive o AppKit.
Thread.detachNewThread {
  while let linha = readLine(strippingNewline: true) {
    var fim = false
    DispatchQueue.main.sync {
      for resposta in ajudante.recebe(linha) { manda(resposta) }
      fim = ajudante.encerrado
    }
    if fim { break }
  }
  DispatchQueue.main.async {
    painel.desliga()
    exit(0)
  }
}

DispatchQueue.main.async { painel.liga() }
app.run()

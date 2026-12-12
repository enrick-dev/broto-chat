// Ajudante do notch do Mac (ADR 0039). Passo 2: o painel no notch, sem o broto ainda (passo 3).
// Lê do stdin um JSON por linha, responde no stdout. Sai quando o app manda encerrar ou fecha o
// stdin. Não abre rede, não lê arquivo, não guarda nada.
//
// A linha principal é do AppKit (painel e avisos de tela); o stdin é lido numa linha à parte e
// cada mensagem volta para a principal, na ordem em que chegou.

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
// sem ícone no Dock e sem menu: o ajudante não é um app que a pessoa abre
app.setActivationPolicy(.accessory)
let notch = Notch()

manda(ajudante.inicio())
Thread.detachNewThread {
  while let linha = readLine(strippingNewline: true) {
    DispatchQueue.main.async {
      for resposta in ajudante.recebe(linha) { manda(resposta) }
      if ajudante.encerrado { exit(0) }
    }
  }
  // o app fechou o stdin: encerra depois do que já chegou
  DispatchQueue.main.async { exit(0) }
}
app.run()

// Ajudante do notch do Mac (ADR 0039). Passo 2: o painel no notch, sem o broto ainda (passo 3).
// Lê do stdin um JSON por linha, responde no stdout. Sai quando o app manda encerrar ou fecha o
// stdin. Não abre rede, não lê arquivo, não guarda nada.
//
// `broto-notch --tem-notch` só responde 1 (alguma tela tem notch) ou 0 e sai: o app usa isso
// para decidir se o ajuste "Broto no notch" vem ligado (passo 5).
//
// A linha principal é do AppKit (painel, avisos de tela, movimento reduzido, economia de
// energia); o stdin é lido numa linha à parte.

import AppKit
import Foundation
import NotchPonte

if CommandLine.arguments.dropFirst().first == "--tem-notch" {
  print(temNotch() ? "1" : "0")
  exit(0)
}

let ajudante = Ajudante()
let saida = FileHandle.standardOutput
// tudo que mexe no ajudante passa por esta fila: as linhas do app e as leituras do sistema
let fila = DispatchQueue(label: "broto-notch")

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

// economia de energia, bateria baixa e movimento reduzido param a animação (passo 5)
let sistema = Sistema(fila: fila) { energia, reduz in
  ajudante.mudaEnergia(energia)
  ajudante.mudaReduzMovimento(reduz)
}
fila.sync {
  ajudante.mudaEnergia(energiaAgora())
  ajudante.mudaReduzMovimento(reduzMovimentoAgora())
  manda(ajudante.inicio())
}
sistema.comeca()

// o stdin é lido numa thread própria: a principal fica com o laço de eventos do AppKit
let leitor = Thread {
  while let linha = readLine(strippingNewline: true) {
    let encerrado: Bool = fila.sync {
      for resposta in ajudante.recebe(linha) { manda(resposta) }
      return ajudante.encerrado
    }
    if encerrado { break }
  }
  exit(0)
}
leitor.start()
app.run()

// Ajudante do notch do Mac (ADR 0039, passo 1: só a ponte, sem tela ainda).
// Lê do stdin um JSON por linha, responde no stdout. Sai quando o app manda encerrar ou fecha o
// stdin. Não abre rede, não lê arquivo, não guarda nada.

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

manda(ajudante.inicio())
while let linha = readLine(strippingNewline: true) {
  for resposta in ajudante.recebe(linha) { manda(resposta) }
  if ajudante.encerrado { break }
}
exit(0)

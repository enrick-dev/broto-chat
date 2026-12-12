import Foundation
import XCTest

@testable import NotchPonte

/// Os mesmos exemplos que o teste em TypeScript lê (protocolo/v1.json).
private struct Exemplos: Decodable {
  struct Invalida: Decodable {
    let linha: String
    let motivo: String
    let recebida: Int?
  }
  struct Lado: Decodable {
    let validas: [String]
    let invalidas: [Invalida]
  }
  let versao: Int
  let entrada: Lado
  let saida: Lado
}

private func carregaExemplos() throws -> Exemplos {
  let aqui = URL(fileURLWithPath: #filePath)
  let arquivo = aqui.deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
    .appendingPathComponent("protocolo/v1.json")
  return try JSONDecoder().decode(Exemplos.self, from: Data(contentsOf: arquivo))
}

private func objeto(_ linha: String) throws -> NSDictionary {
  try XCTUnwrap(JSONSerialization.jsonObject(with: Data(linha.utf8)) as? NSDictionary)
}

final class ProtocoloTests: XCTestCase {
  func testVersaoDosExemplos() throws {
    XCTAssertEqual(try carregaExemplos().versao, versaoNotch)
  }

  func testEntradaValida() throws {
    for linha in try carregaExemplos().entrada.validas {
      guard case .ok = leEntrada(linha) else { return XCTFail("devia aceitar: \(linha)") }
    }
  }

  func testEntradaInvalida() throws {
    for inv in try carregaExemplos().entrada.invalidas {
      XCTAssertEqual(
        leEntrada(inv.linha), .recusada(MotivoErro(rawValue: inv.motivo)!, recebida: inv.recebida), inv.linha)
    }
  }

  func testSaidaValidaEEscritaIgual() throws {
    for linha in try carregaExemplos().saida.validas {
      guard case .ok(let m) = leSaida(linha) else { return XCTFail("devia aceitar: \(linha)") }
      let escrita = escreve(m)
      XCTAssertTrue(escrita.hasPrefix("{\"v\":1,\"tipo\":"), escrita)
      XCTAssertTrue(escrita.hasSuffix("\n"))
      XCTAssertEqual(try objeto(escrita), try objeto(linha), linha)
    }
  }

  func testSaidaInvalida() throws {
    for inv in try carregaExemplos().saida.invalidas {
      XCTAssertEqual(
        leSaida(inv.linha), .recusada(MotivoErro(rawValue: inv.motivo)!, recebida: inv.recebida), inv.linha)
    }
  }

  func testLinhaLonga() {
    let texto = String(repeating: "a", count: linhaMaxNotch)
    let linha = "{\"v\":1,\"tipo\":\"reacao\",\"agente\":\"Lia\",\"reacao\":\"entrega\",\"texto\":\"\(texto)\"}"
    XCTAssertEqual(leEntrada(linha), .recusada(.longa, recebida: nil))
  }

  func testTextoNoLimite() {
    func linha(_ n: Int) -> String {
      "{\"v\":1,\"tipo\":\"reacao\",\"agente\":\"Lia\",\"reacao\":\"entrega\",\"texto\":\"\(String(repeating: "é", count: n))\"}"
    }
    guard case .ok = leEntrada(linha(280)) else { return XCTFail("280 cabe") }
    XCTAssertEqual(leEntrada(linha(281)), .recusada(.invalida, recebida: nil))
  }
}

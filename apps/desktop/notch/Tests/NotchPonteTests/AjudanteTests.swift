import XCTest

@testable import NotchPonte

private let pedidos =
  "{\"v\":1,\"tipo\":\"pedidos\",\"lista\":[{\"id\":\"ok_1\",\"versao\":\"v1a\",\"agente\":\"Lia\",\"texto\":\"Mandar o e-mail?\",\"risco\":\"baixo\"},{\"id\":\"ok_2\",\"versao\":\"v1b\",\"agente\":\"Max\",\"texto\":\"Apagar a pasta\",\"risco\":\"alto\"}]}"

final class AjudanteTests: XCTestCase {
  func testComecaDizendoAVersao() {
    XCTAssertEqual(Ajudante().inicio(), "{\"v\":1,\"tipo\":\"pronto\",\"versoes\":[1]}\n")
  }

  func testGuardaOQueOAppManda() {
    let a = Ajudante()
    XCTAssertEqual(
      a.recebe(
        "{\"v\":1,\"tipo\":\"estado\",\"time\":[{\"id\":\"ag_1\",\"nome\":\"Lia\",\"estado\":\"esperando\"}],\"pedeVoce\":2}"
      ), [])
    XCTAssertEqual(a.recebe(pedidos), [])
    XCTAssertEqual(a.recebe("{\"v\":1,\"tipo\":\"execucoes\",\"lista\":[{\"id\":\"ex_1\",\"agente\":\"Lia\",\"passo\":\"Lendo\"}]}"), [])
    XCTAssertEqual(a.recebe("{\"v\":1,\"tipo\":\"reacao\",\"agente\":\"Lia\",\"reacao\":\"entrega\",\"texto\":\"Pronto\"}"), [])
    XCTAssertEqual(a.time, [Agente(id: "ag_1", nome: "Lia", estado: .esperando)])
    XCTAssertEqual(a.pedeVoce, 2)
    XCTAssertEqual(a.pedidos.map(\.id), ["ok_1", "ok_2"])
    XCTAssertEqual(a.execucoes.map(\.passo), ["Lendo"])
    XCTAssertEqual(a.ultimaReacao?.texto, "Pronto")
    XCTAssertFalse(a.encerrado)
  }

  func testRecusaVersaoDesconhecidaSemMudarOEstado() {
    let a = Ajudante()
    _ = a.recebe(pedidos)
    XCTAssertEqual(
      a.recebe("{\"v\":2,\"tipo\":\"pedidos\",\"lista\":[]}"),
      ["{\"v\":1,\"tipo\":\"erro\",\"motivo\":\"versao_desconhecida\",\"recebida\":2}\n"])
    XCTAssertEqual(a.pedidos.count, 2)
    XCTAssertEqual(a.recebe("lixo"), ["{\"v\":1,\"tipo\":\"erro\",\"motivo\":\"invalida\"}\n"])
  }

  func testPermitirRecusarEAbrirComOIdEAVersao() {
    let a = Ajudante()
    _ = a.recebe(pedidos)
    XCTAssertEqual(
      a.acao(.permitir("ok_1")), "{\"v\":1,\"tipo\":\"permitir\",\"id\":\"ok_1\",\"versao\":\"v1a\"}\n")
    XCTAssertEqual(
      a.acao(.recusar("ok_2")), "{\"v\":1,\"tipo\":\"recusar\",\"id\":\"ok_2\",\"versao\":\"v1b\"}\n")
    XCTAssertEqual(a.acao(.abrir(nil)), "{\"v\":1,\"tipo\":\"abrir\",\"id\":null}\n")
  }

  func testDecideSobreAVersaoQueEstaNaTela() {
    let a = Ajudante()
    _ = a.recebe(pedidos)
    _ = a.recebe(
      "{\"v\":1,\"tipo\":\"pedidos\",\"lista\":[{\"id\":\"ok_1\",\"versao\":\"v2a\",\"agente\":\"Lia\",\"texto\":\"Mandar para todos?\",\"risco\":\"baixo\"}]}"
    )
    XCTAssertEqual(
      a.acao(.permitir("ok_1")), "{\"v\":1,\"tipo\":\"permitir\",\"id\":\"ok_1\",\"versao\":\"v2a\"}\n")
  }

  func testRiscoAltoSoAbreOApp() {
    let a = Ajudante()
    _ = a.recebe(pedidos)
    XCTAssertFalse(a.podePermitirNoNotch("ok_2"))
    XCTAssertTrue(a.podePermitirNoNotch("ok_1"))
    XCTAssertEqual(a.acao(.permitir("ok_2")), "{\"v\":1,\"tipo\":\"abrir\",\"id\":\"ok_2\"}\n")
  }

  func testPedidoQueOAppNaoMandouNaoSai() {
    let a = Ajudante()
    _ = a.recebe(pedidos)
    _ = a.recebe("{\"v\":1,\"tipo\":\"pedidos\",\"lista\":[]}")
    XCTAssertNil(a.acao(.permitir("ok_1")))
    XCTAssertNil(a.acao(.recusar("ok_1")))
    XCTAssertNil(a.acao(.abrir("ok_1")))
  }

  func testEncerrar() {
    let a = Ajudante()
    XCTAssertEqual(a.recebe("{\"v\":1,\"tipo\":\"encerrar\"}"), [])
    XCTAssertTrue(a.encerrado)
  }
}

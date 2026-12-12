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

  func testRiscoAltoNuncaSaiComoPermitirNemPorTecla() {
    let a = Ajudante()
    _ = a.recebe(pedidos)
    XCTAssertEqual(
      a.acao(.permitir("ok_2"), origem: .teclado(painelEmFoco: true)), "{\"v\":1,\"tipo\":\"abrir\",\"id\":\"ok_2\"}\n")
    XCTAssertTrue(a.decidindo.isEmpty)
  }

  func testUmaDecisaoPorVezAteOAppResponder() {
    let a = Ajudante()
    _ = a.recebe(pedidos)
    XCTAssertNotNil(a.acao(.permitir("ok_1")))
    XCTAssertFalse(a.podeDecidir("ok_1"))
    // segundo clique e recusar no mesmo pedido: nada sai
    XCTAssertNil(a.acao(.permitir("ok_1")))
    XCTAssertNil(a.acao(.recusar("ok_1")))
    // outro pedido segue livre
    XCTAssertTrue(a.podeDecidir("ok_2"))
    XCTAssertEqual(a.recebe("{\"v\":1,\"tipo\":\"decisao\",\"id\":\"ok_1\",\"resultado\":\"mudou\"}"), [])
    XCTAssertEqual(a.ultimoResultado?.id, "ok_1")
    XCTAssertEqual(a.ultimoResultado?.resultado, .mudou)
    XCTAssertTrue(a.podeDecidir("ok_1"))
  }

  func testRespostaParaPedidoQueNaoEsperavaNadaNaoMudaNada() {
    let a = Ajudante()
    _ = a.recebe(pedidos)
    _ = a.recebe("{\"v\":1,\"tipo\":\"decisao\",\"id\":\"ok_1\",\"resultado\":\"feita\"}")
    XCTAssertNil(a.ultimoResultado)
  }

  func testPedidoQueSaiuDaListaNaoFicaTravado() {
    let a = Ajudante()
    _ = a.recebe(pedidos)
    _ = a.acao(.permitir("ok_1"))
    _ = a.recebe("{\"v\":1,\"tipo\":\"pedidos\",\"lista\":[]}")
    XCTAssertTrue(a.decidindo.isEmpty)
    XCTAssertFalse(a.seguraAberto)
  }

  func testTeclaForaDoPainelNuncaDecide() {
    let a = Ajudante()
    _ = a.recebe(pedidos)
    XCTAssertNil(a.acao(.permitir("ok_1"), origem: .teclado(painelEmFoco: false)))
    XCTAssertNil(a.acao(.recusar("ok_1"), origem: .teclado(painelEmFoco: false)))
    XCTAssertTrue(a.podeDecidir("ok_1"))
    XCTAssertNotNil(a.acao(.recusar("ok_1"), origem: .teclado(painelEmFoco: true)))
  }

  func testPedidoPendenteSeguraONotchAberto() {
    let a = Ajudante()
    XCTAssertFalse(a.seguraAberto)
    _ = a.recebe(pedidos)
    XCTAssertTrue(a.seguraAberto)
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

final class CenaTests: XCTestCase {
  private func objeto(_ a: Ajudante) -> [String: Any] {
    (try? JSONSerialization.jsonObject(with: Data(cenaJSON(a).utf8))) as? [String: Any] ?? [:]
  }

  func testComecaRecolhidoEQuieto() {
    let c = objeto(Ajudante())
    XCTAssertEqual(c["vista"] as? String, "recolhido")
    XCTAssertEqual((c["movimento"] as? [String: Any])?["fps"] as? Int, quadrosRecolhido)
    XCTAssertNil(c["aviso"])
  }

  func testReacaoAbreOAvisoEDepoisVoltaARecolher() {
    let a = Ajudante()
    var mudancas = 0
    a.aoMudar = { mudancas += 1 }
    _ = a.recebe("{\"v\":1,\"tipo\":\"reacao\",\"agente\":\"Lia\",\"reacao\":\"entrega\",\"texto\":\"Pronto\"}")
    XCTAssertEqual(a.vistaAtual, .aviso)
    XCTAssertEqual(a.movimentoAtual, .cheio)
    let c = objeto(a)
    XCTAssertEqual(c["vista"] as? String, "aviso")
    XCTAssertEqual((c["aviso"] as? [String: Any])?["texto"] as? String, "Pronto")
    XCTAssertGreaterThan(mudancas, 0)
    a.fimDoAviso(seq: a.avisoSeq)
    XCTAssertEqual(a.vistaAtual, .recolhido)
    XCTAssertNil(objeto(a)["aviso"])
  }

  func testReacaoMaisNovaSegueOAvisoQueOTempoAntigoNaoTira() {
    let a = Ajudante()
    _ = a.recebe("{\"v\":1,\"tipo\":\"reacao\",\"agente\":\"Lia\",\"reacao\":\"entrega\",\"texto\":\"Um\"}")
    let velho = a.avisoSeq
    _ = a.recebe("{\"v\":1,\"tipo\":\"reacao\",\"agente\":\"Max\",\"reacao\":\"falha\",\"texto\":\"Dois\"}")
    a.fimDoAviso(seq: velho)
    XCTAssertEqual(a.vistaAtual, .aviso)
    a.fimDoAviso(seq: a.avisoSeq)
    XCTAssertEqual(a.vistaAtual, .recolhido)
  }

  func testMouseAbreEVenceOAviso() {
    let a = Ajudante()
    _ = a.recebe("{\"v\":1,\"tipo\":\"reacao\",\"agente\":\"Lia\",\"reacao\":\"pedido\",\"texto\":\"Pede ok\"}")
    a.mudaAberto(true)
    XCTAssertEqual(a.vistaAtual, .aberto)
    a.mudaAberto(false)
    XCTAssertEqual(a.vistaAtual, .aviso)
  }

  func testPedidoDeRiscoAltoVaiSemPermitir() {
    let a = Ajudante()
    _ = a.recebe(pedidos)
    let l = objeto(a)["pedidos"] as? [[String: Any]] ?? []
    XCTAssertEqual(l.map { $0["podePermitir"] as? Bool }, [true, false])
  }

  func testMovimentoParadoComEconomiaDeEnergia() {
    let a = Ajudante()
    a.mudaEnergia(Energia(naBateria: true, nivel: 50, economia: true))
    XCTAssertEqual((objeto(a)["movimento"] as? [String: Any])?["tipo"] as? String, "parado")
  }
}

import XCTest

@testable import NotchPonte

// Medidas de um MacBook Pro 14" com notch (pontos): 1512 x 982, notch de 185 x 32.
private let comNotch = Tela(
  id: "mac", quadro: Retangulo(x: 0, y: 0, largura: 1512, altura: 982), visivelTopo: 950,
  topoSeguro: 32,
  auxEsquerda: Retangulo(x: 0, y: 950, largura: 663.5, altura: 32),
  auxDireita: Retangulo(x: 848.5, y: 950, largura: 663.5, altura: 32))

// Mac sem notch, barra de menu de 24
private let semNotch = Tela(
  id: "air", quadro: Retangulo(x: 0, y: 0, largura: 1440, altura: 900), visivelTopo: 876)

// monitor externo à direita do Mac, barra de menu de 25
private let externo = Tela(
  id: "externo", quadro: Retangulo(x: 1512, y: 0, largura: 2560, altura: 1440),
  visivelTopo: 1415)

final class GeometriaTests: XCTestCase {
  func testMedeONotchReal() {
    XCTAssertEqual(comNotch.notch, Retangulo(x: 663.5, y: 950, largura: 185, altura: 32))
    XCTAssertNil(semNotch.notch)
  }

  func testNotchSemFaixasUsaLarguraReserva() {
    let t = Tela(id: "mac", quadro: comNotch.quadro, topoSeguro: 32)
    XCTAssertEqual(
      t.notch,
      Retangulo(x: 756 - Medidas.notchReserva / 2, y: 950, largura: Medidas.notchReserva, altura: 32))
    XCTAssertEqual(posicao(telas: [t])?.forma, .notch)
  }

  func testEncaixaNoNotchComAsas() {
    let p = posicao(telas: [comNotch])
    XCTAssertEqual(p?.forma, .notch)
    XCTAssertEqual(p?.tela, "mac")
    XCTAssertEqual(
      p?.ilha,
      Retangulo(x: 663.5 - Medidas.asa, y: 950, largura: 185 + 2 * Medidas.asa, altura: 32))
    // colado na borda de cima e centrado no notch
    XCTAssertEqual(p?.ilha.maxY, 982)
    XCTAssertEqual(p?.ilha.meioX, 756)
  }

  func testPainelFixoCentradoNaIlhaEColadoNoTopo() {
    for t in [comNotch, semNotch, externo] {
      let p = posicao(telas: [t])!
      XCTAssertEqual(p.painel.largura, Medidas.painelLargura)
      XCTAssertEqual(p.painel.altura, Medidas.painelAltura)
      XCTAssertEqual(p.painel.maxY, t.quadro.maxY)
      XCTAssertEqual(p.painel.meioX, p.ilha.meioX)
    }
    let p = posicao(telas: [comNotch])!
    XCTAssertEqual(p.ilhaNoPainel.maxY, Medidas.painelAltura)
    XCTAssertEqual(p.ilhaNoPainel.meioX, Medidas.painelLargura / 2)
  }

  func testSemNotchViraPilulaNaBarra() {
    let p = posicao(telas: [semNotch])
    XCTAssertEqual(p?.forma, .pilula)
    XCTAssertEqual(p?.ilha.meioX, 720)
    // barra de 24: pílula de 24, ocupando a barra
    XCTAssertEqual(p?.ilha.altura, 24)
    XCTAssertEqual(p?.ilha.maxY, 900)
  }

  func testPilulaNaoPassaDaBarra() {
    let fina = Tela(id: "x", quadro: semNotch.quadro, visivelTopo: 880)
    let p = posicao(telas: [fina])!
    XCTAssertEqual(p.ilha.altura, 20)
    XCTAssertEqual(p.ilha.maxY, 900)
    // barra alta: pílula no máximo, centrada na faixa
    let p2 = posicao(telas: [externo])!
    XCTAssertEqual(p2.ilha.altura, Medidas.pilulaAlturaMax)
    XCTAssertEqual(p2.ilha.maxY, 1440 - 0.5)
  }

  func testBarraOcultaUsaEspessuraDoSistema() {
    let oculta = Tela(id: "x", quadro: semNotch.quadro)
    XCTAssertEqual(oculta.alturaBarra(espessuraSistema: 22), 22)
    let p = posicao(telas: [oculta], espessuraBarra: 22)!
    XCTAssertEqual(p.ilha.altura, 22)
    XCTAssertEqual(p.ilha.maxY, 900)
  }

  func testMonitorExternoPrincipalAindaUsaONotch() {
    // externo como tela principal (primeiro da lista): o notch do Mac vence
    let p = posicao(telas: [externo, comNotch])
    XCTAssertEqual(p?.forma, .notch)
    XCTAssertEqual(p?.tela, "mac")
  }

  func testSoMonitorExternoViraPilulaNele() {
    // Mac fechado, só o externo
    let p = posicao(telas: [externo])
    XCTAssertEqual(p?.forma, .pilula)
    XCTAssertEqual(p?.tela, "externo")
    XCTAssertEqual(p?.ilha.meioX, 1512 + 1280)
  }

  func testTelaPreferidaPeloUUID() {
    XCTAssertEqual(posicao(telas: [comNotch, externo], preferida: "externo")?.tela, "externo")
    // a preferida foi desligada: volta ao padrão
    XCTAssertEqual(posicao(telas: [externo, comNotch], preferida: "sumiu")?.tela, "mac")
    XCTAssertEqual(escolheTela([semNotch, externo])?.id, "air")
  }

  func testSemTelaNaoMostra() {
    XCTAssertNil(posicao(telas: []))
  }

  func testAreaDoPonteiro() {
    let n = posicao(telas: [comNotch])!
    // com notch: 6 de folga dos lados e embaixo, sem passar do topo da tela
    XCTAssertEqual(n.areaPonteiro.x, n.ilha.x - Medidas.folgaPonteiroNotch)
    XCTAssertEqual(n.areaPonteiro.y, n.ilha.y - Medidas.folgaPonteiroNotch)
    XCTAssertEqual(n.areaPonteiro.maxY, 982)
    // sem notch: exatamente a pílula
    let s = posicao(telas: [semNotch])!
    XCTAssertEqual(s.areaPonteiro, s.ilha)
    XCTAssertTrue(s.areaPonteiro.contem(Ponto(x: 720, y: 890)))
    XCTAssertFalse(s.areaPonteiro.contem(Ponto(x: 720, y: 875)))
  }

  func testRitmoDoPonteiro() {
    let ilha = posicao(telas: [comNotch])!.ilha
    XCTAssertEqual(ilha.distancia(ate: Ponto(x: 756, y: 970)), 0)
    XCTAssertEqual(ilha.distancia(ate: Ponto(x: 756, y: 900)), 50)
    XCTAssertEqual(Ritmo.hertz(distancia: 0, aberto: false), 60)
    XCTAssertEqual(Ritmo.hertz(distancia: 500, aberto: true), 60)
    XCTAssertEqual(Ritmo.hertz(distancia: 50, aberto: false), 20)
    XCTAssertEqual(Ritmo.hertz(distancia: 500, aberto: false), 8)
  }

  func testConverteParaQuartz() {
    // externo de 1440 de altura ao lado de uma principal de 982: no Quartz, y = 982 - 1440
    let q = paraQuartz(externo.quadro, alturaPrincipal: 982)
    XCTAssertEqual(q, Retangulo(x: 1512, y: -458, largura: 2560, altura: 1440))
  }

  func testTelaCheia() {
    let tela = Retangulo(x: 0, y: 0, largura: 1512, altura: 982)
    let cheia = JanelaDeFora(camada: 0, limites: tela)
    // maximizada: deixa a barra de menu (e o notch) de fora
    let maximizada = JanelaDeFora(
      camada: 0, limites: Retangulo(x: 0, y: 32, largura: 1512, altura: 950))
    // a própria barra de menu e o painel cobrem o topo, mas não são app em tela cheia
    let barra = JanelaDeFora(camada: 24, limites: tela)
    let propria = JanelaDeFora(camada: 0, limites: tela, doProprioAjudante: true)

    XCTAssertTrue(emTelaCheia(janelas: [maximizada, cheia], telaQuartz: tela))
    XCTAssertFalse(emTelaCheia(janelas: [maximizada, barra, propria], telaQuartz: tela))
    XCTAssertFalse(emTelaCheia(janelas: [], telaQuartz: tela))
  }

  func testTelaCheiaSoContaNaPropriaTela() {
    let principal = Retangulo(x: 0, y: 0, largura: 1512, altura: 982)
    let outra = paraQuartz(externo.quadro, alturaPrincipal: 982)
    let cheiaNoExterno = JanelaDeFora(camada: 0, limites: outra)
    XCTAssertFalse(emTelaCheia(janelas: [cheiaNoExterno], telaQuartz: principal))
    XCTAssertTrue(emTelaCheia(janelas: [cheiaNoExterno], telaQuartz: outra))
  }
}

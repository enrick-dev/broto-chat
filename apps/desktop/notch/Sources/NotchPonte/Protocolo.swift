// Protocolo da ponte com o app (ADR 0039): um JSON por linha, com a versão primeiro,
// `{"v":1,"tipo":...}`. O mesmo protocolo está em TypeScript (packages/tipos/src/notch.ts); os
// dois lados leem os exemplos de protocolo/v1.json nos testes.

import Foundation

public let versaoNotch = 1

/// Linha maior que isso é recusada sem ler (em unidades UTF-16, como no app).
public let linhaMaxNotch = 64 * 1024

public enum LimitesNotch {
  public static let versao = 64
  public static let nome = 80
  public static let texto = 280
  public static let passo = 140
  public static let time = 32
  public static let pedidos = 50
  public static let execucoes = 20
}

public enum EstadoBroto: String, Equatable { case trabalhando, esperando, dormindo }
public enum Risco: String, Equatable { case baixo, medio, alto }
public enum TipoReacao: String, Equatable { case pedido, entrega, falha }
public enum MotivoErro: String, Equatable { case versaoDesconhecida = "versao_desconhecida", invalida, longa }

public struct Agente: Equatable {
  public let id: String
  public let nome: String
  public let estado: EstadoBroto
}

public struct Pedido: Equatable {
  public let id: String
  /// a versão do pedido que o notch mostra: volta no permitir e no recusar (#557)
  public let versao: String
  public let agente: String
  /// o mesmo texto do cartão no app
  public let texto: String
  /// risco alto não se aprova no notch: só abre o app
  public let risco: Risco
}

/// O que o servidor fez com a decisão que saiu do notch (#504).
public enum ResultadoDecisao: String, Equatable {
  /// decidido: o pedido sai da lista na próxima `pedidos`
  case feita
  /// 409: o pedido mudou ou já foi decidido em outro lugar; a lista nova vem em seguida
  case mudou
  /// o servidor recusou (sessão, permissão) ou não respondeu; o app abre no pedido
  case erro
}

public struct Execucao: Equatable {
  public let id: String
  public let agente: String
  public let passo: String
}

/// App → ajudante.
public enum Entrada: Equatable {
  case estado(time: [Agente], pedeVoce: Int)
  case pedidos([Pedido])
  case execucoes([Execucao])
  case reacao(agente: String, reacao: TipoReacao, texto: String)
  /// a resposta do servidor a um permitir ou recusar: libera o botão do pedido
  case decisao(id: String, resultado: ResultadoDecisao)
  case encerrar
}

/// Ajudante → app.
public enum Saida: Equatable {
  case pronto(versoes: [Int])
  case permitir(id: String, versao: String)
  case recusar(id: String, versao: String)
  case abrir(id: String?)
  case erro(motivo: MotivoErro, recebida: Int?)
}

public enum Leitura<T: Equatable>: Equatable {
  case ok(T)
  case recusada(MotivoErro, recebida: Int?)
}

// MARK: - leitura

private typealias Obj = [String: Any]

private func ehBooleano(_ n: NSNumber) -> Bool { CFGetTypeID(n) == CFBooleanGetTypeID() }

/// Inteiro de verdade (não booleano, sem parte fracionária).
private func inteiro(_ x: Any?) -> Int? {
  guard let n = x as? NSNumber, !ehBooleano(n) else { return nil }
  let d = n.doubleValue
  guard d.isFinite, d == d.rounded(), abs(d) < 1e15 else { return nil }
  return Int(d)
}

private func inteiro(_ x: Any?, max: Int) -> Int? {
  guard let i = inteiro(x), i >= 0, i <= max else { return nil }
  return i
}

private func ehId(_ x: Any?) -> String? {
  guard let s = x as? String else { return nil }
  let u = Array(s.utf8)
  guard !u.isEmpty, u.count <= 128 else { return nil }
  let ok = u.allSatisfy { c in
    (c >= 0x30 && c <= 0x39) || (c >= 0x41 && c <= 0x5A) || (c >= 0x61 && c <= 0x7A) || c == 0x5F || c == 0x2E
      || c == 0x3A || c == 0x2D
  }
  return ok ? s : nil
}

/// A versão do pedido: letras, números, _ e -, até 64.
private func ehVersao(_ x: Any?) -> String? {
  guard let s = x as? String else { return nil }
  let u = Array(s.utf8)
  guard !u.isEmpty, u.count <= LimitesNotch.versao else { return nil }
  let ok = u.allSatisfy { c in
    (c >= 0x30 && c <= 0x39) || (c >= 0x41 && c <= 0x5A) || (c >= 0x61 && c <= 0x7A) || c == 0x5F || c == 0x2D
  }
  return ok ? s : nil
}

/// Texto curto de uma linha, sem caractere de controle.
private func texto(_ x: Any?, max: Int) -> String? {
  guard let s = x as? String else { return nil }
  let n = s.utf16.count
  guard n > 0, n <= max else { return nil }
  guard s.utf16.allSatisfy({ $0 >= 0x20 && $0 != 0x7F }) else { return nil }
  return s
}

/// Só os campos esperados: campo a mais derruba a mensagem.
private func soCampos(_ o: Obj, _ campos: Set<String>) -> Bool { Set(o.keys).isSubset(of: campos) }

private func lista<T>(_ x: Any?, max: Int, _ item: (Any) -> T?) -> [T]? {
  guard let a = x as? [Any], a.count <= max else { return nil }
  var saida: [T] = []
  for y in a {
    guard let v = item(y) else { return nil }
    saida.append(v)
  }
  return saida
}

private func agente(_ x: Any) -> Agente? {
  guard let o = x as? Obj, soCampos(o, ["id", "nome", "estado"]),
    let id = ehId(o["id"]), let nome = texto(o["nome"], max: LimitesNotch.nome),
    let e = o["estado"] as? String, let estado = EstadoBroto(rawValue: e)
  else { return nil }
  return Agente(id: id, nome: nome, estado: estado)
}

private func pedido(_ x: Any) -> Pedido? {
  guard let o = x as? Obj, soCampos(o, ["id", "versao", "agente", "texto", "risco"]),
    let id = ehId(o["id"]), let versao = ehVersao(o["versao"]), let ag = texto(o["agente"], max: LimitesNotch.nome),
    let t = texto(o["texto"], max: LimitesNotch.texto),
    let r = o["risco"] as? String, let risco = Risco(rawValue: r)
  else { return nil }
  return Pedido(id: id, versao: versao, agente: ag, texto: t, risco: risco)
}

private func execucao(_ x: Any) -> Execucao? {
  guard let o = x as? Obj, soCampos(o, ["id", "agente", "passo"]),
    let id = ehId(o["id"]), let ag = texto(o["agente"], max: LimitesNotch.nome),
    let passo = texto(o["passo"], max: LimitesNotch.passo)
  else { return nil }
  return Execucao(id: id, agente: ag, passo: passo)
}

/// Lê o envelope: tamanho, JSON, objeto e versão. A versão é conferida antes de qualquer campo.
private func envelope(_ linha: String) -> Result<(Obj, String), Recusa> {
  if linha.utf16.count > linhaMaxNotch { return .failure(Recusa(.longa, nil)) }
  guard let dados = linha.data(using: .utf8),
    let o = (try? JSONSerialization.jsonObject(with: dados)) as? Obj
  else { return .failure(Recusa(.invalida, nil)) }
  guard let v = inteiro(o["v"]) else { return .failure(Recusa(.invalida, nil)) }
  if v != versaoNotch { return .failure(Recusa(.versaoDesconhecida, v)) }
  guard let tipo = o["tipo"] as? String else { return .failure(Recusa(.invalida, nil)) }
  return .success((o, tipo))
}

private struct Recusa: Error {
  let motivo: MotivoErro
  let recebida: Int?
  init(_ motivo: MotivoErro, _ recebida: Int?) {
    self.motivo = motivo
    self.recebida = recebida
  }
}

/// Lê uma linha que o app manda ao ajudante.
public func leEntrada(_ linha: String) -> Leitura<Entrada> {
  let o: Obj
  let tipo: String
  switch envelope(linha) {
  case .failure(let r): return .recusada(r.motivo, recebida: r.recebida)
  case .success(let e): (o, tipo) = e
  }
  let m: Entrada?
  switch tipo {
  case "estado":
    if soCampos(o, ["v", "tipo", "time", "pedeVoce"]), let time = lista(o["time"], max: LimitesNotch.time, agente),
      let n = inteiro(o["pedeVoce"], max: 9999)
    {
      m = .estado(time: time, pedeVoce: n)
    } else { m = nil }
  case "pedidos":
    if soCampos(o, ["v", "tipo", "lista"]), let l = lista(o["lista"], max: LimitesNotch.pedidos, pedido) {
      m = .pedidos(l)
    } else { m = nil }
  case "execucoes":
    if soCampos(o, ["v", "tipo", "lista"]), let l = lista(o["lista"], max: LimitesNotch.execucoes, execucao) {
      m = .execucoes(l)
    } else { m = nil }
  case "reacao":
    if soCampos(o, ["v", "tipo", "agente", "reacao", "texto"]), let ag = texto(o["agente"], max: LimitesNotch.nome),
      let r = o["reacao"] as? String, let reacao = TipoReacao(rawValue: r),
      let t = texto(o["texto"], max: LimitesNotch.texto)
    {
      m = .reacao(agente: ag, reacao: reacao, texto: t)
    } else { m = nil }
  case "decisao":
    if soCampos(o, ["v", "tipo", "id", "resultado"]), let id = ehId(o["id"]), let r = o["resultado"] as? String,
      let resultado = ResultadoDecisao(rawValue: r)
    {
      m = .decisao(id: id, resultado: resultado)
    } else { m = nil }
  case "encerrar":
    m = soCampos(o, ["v", "tipo"]) ? .encerrar : nil
  default:
    m = nil
  }
  guard let m else { return .recusada(.invalida, recebida: nil) }
  return .ok(m)
}

/// Lê uma linha que o ajudante manda ao app (usada nos testes, para os dois lados concordarem).
public func leSaida(_ linha: String) -> Leitura<Saida> {
  let o: Obj
  let tipo: String
  switch envelope(linha) {
  case .failure(let r): return .recusada(r.motivo, recebida: r.recebida)
  case .success(let e): (o, tipo) = e
  }
  let m: Saida?
  switch tipo {
  case "pronto":
    if soCampos(o, ["v", "tipo", "versoes"]), let a = o["versoes"] as? [Any], !a.isEmpty, a.count <= 8 {
      let vs = a.compactMap { inteiro($0, max: 1000) }
      m = vs.count == a.count ? .pronto(versoes: vs) : nil
    } else { m = nil }
  case "permitir", "recusar":
    if soCampos(o, ["v", "tipo", "id", "versao"]), let id = ehId(o["id"]), let versao = ehVersao(o["versao"]) {
      m = tipo == "permitir" ? .permitir(id: id, versao: versao) : .recusar(id: id, versao: versao)
    } else { m = nil }
  case "abrir":
    if soCampos(o, ["v", "tipo", "id"]), o.keys.contains("id") {
      if o["id"] is NSNull {
        m = .abrir(id: nil)
      } else if let id = ehId(o["id"]) {
        m = .abrir(id: id)
      } else { m = nil }
    } else { m = nil }
  case "erro":
    let recebida = o["recebida"]
    if soCampos(o, ["v", "tipo", "motivo", "recebida"]), let s = o["motivo"] as? String,
      let motivo = MotivoErro(rawValue: s), recebida == nil || inteiro(recebida) != nil
    {
      m = .erro(motivo: motivo, recebida: inteiro(recebida))
    } else { m = nil }
  default:
    m = nil
  }
  guard let m else { return .recusada(.invalida, recebida: nil) }
  return .ok(m)
}

// MARK: - escrita

private func json(_ s: String) -> String {
  let e = JSONEncoder()
  e.outputFormatting = [.withoutEscapingSlashes]
  guard let d = try? e.encode(s), let t = String(data: d, encoding: .utf8) else { return "\"\"" }
  return t
}

/// Escreve uma mensagem do ajudante como linha, com `v` sempre primeiro.
public func escreve(_ s: Saida) -> String {
  let corpo: String
  switch s {
  case .pronto(let versoes):
    corpo = "\"tipo\":\"pronto\",\"versoes\":[\(versoes.map(String.init).joined(separator: ","))]"
  case .permitir(let id, let versao):
    corpo = "\"tipo\":\"permitir\",\"id\":\(json(id)),\"versao\":\(json(versao))"
  case .recusar(let id, let versao):
    corpo = "\"tipo\":\"recusar\",\"id\":\(json(id)),\"versao\":\(json(versao))"
  case .abrir(let id):
    corpo = "\"tipo\":\"abrir\",\"id\":\(id.map(json) ?? "null")"
  case .erro(let motivo, let recebida):
    corpo = "\"tipo\":\"erro\",\"motivo\":\"\(motivo.rawValue)\"" + (recebida.map { ",\"recebida\":\($0)" } ?? "")
  }
  return "{\"v\":\(versaoNotch),\(corpo)}\n"
}

// A cena que o painel desenha (ADR 0039, passo 3): tudo que a página do notch precisa para
// mostrar a vista de agora, em JSON. Regra pura, sem AppKit: o WKWebView só recebe esta linha e
// desenha. O texto vem do app; o ajudante não inventa nada.

import Foundation

extension Movimento {
  /// Como a página recebe o movimento: `parado`, `quadros` (com `fps`) ou `cheio`.
  var comoCena: [String: Any] {
    switch self {
    case .parado: return ["tipo": "parado"]
    case .poucosQuadros(let n): return ["tipo": "quadros", "fps": n]
    case .cheio: return ["tipo": "cheio"]
    }
  }
}

/// O JSON da cena. Chaves em ordem fixa para o teste comparar.
public func cenaJSON(_ a: Ajudante) -> String {
  var o: [String: Any] = [
    "vista": a.vistaAtual.rawValue,
    "movimento": a.movimentoAtual.comoCena,
    "pedeVoce": a.pedeVoce,
    "time": a.time.map { ["id": $0.id, "nome": $0.nome, "estado": $0.estado.rawValue] },
    "pedidos": a.pedidos.map { p -> [String: Any] in
      [
        "id": p.id, "agente": p.agente, "texto": p.texto, "risco": p.risco.rawValue,
        // risco alto: sem Permitir, só "abrir no app" (ADR 0039)
        "podePermitir": a.podePermitirNoNotch(p.id), "podeDecidir": a.podeDecidir(p.id),
      ]
    },
    "execucoes": a.execucoes.map { ["id": $0.id, "agente": $0.agente, "passo": $0.passo] },
  ]
  if a.avisoAtivo, let r = a.ultimaReacao {
    o["aviso"] = ["agente": r.agente, "reacao": r.reacao.rawValue, "texto": r.texto]
  }
  if let u = a.ultimoResultado { o["resultado"] = ["id": u.id, "resultado": u.resultado.rawValue] }
  let d = (try? JSONSerialization.data(withJSONObject: o, options: [.sortedKeys])) ?? Data("{}".utf8)
  return String(decoding: d, as: UTF8.self)
}

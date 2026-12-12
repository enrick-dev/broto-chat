// swift-tools-version:5.9
// Ajudante do notch do Mac (ADR 0039). Só desenha o notch; fala com o app por stdin/stdout.
import PackageDescription

let package = Package(
  name: "broto-notch",
  platforms: [.macOS(.v12)],
  products: [
    .executable(name: "broto-notch", targets: ["broto-notch"])
  ],
  targets: [
    // O protocolo da ponte e o estado do ajudante, sem AppKit: testável sem tela.
    .target(name: "NotchPonte"),
    // Onde o notch fica em cada tela, só contas, sem AppKit: testável sem tela.
    .target(name: "NotchTela"),
    .executableTarget(name: "broto-notch", dependencies: ["NotchPonte", "NotchTela"]),
    .testTarget(name: "NotchPonteTests", dependencies: ["NotchPonte"]),
    .testTarget(name: "NotchTelaTests", dependencies: ["NotchTela"]),
  ]
)

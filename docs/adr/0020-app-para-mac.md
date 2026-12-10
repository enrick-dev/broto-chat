# 0020. App para Mac: Electron em volta do servidor compilado

- Status: aceito
- Data: 2026-12-10

## Contexto

O broto.chat é local primeiro (ADR 0004), mas até aqui pedia terminal: `bun` instalado e
`broto iniciar`. Quem usa Mac quer um app: ícone no Dock, abrir ao ligar, agentes trabalhando
com a janela fechada.

## Decisão

**O servidor vai compilado.** `bun build --compile --target=bun-darwin-arm64` gera um
executável único (Bun, servidor, motor e SQLite). O Mac não precisa de Bun, e o empacotamento
funciona de qualquer sistema, inclusive Linux na CI.

**Electron em volta, sem mudar a interface.** O processo principal:
- liga o servidor numa porta fixa (47821, ou outra livre) e espera o `/api/health`;
- reinicia o servidor se ele cair, até 5 vezes seguidas;
- abre a mesma interface web numa janela com a barra de título integrada;
- fecha a janela sem parar nada: o broto fica na barra de menu, com abrir, abrir no navegador,
  abrir ao ligar o Mac, pasta dos dados, registro e sair;
- usa o PATH do terminal da pessoa (apps abertos pelo Finder recebem um PATH mínimo), para o
  Claude Code, o git e o Ollama funcionarem;
- guarda o segredo-mestre no Keychain (`safeStorage`), não num arquivo solto;
- abre links de fora no navegador, libera microfone e notificações só para a página do broto e
  mostra no Dock o mesmo número de "pede você" da tela.

A página só ganha uma ponte mínima (`brotoApp`: plataforma e número do Dock), sem Node,
com isolamento de contexto e sandbox.

**Tauri ficou de fora** porque compila só no próprio Mac e usaria o WebKit do sistema, com
diferenças de comportamento em relação ao Chromium em que a interface já é testada. O Electron
pesa mais (cerca de 160 MB zipado), mas empacota de qualquer lugar e roda igual.

**Assinatura.** Por enquanto, ad-hoc no próprio Mac (`codesign --sign -`). A assinatura com
Developer ID e a notarização entram quando houver conta de desenvolvedor da Apple; com elas,
vêm a atualização automática e o fim do aviso do Gatekeeper.

## Consequências

- Um zip, arrastar para Aplicativos, abrir. Os dados ficam em
  `~/Library/Application Support/broto.chat`.
- O mesmo processo serve para Windows e Linux depois: muda o alvo do `--compile` e do
  empacotador.
- A máquina dos agentes no Mac continua sendo a pasta de trabalho; controlar a tela do Mac é
  outro passo.

Atualização: os modos (neste computador, num servidor, nuvem), o Windows e o Linux, e o
computador da pessoa como máquina dos agentes estão no [ADR 0024](0024-app-de-computador-modos-e-este-computador.md).

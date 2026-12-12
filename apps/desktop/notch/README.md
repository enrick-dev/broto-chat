# Ajudante do notch (Mac)

O broto no notch do Mac (ADR 0039). Um programa pequeno em Swift que o app liga e desliga; ele
só desenha o notch. Não fala com o servidor, não guarda sessão nem segredo, não abre rede.

Passo 2 de 6: a ponte e o painel, ainda sem o Broto (passo 3). O notch fica desligado no app até
o passo 5.

## Painel

- `NSPanel` sem borda e sem roubar o foco, no nível da barra de menu + 3, em todas as mesas e
  sem `.fullScreenAuxiliary`: some quando um app está em tela cheia e volta ao sair.
- Tamanho fixo (o estado aberto mais folga), transparente; a forma preta cresce dentro dele.
- O clique atravessa o painel. Só a forma pega o clique, com o ponteiro em cima (6 pt de folga
  no notch; nenhuma na pílula, para não roubar o clique da barra do app logo abaixo).
- O ponteiro é lido por Timer: 60 vezes por segundo perto da forma, 20 na faixa em volta, 8
  longe. Para com a tela apagada ou bloqueada.
- Posição refeita, sem animação, sempre que as telas mudam. Com notch: encaixa no notch real
  (`safeAreaInsets` e faixas auxiliares). Sem notch ou em monitor externo: pílula na barra de
  menu, até 24 pt de altura.
- Tela: a preferida pelo UUID do monitor, se ligada; senão a com notch; senão a da barra de menu.

A conta da posição fica em `Sources/NotchPonte/Geometria.swift`, sem AppKit, com testes.

## Ponte

Processo filho com stdin/stdout, um JSON por linha, com a versão primeiro: `{"v":1,"tipo":...}`.

- App → ajudante: `estado` (o time e o número de "pede você"), `pedidos` (texto e risco do
  cartão), `execucoes` (passo atual), `reacao` (pedido, entrega ou falha) e `encerrar`.
- Ajudante → app: `pronto` (as versões que fala, logo ao abrir), `permitir`, `recusar` e `abrir`
  com o id do pedido, e `erro` quando recusa uma linha.
- Cada pedido traz a sua `versao` (#533). Permitir e recusar devolvem a versão que está na tela; se
  ela não é mais a atual, o app não decide e manda a lista de novo. Se o servidor responde 409, o
  app recarrega os pedidos (#557).
- Versão desconhecida: o ajudante responde `erro` com `versao_desconhecida` e a versão recebida;
  o app registra e segue.
- Risco alto não se aprova no notch: permitir vira abrir o app (nos dois lados).
- Se o ajudante cair, o app religa até 3 vezes seguidas (1 s, 2 s, 4 s) e desiste em silêncio.

O protocolo está em `packages/tipos/src/notch.ts` e em `Sources/NotchPonte/Protocolo.swift`. Os
exemplos em `protocolo/v1.json` valem para os dois: mudou o protocolo, mude os exemplos e a
versão.

## Comandos (no Mac)

```sh
swift build          # .build/debug/broto-notch
swift test           # protocolo, estado do ajudante e geometria do painel
bun test apps/desktop/src/notch.test.ts   # da raiz: a ponte, e com o binário se ele existir
```

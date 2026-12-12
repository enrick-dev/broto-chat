# Ajudante do notch (Mac)

O broto no notch do Mac (ADR 0039). Um programa pequeno em Swift que o app liga e desliga; ele
só desenha o notch. Não fala com o servidor, não guarda sessão nem segredo, não abre rede.

O ajuste "Broto no notch" (Ajustes › Este computador) liga e desliga o ajudante: vem ligado só
em Mac com notch (`broto-notch --tem-notch` responde 1 ou 0), e desligar encerra o processo.

## Movimento

`Sources/NotchPonte/Movimento.swift` decide quanto o Broto se mexe; o painel e o WKWebView só
aplicam `Ajudante.movimentoAtual` e ouvem `aoMudarMovimento`:

- economia de energia, ou na bateria com 20% ou menos: parado;
- movimento reduzido (acessibilidade do Mac): parado;
- recolhido: 4 quadros por segundo; aviso e aberto: animação cheia.

O painel informa a vista com `mudaVista`. Energia e movimento reduzido vêm de `Sistema.swift`
(notificações do sistema e uma conferência a cada 30 s).

## Ponte

Processo filho com stdin/stdout, um JSON por linha, com a versão primeiro: `{"v":1,"tipo":...}`.

- App → ajudante: `estado` (o time e o número de "pede você"), `pedidos` (texto e risco do
  cartão), `execucoes` (passo atual), `reacao` (pedido, entrega ou falha), `decisao` (o que o
  servidor fez com um permitir ou recusar: `feita`, `mudou` ou `erro`) e `encerrar`.
- Ajudante → app: `pronto` (as versões que fala, logo ao abrir), `permitir`, `recusar` e `abrir`
  com o id do pedido, e `erro` quando recusa uma linha.
- Cada pedido traz a sua `versao` (#533). Permitir e recusar devolvem a versão que está na tela; se
  ela não é mais a atual, o app não decide e manda a lista de novo. Se o servidor responde 409, o
  app recarrega os pedidos (#557).
- Versão desconhecida: o ajudante responde `erro` com `versao_desconhecida` e a versão recebida;
  o app registra e segue.
- Risco alto não se aprova no notch: permitir vira abrir o app (nos dois lados). Para o notch,
  é alto o que o servidor marcou como alto, ação que não volta, tudo do cofre, comando no
  terminal e pedido sem versão (`apps/desktop/src/notchServidor.ts`). O cartão leva só o título,
  nunca os argumentos.

## Aprovar no notch (passo 4, #504)

- O app chama o servidor como qualquer aprovação, com `onde: 'notch'` e a versão vista: a trilha
  registra onde a pessoa decidiu.
- Uma decisão por pedido até a resposta: depois do primeiro clique, permitir e recusar daquele
  pedido ficam desligados (`podeDecidir`) até chegar `decisao`.
- `mudou` (409): o cartão diz "O pedido mudou." e a lista nova chega em seguida. `erro` (sessão,
  permissão, rede): o cartão diz o erro curto e o app abre no pedido. O notch nunca trava.
- Decidir só por clique no notch ou por tecla com o painel em foco (`Origem`). Tecla digitada em
  outro app (atalho global, Esc) nunca permite, recusa nem fecha um pedido.
- Pedido pendente segura o notch aberto (`seguraAberto`). O aviso abre o painel sem tomar o foco
  (`orderFrontRegardless`, sem `makeKey`): o teclado só vale depois de um clique no notch ou do
  atalho. O painel (passos 2 e 3) segue essas regras lendo o estado do `Ajudante`.
- Se o ajudante cair, o app religa até 3 vezes seguidas (1 s, 2 s, 4 s) e desiste em silêncio.

O protocolo está em `packages/tipos/src/notch.ts` e em `Sources/NotchPonte/Protocolo.swift`. Os
exemplos em `protocolo/v1.json` valem para os dois: mudou o protocolo, mude os exemplos e a
versão.

## Comandos (no Mac)

```sh
swift build          # .build/debug/broto-notch
swift test           # protocolo e estado do ajudante
bun test apps/desktop/src/notch.test.ts   # da raiz: a ponte, e com o binário se ele existir
```

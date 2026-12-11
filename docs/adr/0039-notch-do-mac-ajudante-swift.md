# 0039. Notch do Mac: ajudante nativo em Swift e job macos no lançamento

- Status: proposto (aguarda o OK do Enrick)
- Data: 2026-12-11

## Contexto

O broto (o bichinho da página, `broto-pet.js`) vive dentro da janela do app. Queremos que ele
também apareça no notch do Mac, na faixa preta do topo da tela, para avisar o "pede você" sem
abrir a janela. O Electron não consegue: ele não põe janela por cima da barra de menu
([issue 42104 do Electron](https://github.com/electron/electron/issues/42104)). Isso exige uma
janela nativa do AppKit.

## Decisão

**Um ajudante nativo em Swift, em `apps/desktop/notch`,** que o Electron liga e desliga. Ele só
desenha o notch. Tudo o mais continua no app e no servidor (ADR 0020 e 0024).

**Janela.**
- `NSPanel` sem borda, que não rouba o foco (`.nonactivatingPanel`), acima da barra de menu.
- Posição por `NSScreen.safeAreaInsets` e `auxiliaryTopLeftArea` / `auxiliaryTopRightArea`
  (macOS 12+): o ajudante mede o notch real e encaixa a pílula nele.
- Em Mac sem notch, vira uma pílula centralizada no topo da tela.
- Some quando um app está em tela cheia, e volta ao sair.

**Conteúdo.** O broto roda num `WKWebView` com o `broto-pet.js` (e o chapéu 3D) empacotados dentro
do ajudante, **sem rede**: nenhuma página nem servidor é carregado.

**Biblioteca.** Pode-se usar a DynamicNotchKit (licença MIT), citando a licença. Apps com GPL ou
uso não comercial servem só de referência de experiência: nada de código deles (princípio
"código nosso").

**Ponte com o Electron.** Processo filho com stdin/stdout, **um JSON por linha, com campo de
versão** (`{"v":1,"tipo":...}`). Mensagem de versão desconhecida é ignorada e registrada.
- O ajudante **não fala com o servidor e não guarda sessão nem segredo**. Quem tem a sessão é o
  Electron, que manda ao ajudante só o que mostrar (estado do broto, texto curto, botões).
- Aprovar no notch devolve o evento ao Electron, que chama o servidor como qualquer aprovação,
  com `onde: 'notch'` no rastro (ADR 0003: tudo deixa rastro).
- **Ações de risco alto não se aprovam no notch:** o botão vira "abrir o app".
- Se o ajudante cair, o Electron o religa, até 3 vezes seguidas; depois desiste e deixa o app
  funcionando sem notch.
- Desligável nas configurações do app. Só Mac; Windows e Linux não carregam o ajudante.

**Empacotamento e lançamento (muda o ADR 0020).** Swift só compila no Mac. Hoje o lançamento
empacota tudo no Linux, e o job `mac` já existe (macos-latest, `continue-on-error`). Passa a ser:
- o job `macos-latest` compila **só o ajudante** (`swift build -c release`, arm64 e x64), e
  entrega o binário como artefato;
- o empacotamento do app continua como está e coloca o binário em `Contents/Resources`;
- **assinatura junto com o app:** o ajudante é assinado com a mesma identidade do app
  (ad-hoc hoje; Developer ID e notarização quando houver conta, como no ADR 0020), antes de
  assinar o pacote. O hardened runtime vale para os dois;
- se o job do Mac falhar, o lançamento sai sem notch, como já sai sem o zip do Mac.

## Consequências

- O notch é opcional: sem o ajudante, o app é o mesmo de antes.
- Um segundo idioma (Swift) no repositório, mas pequeno e isolado, com a ponte versionada.
- A CI do lançamento passa a gastar minutos de macOS (mais caros) só para o ajudante.
- Mais uma peça a assinar: se a assinatura for ad-hoc, o Gatekeeper avisa igual ao app.

## Alternativas descartadas

- **Janela do Electron sobre a barra de menu:** não funciona (issue 42104).
- **Módulo nativo Node (N-API):** amarra o Electron à versão do Node e ao ABI; o processo
  separado isola falhas e crashes.
- **Tauri / app inteiro em Swift:** já descartado no ADR 0020.

## Passos de implementação (issues à parte, depois do aceite)

1. Esqueleto Swift + ponte JSON versionada com testes de protocolo.
2. Painel, posição por NSScreen e tela cheia.
3. WKWebView com o `broto-pet.js` empacotado.
4. Aprovar no notch com `onde: 'notch'` e regra de risco.
5. Job macos e assinatura no `lancamento.yml`.

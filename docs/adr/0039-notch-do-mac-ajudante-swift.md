# 0039. Notch do Mac: ajudante nativo em Swift e job macos no lançamento

- Status: aceito (OK do Enrick em 2026-12-11)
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
  (macOS 12+), refeita quando a tela muda: o ajudante mede o notch real e encaixa a pílula nele.
- Em Mac sem notch (e em monitor externo), vira uma pílula centralizada no topo da tela.
- Some quando um app está em tela cheia, e volta ao sair.

**Estados.**
- *Recolhido:* o broto do time de cada lado do notch (trabalhando, esperando o ok, dormindo) e o
  número de "pede você". Quieto: congelado ou a poucos quadros.
- *Aviso:* ao chegar pedido de ok, entrega ou falha, o notch cresce por 3 s com o broto do agente
  e uma linha de texto.
- *Aberto* (mouse sobre o notch ou atalho): pedidos de ok com Permitir e Recusar, execuções em
  andamento com o passo atual e a última entrega. O clique leva ao app.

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
  com `onde: 'notch'` no rastro (tudo deixa rastro). O cartão mostra o mesmo texto e o mesmo
  risco do app.
- **Ações de risco alto não se aprovam no notch:** o botão vira "abrir o app".
- Se o ajudante cair, o Electron o religa, até 3 vezes seguidas; depois desiste e deixa o app
  funcionando sem notch. A contagem volta a zero quando o ajudante fica 60 segundos de pé sem
  cair, e também quando o app é reaberto ou o notch é religado nas configurações. Cada religação
  espera um pouco mais que a anterior (1 s, 2 s, 4 s).
- Só Mac; Windows e Linux não carregam o ajudante.

**Configuração e economia.**
- Ajuste em Ajustes › Este computador › "Broto no notch". Vem ligado por padrão só em Macs com
  notch; nos demais, desligado. Desligar encerra e remove o ajudante.
- Respeita `prefers-reduced-motion` e para toda animação com o Mac na bateria fraca ou em modo
  de economia de energia.

**Empacotamento e lançamento (muda o ADR 0020).** Swift só compila no Mac. Hoje, no
`lancamento.yml`, o job `servidor-e-pc` (Linux) empacota só o servidor, o Linux e o Windows. O zip
do Mac já sai do job `mac` (`macos-latest`, `continue-on-error`, `PLATAFORMA=mac`), e o
`publica-mac` o publica depois, se o job deu certo. Passa a ser:
- **o ajudante é compilado no próprio job `mac`**, antes do empacotamento, e não em um job novo.
  Assim não há artefato entre jobs nem `needs` novo: o `publica-mac` continua dependendo só de
  `[publica, mac]` e só roda se o `mac` deu certo, agora com o ajudante dentro do zip;
- **binário universal:** `swift build -c release --arch arm64 --arch x86_64` gera um único
  binário com as duas arquiteturas, em vez de um build cruzado separado para x64 no runner arm64.
  O passo confere com `lipo -archs` (deve listar `x86_64 arm64`) e falha se faltar uma. Os dois
  zips do Mac (arm64 e x64) levam o mesmo binário universal;
- o `empacota.ts` coloca o binário em `Contents/Resources`;
- **assinatura, de dentro para fora**, para o Gatekeeper não reclamar: primeiro o ajudante, depois
  o app que o contém, cada um com `codesign --force --options runtime`. Não se usa `--deep` para
  assinar (ele é desaconselhado pela Apple e esconde erros): assina-se cada peça na ordem. Ao
  final, `codesign --verify --strict --deep` e `spctl --assess` conferem o pacote. A identidade é
  a mesma do app (ad-hoc hoje; Developer ID e notarização quando houver conta, como no ADR 0020,
  e então o ajudante entra na notarização). O hardened runtime vale para os dois;
- se o job `mac` falhar (inclusive a compilação do ajudante), o lançamento sai sem o zip do Mac,
  como já sai hoje.

## Consequências

- O notch é opcional: sem o ajudante, o app é o mesmo de antes.
- Um segundo idioma (Swift) no repositório, mas pequeno e isolado, com a ponte versionada.
- O job `mac` fica um pouco mais longo (compila o Swift), em minutos de macOS, que são mais caros.
- Mais uma peça a assinar: se a assinatura for ad-hoc, o Gatekeeper avisa igual ao app.

## Alternativas descartadas

- **Janela do Electron sobre a barra de menu:** não funciona (issue 42104).
- **Módulo nativo Node (N-API):** amarra o Electron à versão do Node e ao ABI; o processo
  separado isola falhas e crashes.
- **Tauri / app inteiro em Swift:** já descartado no ADR 0020.
- **Job macos separado que entrega o ajudante como artefato:** exigiria `needs` novo e baixar o
  artefato no `mac`, sem ganho, já que o `mac` também roda no macOS.

## Passos de implementação (issues à parte)

1. Esqueleto Swift + ponte JSON versionada com testes de protocolo.
2. Painel, posição por NSScreen (com notch, sem notch e monitor externo) e tela cheia.
3. WKWebView com o `broto-pet.js` empacotado e os estados recolhido, aviso e aberto.
4. Aprovar no notch com `onde: 'notch'` e regra de risco.
5. Ajuste "Broto no notch" (padrão por Mac), economia de bateria e movimento reduzido.
6. Compilação universal e assinatura em ordem no job `mac` do `lancamento.yml`.

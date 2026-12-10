# Tela virtual por agente no Mac e no Windows — pesquisa da issue #20

Data: 2026-12-10. Autor: Bruno (backend).

## Hoje (lido no código)
- **Linux / contêiner**: `apps/maquina/src/tela.ts` liga um `Xtigervnc` por agente (X e VNC num processo, VNC só em socket de arquivo), com `openbox`, `xdotool`, `imagemagick` e Chromium. É a única tela *por agente*: cada um tem a sua, sem tocar na da pessoa. O `apps/maquina/Dockerfile` já empacota isso.
- **Mac, Windows e Linux com X11 como "este computador"** (`computador.ts`, ADR 0024): a tela de **verdade** da pessoa, um agente de cada vez (`screencapture` + CoreGraphics no Mac, PowerShell + user32 no Windows). Funciona, mas o agente disputa mouse e teclado com a pessoa.
- Falta, portanto: um agente trabalhar numa tela própria no Mac ou no Windows *sem* usar a da pessoa.

## Caminhos possíveis
Os itens marcados "não testei" vêm do que conheço das plataformas e precisam de teste antes de virar decisão.

| Caminho | Mac | Windows | Veredito |
|---|---|---|---|
| **A. Contêiner/VM Linux local** rodando a máquina que já existe (Xtigervnc) | Docker Desktop, Colima ou Lima | Docker Desktop (WSL2) ou WSL2 direto | Reaproveita 100% do `tela.ts`; zero API privada |
| B. Monitor virtual do sistema (a tela do agente é um segundo monitor virtual) | `CGVirtualDisplay` é API privada da Apple (muda entre versões, sem garantia) | exige driver de display indireto assinado (IddCx) | frágil e o agente ainda divide mouse/teclado da sessão: não resolve o conflito |
| C. VM do mesmo sistema | `Virtualization.framework` roda macOS convidado, mas só em hardware Apple, pesa dezenas de GB e o convidado precisa de licença/ID Apple | Hyper-V só no Pro/Enterprise | pesado demais para "um agente"; opção só para quem precisa de apps do próprio SO |
| D. Outra sessão de usuário do SO (usuário só do agente) | Fast User Switching tem tela própria, mas exige conta e login gráfico | sessão RDP em loopback (Pro) | exige conta de admin e muda o sistema da pessoa: contra "nunca mais do que a pessoa" |

## Recomendação
1. **Caminho A como padrão no Mac e no Windows**: a máquina de agentes roda num contêiner Linux local e se liga ao servidor como qualquer outra máquina (já existe: token de máquina conectada, ADR 0024). O app mostra o estado do runtime (Docker/Colima/WSL2) em Ajustes › Este computador e oferece instalar/ligar.
   - Prós: usa o código atual, isolamento real (o agente não alcança o disco da pessoa, só as pastas montadas), mesma experiência de "assistir e assumir" por VNC do servidor.
   - Contras: depende de Docker/WSL2 instalado, uso de RAM (~1 a 2 GB por contêiner com Chromium), e apps nativos do Mac/Windows ficam de fora (o agente usa o Linux e o navegador).
2. **Manter "Este computador"** para quando o agente precisa dos apps de verdade da pessoa, deixando claro na tela qual dos dois modos o agente está usando.
3. **Não investir** em monitor virtual nem VM do mesmo SO agora (B, C, D): custo alto, API privada ou licença, e não ganham do A para os casos de uso do produto (navegar, pesquisar, preencher formulários, programar).

## Passos propostos (issues separadas, depois da Paula aceitar)
1. Verificar o `Dockerfile` em arm64 (Mac M-series) e x64, com o tamanho da imagem e o tempo de subida. *(@dev4, @dev3)*
2. No app: detectar Docker/Colima/WSL2, baixar ou construir a imagem e ligar o contêiner com as pastas permitidas. *(@dev3 para o app, @dev4 para a máquina)*
3. Mapear arquivos entre o contêiner e o computador só nas pastas que a pessoa liberar. *(@dev4, revisão do @dev6)*
4. Tela "Este computador": escolher entre "tela própria do agente (contêiner)" e "tela da pessoa". *(@dev2, depois do design da Duda)*
5. ADR 0026 (próximo livre) com a decisão. Rumo e escopo: precisa do aval do Enrick.

## Riscos
- Docker Desktop tem termos de licença próprios para empresas grandes: citar os termos dele na tela e deixar Colima/WSL2 como alternativa; a decisão fica com a pessoa.
- Capturar e mexer na tela dentro do contêiner usa só X11 (sem permissão do sistema), então no Mac a "Gravação de tela" e a "Acessibilidade" deixam de ser necessárias nesse modo.

# agentes.chat e coucou: o que falta no broto.chat e o que levar para o notch

Leitura do código dos dois repositórios em 11/12/2026 (clone raso da branch padrão), comparada com
[produto.md](../produto.md), os ADRs em `docs/adr/` e o código da `main`. Complementa
[concorrentes.md](concorrentes.md), que já descreve a stack do agentes.chat ("Chat de equipe").
Concorrente é referência de experiência: nenhuma linha daqui vira código nosso.

- agentes.chat: https://github.com/agentes-chat/agentes-chat (cerca de 250 ADRs, 2.348 arquivos de teste)
- coucou: https://github.com/Louis-CFM/coucou (app do notch, 292 arquivos Swift, cerca de 105 mil linhas)
- broto.chat hoje: 37 tabelas, 85 arquivos de teste

## 1. Licenças: o que pode e o que não pode

| | agentes.chat | coucou |
|---|---|---|
| Código | AGPL-3.0-only, com CLA e licença comercial à parte (`COMMERCIAL.md`) | MIT |
| Termo extra | seção 7(b): toda cópia ou obra derivada com interface precisa mostrar "Based on agentes.chat by AGENTESCHAT, LLC" no Sobre | nenhum no código |
| Marca e arte | nome, logo, símbolo e ícones são marca (`TRADEMARKS.md`) | nome "Coucou", "Mochi", o personagem, ícones, sons e mídias são reservados (`LICENSE-ASSETS.md`) |

**agentes.chat.** A AGPL é compatível com a nossa (ADR 0003), mas copiar qualquer trecho traria
três custos: a atribuição obrigatória no Sobre, a perda do direito de licenciar esse trecho
comercialmente (o nosso CLA só cobre o que é nosso) e a quebra do princípio "código nosso".
Regra: **ler para entender a ideia, nunca copiar código, testes, textos de interface, ícones nem
tokens**. Ideias, fluxos e decisões de arquitetura (o que um ADR decide) podem ser reescritos do
zero por nós.

**coucou.** O código MIT pode ser reaproveitado legalmente, mantendo o aviso de copyright e a
licença. Ainda assim, pelo "código nosso", a regra é a mesma do ADR 0039 (que só libera a
DynamicNotchKit): **ler e aprender, escrever o nosso**. Se algum dia um trecho MIT for copiado,
ele entra num arquivo à parte com o aviso MIT no topo e na lista de terceiros, com issue e
justificativa. **Nunca** usar o Mochi, o nome, os sons, os ícones nem as imagens.

## 2. agentes.chat contra broto.chat

### 2.1 Riscos que achamos no nosso código ao comparar

1. **Conteúdo de fora chega ao modelo sem marca.** `abrir_pagina` tira só `<script>` e `<style>`
   e entrega o resto (`packages/motor/src/ferramentas.ts`, perto da linha 316); `navegador_ler`
   devolve o texto da página direto. Texto escondido (`display:none`, `aria-hidden`, cor igual ao
   fundo, caracteres bidi ou invisíveis) passa inteiro. O agentes.chat resolveu isso no ADR 0117:
   um único conversor de HTML que descarta o que a pessoa não vê, um limpador de caracteres que
   escondem ou reordenam texto, e todo conteúdo de fora dentro de um envelope que o modelo é
   instruído a tratar como dado. Sem isso, uma página pode mandar o agente usar o cofre ou chamar
   uma API.
2. **`chamar_api` e `abrir_pagina` alcançam qualquer endereço.** Com `sitesLiberados` vazio
   (padrão), `siteLiberado` libera tudo (`ferramentas.ts`, linha 1205): `localhost` (a própria API
   do servidor), a rede interna da VPS e o endereço de metadados da nuvem (`169.254.169.254`). O
   agentes.chat bloqueia por padrão endereços privados, loopback, link-local, CGNAT e metadados, e
   libera exceções por lista (ADR 0210). O `urlSegura.ts` que temos protege outra coisa (o token
   pessoal em HTTP).
3. **O teto do mês é guardado, mas não é aplicado.** `tetoMensal` existe nos ajustes
   (`apps/server/src/app.ts`, linha 1316) e aparece para o agente, mas nada no motor o confere
   antes de chamar o modelo. O agentes.chat reserva o custo do pior caso numa transação antes de
   cada chamada e recusa sem contatar o provedor quando não cabe (ADR 0012).
4. **Testes.** 85 arquivos de teste contra 2.348. Eles também conferem no CI as migrações
   (`check:migrations`), as fronteiras entre pacotes (`check:boundaries`) e as licenças das
   dependências (`check:licenses`), e têm avaliações de comportamento dos agentes (`eval:*`).

### 2.2 O que eles têm e nós não (ou fazemos pior)

| Área | No agentes.chat (ADR) | No broto.chat hoje |
|---|---|---|
| Origem da mensagem | cada mensagem guarda como chegou; só palavras digitadas pela pessoa ensinam memória ou concedem permissão (0250) | `mensagens` não guarda origem |
| Ordem das aprovações | ações aprovadas rodam na ordem pedida, mesmo aprovadas fora de ordem (0182) | não garantido |
| Freios de autonomia | "perguntar é esperar"; alerta repetido vira resumo, não trabalho; limite de trabalho iniciado (0131) | autonomia em camadas (0014), sem esses freios |
| Repasse que volta | repasse entre agentes é uma linha rastreada que volta sozinha com o resultado (0095) | `delegacoes` existe; falta conferir volta e prazo |
| Memória que se prova | memória com confirmação, placar de uso e "nenhum resultado afirmado sem chamada que o produziu" (0167) | memória com estado; sem placar |
| Resultado confidencial | resposta de servidor marcado sela a conversa que a leu (0190) | não há |
| Drive | lixeira, quem vê e quem edita, links de compartilhar (0111, 0157, 0202) | Biblioteca com entregas, sem lixeira nem compartilhar |
| Arquivos vivos | documentos, planilhas, apresentações e canvas editáveis por pessoas e agentes (0196, 0200, 0276) | não há |
| Painéis | painéis e widgets que se atualizam (0135) | não há |
| Blocos na conversa | blocos interativos, enquetes e cartões de escolha (0113, 0124) | cartão nativo (0032), sem enquete nem escolha |
| Erros e uso | relatório de erros do app e analytics de produto (0104, 0274) | `observabilidade.ts` e métricas no servidor |
| Computador | computador que dorme e acorda, aviso de computador fora, manutenção (0161, 0241, 0257) | máquinas com estado; sem dormir nem aviso |
| Fora do app | Telegram, WhatsApp e outros como superfície de conversa (0187) | não há |
| Celular | app nativo, push direto para Apple e Firebase (0071, 0152, 0178) | Web Push planejado (#478), celular na Fase 3 |
| Idiomas | 14 idiomas (0122) | português |
| Voz | mensagens de voz transcritas (0100) | não há |
| Código | sessões de código com worktree por missão (0044, 0215) | não há |
| Exportar | importar e exportar o workspace (0055) | cópia do sistema (`/api/sistema/copia`) |

### 2.3 Onde o broto.chat já está à frente ou empatado

Local primeiro com SQLite e entrada neste computador sem senha (0004, 0035); o Broto vivo com
temperamento e reações (0036); SSO com SAML e SCIM (0019); cofre com segredo fora do modelo (0011);
ponte MCP para o Claude Code (0025, 0027); várias contas de IA com failover (0028).

## 3. coucou contra o ADR 0039

O coucou resolve o mesmo problema (um painel no notch que mostra agentes e pede aprovação) em
Swift 6, SwiftUI e AppKit, **sem nenhuma dependência de terceiros**. Arquivos de referência:
`NotchBuddy/Sources/App/IslandWindowController.swift`, `IslandStateMachine.swift`,
`IslandPlacement.swift`, `IslandDisplayChoice.swift`, `ApprovalQueue.swift`, `HookServer.swift`.

### 3.1 Adotar (como ideia, escrita nossa)

1. **Lógica pura separada do AppKit, com teste.** Máquina de estados, geometria, escolha de tela
   e fila de aprovações são tipos sem AppKit, testados por scripts (`scripts/test-island-*.sh`,
   `test-approval-queue.sh`, `test-display-choice.sh`). Para nós: um alvo Swift só de lógica com
   `swift test` no job `mac`, ao lado dos testes de protocolo da ponte (passo 1, #489).
2. **Máquina de estados com temporizadores injetáveis.** Estados `hidden → petit → home` com
   atrasos configuráveis e um "segurar aberto" que impede fechar sozinho enquanto há pedido de ok.
   Mapeia direto nos nossos recolhido, aviso (3 s) e aberto (#503).
3. **Clique atravessa o painel fora da ilha.** `ignoresMouseEvents` fica ligado e só desliga quando
   o ponteiro está dentro do retângulo da ilha. Em tela **sem notch**, a área de passar o mouse não
   cresce, para não roubar cliques da janela logo abaixo da barra de menu (#477).
4. **Leitura do mouse em ritmo adaptativo** (60, 20 ou 8 vezes por segundo, conforme a distância)
   e **parada total com a tela apagada ou bloqueada** (`screensDidSleep`, `screenIsLocked`). Isso
   completa o passo 5 (#490), que hoje só fala de bateria e movimento reduzido.
5. **Escolha de tela persistida pelo UUID do monitor** (notch, tela da barra de menu, seguir o
   mouse ou uma tela fixa), estável entre reinícios. O ADR 0039 só diz "monitor externo vira
   pílula"; falta dizer em qual tela ela fica com dois monitores e com o Mac fechado (#477).
6. **Fila de aprovações limitada e presa ao pedido exato.** FIFO com no máximo 5 pendentes; cada
   decisão vale só para o pedido que está esperando. Para nós: o notch mostra a cabeça da fila e
   devolve à ponte o id e a versão do pedido; decisão de pedido já resolvido é ignorada e
   registrada (#504, junto com a ordem das aprovações).
7. **Nível e comportamento do painel:** `mainMenuWindow + 3`, `canJoinAllSpaces`, `stationary`,
   `ignoresCycle`. Atenção: o coucou usa `fullScreenAuxiliary` para **ficar** em tela cheia; o
   ADR 0039 decidiu **sumir** em tela cheia, então esse comportamento não deve entrar.
8. **Estado térmico e modo de pouca energia** observados (`thermalStateDidChange`,
   `isLowPowerModeEnabled`) para pausar animação.

### 3.2 Evitar

1. **Arquivos gigantes.** `IslandWindowController.swift` tem 2.267 linhas e `HookServer.swift`
   4.778. No nosso ajudante, um arquivo por papel (painel, posição, estados, ponte).
2. **Escopo que vaza.** Ditado, gravação de reunião, música, cripto, pomodoro e e-mail moram no
   mesmo app do notch. O nosso só desenha o notch (ADR 0039).
3. **Ajudante com rede e segredo.** O coucou guarda chaves no Keychain, fala com CloudKit e com um
   relay. O nosso ajudante continua sem rede, sem sessão e sem segredo; quem fala com o servidor é
   o Electron.
4. **Aprovação que fica pendurada.** O coucou segura o socket até 115 s e depois devolve ao
   terminal. No nosso, o notch nunca é o único lugar do pedido: ele continua no app e no celular.
5. **Arte e nome deles.** Nada do Mochi, dos sons ou dos ícones (seção 1).

### 3.3 Ponto a medir: WKWebView contra desenho nativo

O coucou desenha o personagem em SwiftUI `Canvas` a 60 quadros, sem WebView. O ADR 0039 escolheu
`WKWebView` com o `broto-pet.js` para não manter dois desenhos do Broto. A escolha continua boa, mas
o WebKit abre processos próprios. Critério para o passo 3 (#503): medir memória e CPU com o notch
recolhido e parado; se passar de 80 MB ou de 1% de CPU em repouso, congelar o WebView no recolhido
(trocar por uma imagem estática) antes de pensar em desenho nativo.

## 4. Lista priorizada

Prioridade alta (segurança e confiabilidade, antes de feature nova):

1. Back: envelope e limpeza de conteúdo de fora (página, arquivo, resposta de API, saída de comando).
2. Back: bloquear endereços privados, loopback, link-local e metadados em `abrir_pagina`,
   `chamar_api`, MCP por HTTP e navegador, com lista de exceções por workspace.
3. Back: aplicar o teto do mês com reserva antes de cada chamada de modelo.
4. Back: origem da mensagem (digitada, repassada, de fora); só a digitada ensina ou concede.
5. Plataforma: CI com checagem de migrações, fronteiras entre pacotes e licenças das dependências.
6. Back: aprovações executam na ordem pedida; decisão presa ao id e à versão do pedido.

Prioridade média:

7. Back: freios de autonomia (perguntar é esperar; alerta repetido vira resumo; teto de trabalho iniciado).
8. Back: conferir e completar o repasse entre agentes que volta com o resultado.
9. Back e front: Drive com lixeira, quem vê e quem edita (passa pela @designer).
10. Plataforma: relatório de erros do app sem dados pessoais, ligado ao `observabilidade.ts`.
11. Back e front: máquina que dorme e aviso de máquina fora.
12. Back: memória com confirmação e placar de uso.
13. Front: enquetes e cartões de escolha na conversa (passa pela @designer).

Prioridade baixa (maiores, dependem de rumo do Enrick):

14. Back e front: painéis e widgets.
15. Back e front: arquivos vivos (documento e planilha primeiro).
16. Back: Telegram e WhatsApp como superfície de conversa.
17. Front: idiomas além do português.
18. Back: mensagens de voz com transcrição local.
19. Back: sessões de código com worktree.

Notch (vão como comentário nas issues já abertas da Fase 4): itens 3.1.1 em #489; 3.1.2 e 3.3 em
#503; 3.1.3, 3.1.5 e 3.1.7 em #477; 3.1.4 e 3.1.8 em #490; 3.1.6 em #504.

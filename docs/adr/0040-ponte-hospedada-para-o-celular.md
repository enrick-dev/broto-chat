# 0040. Ponte hospedada: o celular alcança o broto do Mac sem instalar nada

- Status: proposto (revisão de segurança do @dev6 aplicada; aguarda o ok dele e o OK do Enrick)
- Data: 2026-12-11
- Origem: issue #494. Complementa o ADR 0024 (alcance por Tailscale), o pareamento por QR da #481 e o
  modelo de preço do ADR 0034 (#303).

## Contexto

O app de computador roda o servidor só em 127.0.0.1 (ADR 0024). Decisão do Enrick em 11/12: o celular
alcança o broto do Mac pelos **dois** caminhos:

1. **Tailscale** (ADR 0024): serve para quem já usa e aceita instalar o app no celular.
2. **Ponte hospedada** (este ADR): serve para quem não quer instalar nada além de abrir uma página.

O produto promete "nunca mais do que a pessoa" e "segredos nunca passam pelo modelo". A ponte é uma
máquina no meio do caminho, fora do Mac da pessoa. Por isso o desenho parte de uma regra: **o relé nunca
consegue ler conversa, segredo, token nem a resposta de uma aprovação.** Ele só repassa bytes cifrados.

Há um limite que a cifra não resolve e que este ADR assume por escrito: numa página web, **quem serve o
código da página controla o código, em todo carregamento** (seção 4). Por isso a defesa da ponte não
depende só da cifra: depende também de uma prova de presença da pessoa em cada aprovação (seção 3.4) e de
um escopo estreito (seção 3.3). Quem quer garantia forte usa o Tailscale ou um app nativo.

## Decisão proposta

### 1. Como as duas pontas se ligam

- **Mac → relé, só saída.** O servidor do Mac abre um WebSocket seguro (`wss`) para o relé e o mantém.
  Nenhuma porta é aberta em casa, nem no roteador. Se cair, reconecta com espera crescente (1 s até 60 s,
  com variação aleatória).
- **Identidade do Mac no relé.** Na ativação o Mac gera um par de chaves **Ed25519** só para falar com o
  relé e registra a parte pública, junto da conta do plano. O relé devolve um **identificador de sala**
  aleatório de 128 bits. A cada conexão o Mac assina um desafio com **separação de domínio**: prefixo fixo
  `broto-ponte-sala-v1`, nonce do relé e id da sala.
- **Chaves separadas.** A Ed25519 do relé e a X25519 estática do Noise (seção 3) são pares **distintos**.
  As duas privadas ficam no cofre do Mac (Keychain), nunca no disco em claro, nunca no relé.
- **Celular → relé.** O celular abre a PWA (página instalável, sem loja de apps) e conecta na sala. Antes
  de ligar à sala, o celular prova ao relé a posse de um **token de aparelho**, emitido pelo Mac no
  pareamento e revogável. O id da sala sozinho não basta: sem token, o relé não diz se o Mac está online e
  não gasta o limite da sala.
- **O relé não guarda conversa.** Não há fila de mensagens nem armazenamento de conteúdo. Se um dos lados
  estiver fora, o quadro é descartado e o outro lado é avisado de que o par está offline.

### 2. Pareamento por QR (#481)

1. Em Ajustes › Aparelhos, no Mac, a pessoa pede "Parear celular". O Mac mostra um QR com: endereço da
   PWA, identificador de sala, **chave pública estática X25519 do Mac** e um **segredo de pareamento** de
   128 bits, de uso único, válido por 5 minutos.
2. O celular lê o QR com a câmera nativa, abre a PWA, gera o próprio par X25519 como **chave não
   exportável** (WebCrypto, em IndexedDB) e inicia o aperto de mão.
3. **O segredo do QR queima na primeira tentativa de aperto de mão**, com sucesso ou não. Há no máximo
   **uma pareação pendente por QR**: se chegar um segundo aperto de mão para o mesmo QR, o Mac aborta os
   dois e avisa "Alguém mais tentou usar este QR".
4. O Mac e o celular mostram o mesmo **código de conferência de 6 dígitos, derivado do hash final do
   aperto de mão** (o `h` do Noise), e nunca sorteado e enviado. Assim, quem viu o QR e pareou antes gera um
   código diferente do celular verdadeiro. A tela diz: "Parear 'iPhone de Ana' (nome informado pelo
   aparelho)? Código: 482 193". **A pessoa confirma no Mac.** Sem essa confirmação o aparelho não entra.
5. Na confirmação, ainda dentro do canal cifrado:
   - o celular registra uma **passkey** (WebAuthn, verificação do usuário obrigatória) e o Mac guarda a
     chave pública dela (seção 3.4);
   - o Mac gera um **psk próprio deste aparelho**, que substitui o segredo do QR nas conexões seguintes. No
     Mac ele fica no cofre; no celular, em IndexedDB, **e não pode ser não exportável** (WebCrypto não guarda
     segredo bruto assim). Registrado como limite;
   - o Mac emite o **token de aparelho** para o relé (seção 1);
   - o celular envia a inscrição de Web Push (seção 7).
6. O Mac grava o aparelho pareado: chave pública X25519, chave da passkey, nome, data e escopo.

### 3. Cifragem ponta a ponta e o que o aparelho pode fazer

#### 3.1 Protocolo

- **Um protocolo só, fixo no código dos dois lados, sem negociação:**
  `Noise_IKpsk2_25519_ChaChaPoly_BLAKE2s`. Vale para o pareamento (psk = segredo do QR) e para as conexões
  seguintes (psk = o do aparelho). Não há troca para `Noise_IK` nem lista de protocolos aceitos, o que evita
  ataque de rebaixamento. Mensagem com outro nome de protocolo é recusada.
- **Sem dado de aplicação na mensagem 1.** No IK, o payload da primeira mensagem não tem sigilo adiante
  contra o comprometimento da estática do Mac nem a proteção do psk2. Só a partir do fim do aperto de mão
  passam dados.
- **Sigilo adiante:** chaves efêmeras por sessão; vazar uma chave hoje não abre a conversa de ontem.
- **Anti-repetição:** cada quadro tem o contador (nonce) do Noise; quadro repetido ou fora de ordem é
  descartado.
- **Limite registrado:** o WebCrypto faz o X25519 com chave não exportável, mas ChaChaPoly e BLAKE2s rodam
  em JS, então as chaves de sessão vivem na memória da página.

#### 3.2 O que o relé vê

Identificador de sala, IPs de cada lado, horários, tamanho e ritmo dos quadros. Os quadros são preenchidos
até múltiplos de 256 bytes para esconder o tamanho exato. **Não vê:** texto de conversa, nomes de agente,
segredos, tokens do servidor, a decisão de uma aprovação, nem o conteúdo das notificações.

#### 3.3 Escopo do aparelho, conferido no Mac

- O Mac desfaz a cifra e entrega o pedido à API local como uma **sessão de aparelho** (`escopo:
  celular`). O escopo é conferido **no servidor**, por uma lista fechada de rotas permitidas, e nunca pela
  PWA. Nenhuma rota nova de dados.
- **Permitido no início:** ler conversas, enviar mensagem, ver e decidir aprovações (com a seção 3.4).
- **Fora por inteiro no início:** o cofre (nem listar itens), executar comando, mexer em permissões,
  convidar pessoas. Quem quiser mais libera por aparelho, no Mac, e fica no rastro.
- Testes de negação obrigatórios para cofre, comandos, permissões e convites numa sessão de aparelho
  (passo 3, junto da #311).
- **Enviar mensagem move agentes com autonomia**: o que o agente fizer depois segue as regras de
  autonomia de sempre, como se a pessoa tivesse escrito no Mac.
- A sessão de aparelho **morre junto com a sessão Noise** e na revogação. Não há token do servidor
  reaproveitável fora do canal cifrado.

#### 3.4 Presença da pessoa em cada aprovação

- **Cada decisão de aprovação vinda do celular leva uma asserção WebAuthn** da passkey do pareamento,
  com `challenge = hash(id da aprovação, decisão, nonce dado pelo Mac)` e verificação do usuário (Face ID,
  digital ou PIN do sistema). O Mac recusa decisão sem asserção válida.
- Isso impede que uma PWA adulterada aprove em silêncio ou em lote: cada aprovação pede a pessoa. Não
  resolve uma tela enganosa (a PWA mostrar "Recusar" e pedir a asserção de "Permitir"); por isso o texto do
  sistema na hora da biometria e o escopo estreito continuam valendo.
- Ação irreversível vinda do celular segue também as regras da web (método e tempo segurado, #372).
- A PWA também pede a passkey para abrir, no lugar da "biometria do sistema", que uma página não alcança.

### 4. Modelo de ameaça

| Ameaça | Resposta |
| --- | --- |
| Relé curioso ou invadido lê o tráfego | Só vê bytes cifrados e metadados (seção 3.2). |
| Relé invadido liga um celular falso | O Mac só aceita chaves pareadas e confirmadas por ele. Sem a chave privada do aparelho e o psk, o Noise falha. |
| Relé invadido altera ou repete quadros | O AEAD rejeita alteração; o contador rejeita repetição. |
| Quem serve a PWA troca o código | **Risco principal, em todo carregamento, que a cifra não elimina.** O navegador busca o service worker direto na origem e instala a versão nova se os bytes mudarem; o service worker antigo não consegue barrar, e no iOS o armazenamento pode ser despejado. Então quem serve a PWA é confiável para o código, sempre. Respostas: a PWA fica numa **origem própria, separada do relé** (outro domínio, outra credencial de deploy), e invadir o relé não basta; hashes publicados e build reproduzível dão **transparência**, não garantia; a **asserção WebAuthn por aprovação** (3.4) impede aprovar sem a pessoa; o **escopo estreito** (3.3) limita o resto. Quem quer garantia forte usa o Tailscale ou um app nativo. |
| QR fotografado | Uso único, queima na primeira tentativa, uma pareação pendente por QR, código derivado do aperto de mão e confirmação no Mac. |
| Id da sala vazado | Sem token de aparelho o relé não liga o celular à sala nem diz se o Mac está online. |
| Celular perdido | Revogação (seção 6) corta na hora; abrir a PWA e aprovar pedem a passkey. |
| Mac exposto por porta aberta | Não há porta aberta; só saída. |
| Negação de serviço no relé | Limite de conexões e de taxa por sala e por IP. O broto segue funcionando local e por Tailscale. |
| Vazamento de metadados | Reconhecido e limitado pela política da seção 6. Não há conteúdo. |
| Sequestro da conta da ponte | A conta só gerencia plano e sala. Sem a chave pareada ninguém abre sessão com o Mac. |

### 5. Quem hospeda, custo e limites

- **Quem hospeda:** o broto.chat, em duas peças sem estado: o **relé** de WebSocket e, em outra origem, os
  **arquivos da PWA**. Nenhuma das duas toca em dado de conversa. O código das duas é aberto, o que permite
  **auditar** e, a quem quiser, **hospedar a própria ponte**.
- **Custo (estimativa a medir, não medido):** o custo é dominado por conexões ociosas; quase não há banda
  (texto e aprovações). Um servidor de 1 a 2 vCPU deve sustentar milhares de salas ativas. A conta final
  depende de medir memória por conexão num teste de carga na fase 2. **Meta de aceite:** custo de
  infraestrutura abaixo de US$ 0,50 por pessoa ativa por mês. A comparar no teste: servidor fixo contra
  Workers com Durable Objects e WebSocket hibernante (cobra por uso).
- **Limites por conta (propostos, a revisar após medir):** 1 Mac por sala, até 5 aparelhos pareados, até 10
  conexões simultâneas de celular, banda justa por mês com aviso antes de cortar.
- **Ligação com a #303 / ADR 0034:** a **Ponte hospedada é o que o plano Pessoal (US$ 9 por mês) entrega**.
  Se o custo medido ficar na meta, a margem do 0034 se mantém. Continuam grátis: o núcleo local, a rede
  local no modo servidor, o Tailscale e **toda a segurança**. **Não se cobra pela proteção:** a cifra ponta a
  ponta, a passkey, o rastro e a revogação valem para qualquer pessoa que use a Ponte.
- **Premissa não medida:** não há evidência de disposição a pagar pela Ponte (ver "Demanda e premissas" do 0034).

### 6. Rastro, metadados e revogação

- **Rastro** (no Mac, sem conteúdo): `ponte.ativada`, `ponte.aparelho_pareado`, `ponte.aparelho_recusado`,
  `ponte.pareamento_abortado`, `ponte.aparelho_revogado`, `ponte.sessao_aberta` e `ponte.sessao_encerrada`
  (aparelho, hora, IP visto pelo relé). A aprovação decidida já leva `onde: 'celular'` e passa a levar o id
  do aparelho.
- **Política de metadados do relé:** IP só em memória, para limite de taxa, **nunca em log em disco**;
  contadores agregados **sem IP**, por no máximo 30 dias; logs do relé com id de sala truncado. O IP que o
  Mac grava no próprio rastro fica só no Mac.
- **Revogar:** em Ajustes › Aparelhos, "Remover este aparelho". O Mac apaga a chave pública, a passkey, o
  psk e o token do aparelho e derruba a sessão na hora; o próximo aperto de mão falha. Também dá para
  revogar pelo celular ("Sair deste aparelho") e, se o Mac estiver inacessível, pela conta da ponte, que
  **corta a sala** (só disponibilidade: para voltar, o Mac reativa e pareia de novo). Sair da Ponte apaga
  sala, chaves registradas e contadores, no relé e no Mac.
- **Rotação:** o celular renova a chave estática e o psk a cada 90 dias, com sessão aberta e confirmada
  pelo Mac.

### 7. Quando a ponte cai

- **Estado e dados ficam no Mac**; o relé não guarda nada que se perca.
- Mac: segue funcionando por inteiro, local e por Tailscale. Reconecta sozinho quando o relé volta e mostra
  "Ponte fora do ar" em Ajustes › Aparelhos.
- Celular: mostra "Não alcancei seu Mac" e tenta de novo. Quadros em voo se perdem; a mensagem digitada fica
  como rascunho na PWA e **só é enviada depois de reconectar**, nunca em silêncio.
- **Aprovações não somem nem aprovam sozinhas.** Um pedido pendente continua pendente no Mac até a pessoa
  decidir ou ele vencer. Não existe aprovação automática por falta de conexão.
- **Notificações:** a inscrição de Web Push vai ao Mac no pareamento (seção 2), e o **Mac envia o push
  direto ao serviço do navegador**, sempre com texto genérico ("há um pedido esperando"), cifrado como manda
  o padrão de Web Push. A inscrição e as chaves VAPID ficam no cofre do Mac. O relé não participa. No
  iPhone, push de PWA exige a página adicionada à Tela de Início (conferir a versão mínima do iOS na
  implementação).
- Um servidor de contingência em outra região é opcional e só entra se o uso justificar.

### 8. Alternativas descartadas

- **Cloudflare Tunnel.** O tráfego é decifrado na borda da Cloudflare (ela termina o TLS), então um terceiro
  vê conversa e cookies em claro. Quebra o "nunca mais do que a pessoa". Exige ainda conta e domínio lá, e
  expõe a tela de login do servidor à internet. Fontes: [Cloudflare Docs](https://developers.cloudflare.com/tunnel/),
  [Cloudflare Tunnel and TLS: What Cloudflare Can See](https://pluggie.io/blog/cloudflare-tunnel-tls-privacy).
- **ngrok.** Mesma classe: o serviço termina o TLS no domínio dele, a URL pública expõe o servidor inteiro e o
  uso contínuo é plano de terceiro, com preço e regras fora do nosso controle. Não entrega cifra ponta a ponta
  entre celular e Mac sem montar o que a seção 3 já monta. (Não conferi o preço atual do ngrok.)
- **Tailscale Funnel.** O TLS termina no próprio Mac, o que é bom para sigilo, mas publica o servidor na
  internet aberta (login e API ao alcance de qualquer um, com a sessão como única barreira), pede que a pessoa
  instale e configure o Tailscale com conta, e tem limites de banda e de portas definidos por ele (a conferir
  na doc atual antes de decidir). Quem quer Tailscale já tem o caminho 1, que mantém o servidor privado.
  Funnel fica como opção avançada, não como a ponte.
- **Porta aberta no roteador, DDNS ou VPS com túnel SSH reverso.** Exigem conhecimento de rede, abrem a casa
  para a internet e não resolvem PWA nem pareamento.
- **WebRTC direto (P2P), com o relé só na sinalização.** É a evolução natural. Fica como **otimização
  futura**: soma complexidade (NAT, TURN, tráfego quando o P2P falha) e o relé cifrado já cobre o caso.
- **"Service worker fixa a versão e o Mac aprova cada atualização".** Estava na primeira versão deste ADR e
  saiu: o navegador atualiza o service worker direto da origem, então o service worker antigo não barra uma
  versão nova. A defesa passou a ser a origem separada, a passkey por aprovação e o escopo estreito.

## Passos de implementação

Cada passo vira uma issue depois do OK do Enrick. Os passos 1 a 4 e 8 pedem revisão de segurança do @dev6.

1. **Protocolo e biblioteca.** Aperto de mão Noise com nome fixo, quadros, contador, preenchimento e código
   de conferência derivado do `h`. Testes com os **vetores oficiais do Noise**, de adulteração, de repetição e
   de **rebaixamento de nome de protocolo** (pacote compartilhado, sem rede).
2. **Relé.** Serviço sem estado: sala, autenticação do Mac por Ed25519 com separação de domínio, token de
   aparelho, limites, métricas agregadas sem IP. Teste de carga e medição de custo (meta da seção 5).
3. **Lado do Mac.** Cliente de saída com reconexão, aparelhos pareados, psk por aparelho, escopo por lista de
   rotas com testes de negação, verificação da asserção WebAuthn por aprovação, rastro, revogação.
4. **PWA do celular** (passa pela @designer antes), em origem própria: leitor de QR, código de conferência,
   **registro da passkey e asserção por aprovação**, estados "Mac offline" e "Ponte fora do ar", rascunho.
   Build reproduzível e hashes publicados.
5. **Pareamento por QR** (#481) ligado a este protocolo, com queima na primeira tentativa e uma pareação
   pendente por QR.
6. **Push** do Mac direto ao serviço do navegador, com texto genérico e chaves no cofre.
7. **Plano e cobrança** (#303): ativar a Ponte no plano Pessoal e os limites de conta.
8. **Revisão de segurança e teste de invasão do relé e da PWA** antes de abrir ao público, incluindo o
   cenário "quem serve a PWA troca o `sw.js`", para provar que a passkey barra a aprovação silenciosa.

## Consequências

- O celular chega ao Mac sem rede própria, sem porta aberta e sem app, e o relé não lê nada.
- **Quem serve a PWA é confiável para o código, em todo carregamento.** Isso não some com cifra nem com
  service worker. Fica limitado pela origem separada do relé, pela passkey em cada aprovação e pelo escopo
  estreito. Quem quer garantia forte usa o Tailscale ou um app nativo.
- Passamos a operar dois serviços no ar (relé e PWA): disponibilidade, abuso, custo. Em troca, eles não têm
  dado de cliente para vazar.
- Se o Enrick mudar a decisão (por exemplo, só Tailscale), o Mac não perde nada: a ponte é um caminho a mais.

## Revisão de segurança (@dev6, 11/12)

Pontos levantados e onde ficaram:

1. Service worker não fixa versão: seções 4, 8 e Consequências reescritas; PWA em origem própria.
2. Biometria na PWA: passkey no pareamento e asserção WebAuthn por aprovação (3.4).
3. Noise: um protocolo fixo sem negociação, psk por aparelho, sem dado na mensagem 1, QR queima na primeira
   tentativa, Ed25519 e X25519 distintas com separação de domínio, limite do JS registrado (seções 1, 2 e 3.1).
4. Código de conferência de 6 dígitos derivado do `h`, uma pareação pendente por QR, nome marcado como
   informado pelo aparelho (seção 2).
5. Escopo por lista de rotas no servidor, cofre fora por inteiro, testes de negação, sessão morre com o
   Noise (3.3).
6. Política de metadados e token de aparelho no relé (seções 1 e 6); push com chaves no cofre (seção 7).
7. Passos 1, 4 e 8 ampliados.

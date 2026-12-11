# 0040. Ponte hospedada: o celular alcança o broto do Mac sem instalar nada

- Status: proposto (aguarda revisão de segurança do @dev6 e o OK do Enrick)
- Data: 2026-12-11
- Origem: issue #494. Complementa o ADR 0024 (alcance por Tailscale), o pareamento por QR da #481 e o
  modelo de preço do ADR 0034 (#303).

## Contexto

O app de computador roda o servidor só em 127.0.0.1 (ADR 0024). Decisão do Enrick em 11/12: o celular
alcança o broto do Mac pelos **dois** caminhos:

1. **Tailscale** (ADR 0024): serve para quem já usa e aceita instalar o app no celular.
2. **Ponte hospedada** (este ADR): serve para quem não quer instalar nada além de abrir uma página.

O produto promete "nunca mais do que a pessoa" e "segredos nunca passam pelo modelo". A ponte é uma
máquina no meio do caminho, fora do Mac da pessoa. Por isso o desenho parte de uma regra: **a ponte nunca
consegue ler conversa, segredo, token nem a resposta de uma aprovação.** Ela só repassa bytes cifrados.

## Decisão proposta

### 1. Como as duas pontas se ligam

- **Mac → ponte, só saída.** O servidor do Mac abre um WebSocket seguro (`wss`) para a ponte e o mantém.
  Nenhuma porta é aberta em casa, nem no roteador. Se cair, reconecta com espera crescente (1 s até 60 s,
  com variação aleatória).
- **Identidade do Mac na ponte.** Na ativação o Mac gera um par de chaves Ed25519 e registra só a parte
  pública, junto da conta do plano. A ponte devolve um **identificador de sala** aleatório de 128 bits. A
  cada conexão o Mac prova a posse da chave privada (desafio e assinatura).
- **Celular → ponte.** O celular abre uma PWA (página instalável, sem loja de apps) servida pela ponte. A
  PWA conecta no mesmo identificador de sala e a ponte liga os dois lados, repassando quadros cifrados.
- **A ponte não guarda conversa.** Não há fila de mensagens nem armazenamento de conteúdo. Se um dos lados
  estiver fora, o quadro é descartado e o outro lado é avisado de que o par está offline.

### 2. Pareamento por QR (#481)

1. Em Ajustes › Aparelhos, no Mac, a pessoa pede "Parear celular". O Mac mostra um QR com: endereço da
   ponte, identificador de sala, **chave pública estática X25519 do Mac** e um **segredo de pareamento** de
   128 bits, de uso único, válido por 5 minutos.
2. O celular lê o QR com a câmera nativa, abre a PWA, gera o próprio par de chaves X25519 como **chave não
   exportável** (WebCrypto, guardada em IndexedDB) e inicia o aperto de mão.
3. O Mac mostra "Parear 'iPhone de Ana'? Código de conferência: 4821" e o celular mostra o mesmo código.
   **A pessoa confirma no Mac.** Sem essa confirmação o aparelho não entra, mesmo com o QR em mãos.
4. O Mac grava a chave pública do celular como aparelho pareado, com nome, data e permissões.

O segredo do QR vale uma vez: quem fotografar o QR depois não entra. O código de conferência cobre quem
conseguir ver o QR durante os 5 minutos.

### 3. Cifragem ponta a ponta

- **Protocolo:** Noise (`Noise_IKpsk2_25519_ChaChaPoly_BLAKE2s`) entre celular e Mac. No primeiro pareamento
  o `psk` é o segredo do QR. Nas conexões seguintes o celular já é conhecido e entra com `IK` pela chave
  estática gravada. Há chaves efêmeras por sessão, então há **sigilo adiante**: vazar uma chave hoje não abre
  a conversa de ontem.
- **O que a ponte vê:** identificador de sala, IPs de cada lado, horários, tamanho e ritmo dos quadros. Os
  quadros são preenchidos até múltiplos de 256 bytes para esconder o tamanho exato. **Não vê:** texto de
  conversa, nomes de agente, segredos, tokens, a decisão de uma aprovação, nem o conteúdo das notificações.
- **Contrato com o servidor local.** O Mac desfaz a cifra e entrega o pedido à API local como uma sessão de
  aparelho (`escopo: celular`). Nenhuma rota nova de dados: reaproveita as rotas e a checagem de acesso que
  já existem, inclusive `POST /aprovacoes/:id` com `onde: 'celular'`.
- **Escopo inicial do aparelho:** ler conversas, enviar mensagem, ver e decidir aprovações. **Fora:** ler ou
  criar item do cofre, executar comando, mexer em permissões, convidar pessoas. Quem quiser mais libera por
  aparelho, no Mac, e fica no rastro.
- **Segredos:** nunca atravessam a ponte. Nenhuma tela do celular mostra valor de segredo; o cofre só mostra
  "existe" e "quando foi usado".
- **Anti-repetição:** cada quadro tem contador (nonce) do Noise; quadro repetido ou fora de ordem é descartado.

### 4. Modelo de ameaça

| Ameaça | Resposta |
| --- | --- |
| Ponte curiosa ou invadida lê o tráfego | Só vê bytes cifrados e metadados (seção 3). |
| Ponte invadida liga um celular falso | O Mac só aceita chaves pareadas e confirmadas por ele. Sem a chave privada do aparelho, o Noise falha. |
| Ponte invadida altera ou repete quadros | O AEAD rejeita alteração; o contador rejeita repetição. |
| Ponte invadida serve uma PWA maliciosa e rouba as chaves do celular | **Risco principal, que a cifra não elimina**, pois quem serve o código controla o código. Mitigações: PWA só de arquivos estáticos, com hash publicado e build reproduzível; service worker fixa a versão; o Mac **assina o manifesto de cada versão** e o celular só troca de versão se a assinatura do Mac conferir (quem aprova a atualização é o Mac, não a ponte); escopo estreito limita o estrago. Risco residual: o **primeiro** carregamento da PWA, antes de haver versão fixada, confia na ponte. |
| QR fotografado | Uso único, 5 minutos e confirmação com código no Mac. |
| Celular perdido | Revogação (seção 6) corta na hora; a chave não sai do WebCrypto; a PWA pede biometria ou PIN do sistema para abrir. |
| Mac exposto por porta aberta | Não há porta aberta; só saída. |
| Negação de serviço na ponte | Limite de conexões e de taxa por sala e por IP. O broto segue funcionando local e por Tailscale. |
| Vazamento de metadados | Reconhecido: a ponte sabe que a conta existe, quando conecta e quanto trafega. Não há conteúdo. Política: guardar só contadores agregados, por no máximo 30 dias. |
| Sequestro da conta da ponte | A conta só gerencia plano e sala. Sem a chave pareada ninguém abre sessão com o Mac. |

### 5. Quem hospeda, custo e limites

- **Quem hospeda:** o broto.chat, num servidor pequeno e sem estado (relé de WebSocket e arquivos da PWA).
  O relé não toca em dado de conversa. O código do relé e o da PWA são abertos, o que permite **auditar** e,
  a quem quiser, **hospedar a própria ponte**.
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
  ponta, o rastro e a revogação valem para qualquer pessoa que use a Ponte.
- **Premissa não medida:** não há evidência de disposição a pagar pela Ponte (ver "Demanda e premissas" do 0034).

### 6. Rastro e revogação

- **Rastro** (no Mac, sem conteúdo): `ponte.ativada`, `ponte.aparelho_pareado`, `ponte.aparelho_recusado`,
  `ponte.aparelho_revogado`, `ponte.sessao_aberta` e `ponte.sessao_encerrada` (aparelho, hora, IP visto pela
  ponte). A aprovação decidida já leva `onde: 'celular'` e passa a levar o id do aparelho.
- **Revogar:** em Ajustes › Aparelhos, "Remover este aparelho". O Mac apaga a chave pública do celular e
  derruba a sessão na hora; o próximo aperto de mão falha. Também dá para revogar pelo celular ("Sair deste
  aparelho") e, se o Mac estiver inacessível, pela conta da ponte, que **corta a sala** (só disponibilidade:
  para voltar, o Mac reativa e pareia de novo). Sair da Ponte apaga sala, chaves registradas e contadores,
  no servidor e no Mac.
- **Rotação:** o celular renova a chave estática a cada 90 dias, com sessão aberta e confirmada pelo Mac.

### 7. Quando a ponte cai

- **Estado e dados ficam no Mac**; a ponte não guarda nada que se perca.
- Mac: segue funcionando por inteiro, local e por Tailscale. Reconecta sozinho quando a ponte volta e mostra
  "Ponte fora do ar" em Ajustes › Aparelhos.
- Celular: mostra "Não alcancei seu Mac" e tenta de novo. Quadros em voo se perdem; a mensagem digitada fica
  como rascunho na PWA e **só é enviada depois de reconectar**, nunca em silêncio.
- **Aprovações não somem nem aprovam sozinhas.** Um pedido pendente continua pendente no Mac até a pessoa
  decidir ou ele vencer. Não existe aprovação automática por falta de conexão.
- **Notificações:** a PWA registra a inscrição de push no pareamento (já dentro do canal cifrado) e o **Mac
  envia o push direto ao serviço do navegador**, com texto genérico ("há um pedido esperando"), cifrado como
  manda o padrão de Web Push. A ponte não participa. No iPhone, push de PWA exige a página adicionada à Tela
  de Início (conferir a versão mínima do iOS na implementação).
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
- **WebRTC direto (P2P), com a ponte só na sinalização.** É a evolução natural. Fica como **otimização
  futura**: soma complexidade (NAT, TURN, tráfego quando o P2P falha) e o relé cifrado já cobre o caso.

## Passos de implementação

Cada passo vira uma issue depois do OK do Enrick. Os passos 1 a 3 e 8 pedem revisão de segurança do @dev6.

1. **Protocolo e biblioteca.** Aperto de mão Noise, quadros, contador, preenchimento, com vetores de teste e
   testes de adulteração e repetição (pacote compartilhado, sem rede).
2. **Relé.** Serviço sem estado: sala, autenticação do Mac por Ed25519, limites, métricas agregadas. Teste de
   carga e medição de custo (meta da seção 5).
3. **Lado do Mac.** Cliente de saída com reconexão, aparelhos pareados, escopo por aparelho, rastro, revogação.
4. **PWA do celular** (passa pela @designer antes): leitor de QR, código de conferência, estados "Mac offline"
   e "Ponte fora do ar", rascunho, bloqueio por biometria ou PIN. Build reproduzível e manifesto assinado pelo Mac.
5. **Pareamento por QR** (#481) ligado a este protocolo.
6. **Push** do Mac direto ao serviço do navegador, com texto genérico.
7. **Plano e cobrança** (#303): ativar a Ponte no plano Pessoal e os limites de conta.
8. **Revisão de segurança e teste de invasão do relé e da PWA** antes de abrir ao público.

## Consequências

- O celular chega ao Mac sem rede própria, sem porta aberta e sem app, e a ponte não lê nada.
- A confiança no **código da PWA servido pela ponte** passa a fazer parte do modelo. É o ponto mais fraco e
  está descrito, com mitigação por manifesto assinado pelo Mac e código aberto.
- Passamos a operar um serviço no ar (disponibilidade, abuso, custo). Em troca, ele não tem dado de cliente
  para vazar.
- Se o Enrick mudar a decisão (por exemplo, só Tailscale), o Mac não perde nada: a ponte é um caminho a mais.

## Pontos para a revisão de segurança (@dev6)

- Noise IKpsk2 e o uso do segredo do QR como `psk`.
- Confirmação do pareamento no Mac e o código de conferência.
- Atualização da PWA por manifesto assinado pelo Mac e o risco do primeiro carregamento.
- Escopo inicial do aparelho e o que fica fora.
- Metadados que a ponte retém e por quanto tempo.

# 0037. GitHub App do servidor: fluxo manifest, permissões mínimas e segredos no cofre

- Status: proposto
- Data: 2026-12-11

## Contexto

Os agentes precisam agir no GitHub da pessoa (branch, commit, pull request, comentário) sem usar a conta
pessoal nem um token de longa duração colado à mão (#432, #433). Um token pessoal dá acesso a tudo que a
pessoa vê e não deixa rastro separado do que ela mesma fez.

Nota: o número 0026 já pertence ao ADR da identidade visual, por isso este é o 0037.

## Decisão

- **O servidor cria um GitHub App próprio pelo fluxo manifest** (documentação oficial do GitHub, "Creating a
  GitHub App from a manifest"). A pessoa clica em "Conectar GitHub", o servidor monta o manifest, o GitHub
  pede a confirmação e devolve um código temporário que o servidor troca pelas credenciais do app. O app
  nasce na conta ou na org escolhida e é instalado só nos repositórios que a pessoa marcar.
- **Token de instalação de curta duração.** O servidor assina um JWT (RS256, até 10 min) com a chave privada
  do app e troca por um token de instalação (cerca de 1 h). O token vive só em memória, nunca em disco,
  log ou conversa com o modelo. Se vazar, expira sozinho.
- **Os agentes agem em nome do app.** Branch, commit, PR e comentário aparecem como o app. Todo commit leva
  apenas `Co-authored-by: Claude Sonnet 5.5 <noreply@anthropic.com>`, nunca nome ou e-mail de agente.
- **Permissões mínimas** (todas as outras ficam sem acesso):

  | Permissão | Nível | Por quê |
  |---|---|---|
  | metadata | leitura | obrigatória do GitHub; lista repositórios |
  | contents | escrita | criar branch e commit |
  | pull_requests | escrita | abrir e comentar PR |
  | issues | escrita | criar e comentar issue |

  Fora do escopo, de propósito: administração, workflows, actions, segredos, membros da org e webhooks de
  repositório. Mudar a lista exige ADR novo ou emenda deste. Sem merge automático: o merge continua humano
  ou do QA, com a proteção da branch `main` do repositório.
- **Segredos só no cofre (ADR 0011).** Chave privada (PEM), segredo do webhook, `client secret` e o código
  do manifest ficam cifrados no cofre. Nunca em repositório, `.env`, log, resposta de API, tela ou contexto
  do modelo. O segredo do webhook é conferido por HMAC SHA-256 em tempo constante em cada entrega; entrega
  sem assinatura válida recebe 401 e é descartada. O código do manifest é de uso único e expira em 1 h; o
  parâmetro `state` é aleatório, de uso único e atrelado à sessão da pessoa (anti CSRF).
- **Auditoria.** Ficam no rastro: app criado, instalação adicionada ou removida, token de instalação emitido
  (sem o valor), cada ação do agente (repositório, tipo, número do PR ou da issue, agente que pediu),
  webhook recusado e credencial girada ou apagada. Nunca o valor de um segredo.
- **Desligar e girar.** A pessoa pode desconectar (apaga as credenciais do cofre e pede ao GitHub a remoção
  da instalação) e girar a chave privada. Só o dono do servidor conecta.
- **Exige URL pública.** O GitHub precisa chamar o servidor (redirecionamento do manifest e webhook), então
  `PUBLIC_URL` precisa ser um endereço https alcançável. Com `localhost` ou endereço privado, o botão fica
  desativado e explica o motivo.
- **Fallback sem URL pública.** Conta de IA e agentes seguem funcionando. A pessoa pode criar o app à mão e
  colar o ID e a chave privada no cofre (sem webhook; o servidor consulta em vez de receber). Mais simples
  ainda, o conector MCP e a ponte do Claude Code (ADR 0025) usam o `gh` da própria máquina.

## Consequências

- O que o agente fez no GitHub é rastreável e separado da pessoa; revogar é desinstalar o app.
- A chave privada é o ativo mais sensível: quem a tem age em todos os repositórios instalados. Por isso só
  cofre, sem exibição e com giro.
- Servidor sem URL pública perde o fluxo automático e ganha mais passos manuais.
- A PR de código (#435) passa por revisão de segurança antes do merge: state, assinatura do webhook,
  ausência de segredo em log e escopo das permissões.

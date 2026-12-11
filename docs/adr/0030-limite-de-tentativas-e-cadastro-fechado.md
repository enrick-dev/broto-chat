# 0030. Limite de tentativas e cadastro fechado

- Status: proposto
- Data: 2026-12-10

## Contexto

Com o alcance pela internet (Tailscale funnel, ADR 0025), o servidor deixa de ser só da máquina da
pessoa. Hoje `/api/conta/entrar` e `/api/conta/cadastro` aceitam qualquer número de tentativas, e
qualquer um que alcance o endereço cria conta e workspace. Isso abre força bruta na senha e no
código TOTP, enumeração de e-mails e cadastro de estranhos no servidor de alguém.

(O número 0026 está reservado à identidade visual e o 0027 já é da ponte MCP; este é o 0030.)

## Decisão

**Limite de tentativas** (por e-mail e por endereço de origem, na memória do processo).
- Entrar: 5 falhas seguidas em 15 minutos bloqueiam aquele e-mail por 15 minutos. Acertar zera.
  O bloqueio vale também para o código TOTP errado.
- Por origem: 30 falhas em 15 minutos bloqueiam o endereço. Atrás de proxy, só se confia no
  cabeçalho de origem quando `TRUST_PROXY` estiver ligado (env em `packages/config`).
- A resposta de bloqueio é 429 com `Retry-After`, igual para e-mail que existe e que não existe,
  e a mensagem de "e-mail ou senha não conferem" continua a mesma nos dois casos.
- Bloqueios e falhas viram evento na trilha (`conta.bloqueada`), sem a senha nem o código.
- Cadastro e conector `brt_` seguem a mesma regra por origem.

**Cadastro fechado.**
- A primeira conta do servidor cria o workspace. Depois dela o cadastro sem convite fica
  **fechado por padrão**; só entra quem tem convite válido (`convite`), SSO ou SCIM.
- Uma opção do dono, em Ajustes › Workspace, abre o cadastro de novo (`cadastroAberto`). Mudar
  a opção fica na trilha.
- Servidor só local (sem PUBLIC_URL) mantém o comportamento de hoje, para não quebrar o primeiro uso.

## Consequências

- Reduz força bruta e cadastro de estranhos quando o broto fica exposto na internet.
- O contador na memória some ao reiniciar; é aceitável para um processo local. Um banco de
  tentativas só se o servidor virar multi-instância (novo ADR).
- Quem erra a senha 5 vezes espera 15 minutos; a tela mostra quanto falta.
- Implementação e testes (bloqueio, zera ao acertar, 429 igual para e-mail inexistente, cadastro
  sem convite recusado, com convite aceito) ficam em issue para @dev1 (servidor) e @dev2 (telas).

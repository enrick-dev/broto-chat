# 0026. Limite de tentativas contra força bruta

- Status: aceito
- Data: 2026-12-10

## Contexto

Com o servidor aberto pela internet (tailscale funnel, VPS), nenhuma rota limitava tentativas:
senha e código TOTP (6 dígitos) no login, cadastro, SCIM, gatilho, conector MCP e convite eram
alvos de força bruta, e o hash de senha de DoS por CPU (issue #36, achado da revisão #29).

## Decisão

- **Limitador em memória, janela deslizante, só de falhas** (`apps/server/src/limite.ts`). Passou
  do máximo: 429 com `Retry-After`. Local primeiro: sem Redis nem banco; reiniciar o servidor
  zera os contadores (aceito).
- **Login:** limite por IP e por e-mail. **TOTP:** bloqueio crescente por conta (30 s a partir da
  5ª falha seguida, dobrando até 1 h), independente do IP; acertar zera.
- **Rotas por segredo no endereço** (`/scim`, `/api/gatilho`, `/api/mcp`, `/api/convite`): 401, 403
  e 404 contam como falha por IP, com limite 3 vezes maior. **Cadastro:** cada pedido conta.
- **IP real:** `X-Forwarded-For` (último valor, o do nosso proxy) só vale com `TRUST_PROXY=true`;
  senão o IP é o da conexão. Assim ninguém forja o cabeçalho para fugir do limite.
- Configuração só em `packages/config`: `TRUST_PROXY`, `LIMITE_TENTATIVAS` (10) e
  `LIMITE_JANELA_S` (900).

## Consequências

Quem erra a senha de outra pessoa 10 vezes a bloqueia por até 15 min (troca-se segurança por
disponibilidade; o IP do atacante é bloqueado antes na maioria dos casos). Com vários servidores
seria preciso um contador compartilhado, o que hoje não existe.

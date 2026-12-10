# 0007. Conexões com apps pelo MCP

- Status: aceito
- Data: 2026-12-09

## Contexto

Os agentes só tinham o próprio computador, a internet e as chaves de provedor. Os concorrentes
ligam Slack, Gmail, GitHub e outros. Escrever uma integração por app não escala; GitHub, Slack,
Notion, Linear, Atlassian, Asana, Sentry e outros já publicam servidores MCP oficiais.

## Decisão

- **Um cliente MCP no motor** (`packages/motor/src/apps.ts`), com o SDK oficial
  `@modelcontextprotocol/sdk`: HTTP (Streamable HTTP, ou SSE quando o endereço termina em `/sse`)
  e stdio (um comando que roda na máquina do broto).
- **Três jeitos de entrar:** aberto, token (vai no cabeçalho `Authorization`) e OAuth 2.1 com PKCE
  e registro automático do cliente. Para servidores sem registro automático (Asana), a pessoa cola
  client ID e secret. Tokens, verificador PKCE e credenciais ficam cifrados em `segredos`.
- **Ferramentas dos apps viram ferramentas dos agentes** com o nome `slug__ferramenta`, por
  agente e por conexão em `acessos["app:<id>"]` (`nenhum`, `ler`, `escrever`). O risco vem das
  anotações do servidor: só leitura é baixo, destrutiva é alto, o resto é médio. Com a regra
  padrão, tudo o que muda algo num app pede aprovação.
- **Catálogo** em `@broto/tipos` com os servidores oficiais conferidos em dez/2026 e dois locais
  de referência (Playwright e pasta do computador). Qualquer outro servidor MCP entra como "MCP
  próprio".
- A volta do OAuth é `GET /api/oauth/retorno`, pública, achada pelo `state`; por isso o
  `PUBLIC_URL` precisa ser o endereço que o navegador usa.
- Clientes ficam abertos e são reaproveitados (remotos por 10 minutos, locais por 1 hora); a lista
  de ferramentas fica guardada na conexão, para o agente não esperar a rede a cada pedido.

## Consequências

Conexões stdio rodam comandos com as permissões do processo do broto: só donos e admins criam
conexões. Uma conexão que falha fica com estado "erro" e mensagem, sem derrubar o agente. Os
testes usam um servidor MCP em memória e um por stdio; nenhum teste fala com a rede, então o OAuth
contra servidores reais é conferido à mão.

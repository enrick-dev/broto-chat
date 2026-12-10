# 0025. Conector MCP da pessoa e ponte do Claude Code

- Status: aceito
- Data: 2026-12-10

## Contexto

Dois problemas apareceram testando o broto com o Claude.

- Um agente com cérebro Claude Code (o CLI local) só via as ferramentas do próprio CLI e os MCPs
  pessoais de quem roda o app. As ferramentas do broto (gestão do time, tarefas, conversas, cofre,
  computador) não chegavam até ele. Por isso o agente principal dizia que criar agentes "não está
  ligado".
- A pessoa queria ligar o próprio Claude ao broto para operar e testar o app pela conversa, sem
  abrir a tela.

## Decisão

**Ponte por execução** (`/api/mcp/ponte`).
- Quando o cérebro do agente é `claude-code`, o motor gera um token aleatório de 24 bytes só para
  aquela execução. O token passa ao CLI por `--mcp-config` (um servidor http `broto` com
  `Authorization: Bearer`) e `--allowedTools mcp__broto`.
- A ponte expõe as ferramentas que o agente já tem, menos os grupos arquivos e comandos, que o
  Claude Code faz sozinho na pasta do agente.
- Cada chamada passa pela mesma autonomia, aprovação e auditoria de qualquer agente. O
  `MCP_TOOL_TIMEOUT` alto deixa a chamada esperar uma aprovação.
- O token só existe na memória do processo e é apagado quando a execução termina.

**Conector da pessoa** (`/api/mcp/pessoa` e `/api/mcp/pessoa/<token>`).
- Em Ajustes › Conectar ao Claude, a pessoa gera um token pessoal `brt_`, guardado só como hash.
  A tela mostra o endereço e o comando `claude mcp add --transport http broto <endereço>`.
- O servidor responde JSON-RPC do MCP (initialize, ping, tools/list, tools/call) e chama a
  própria API com a sessão dessa pessoa. Ferramentas: `ver_workspaces`, `ver_time`, `conversar`
  (manda a mensagem e espera a resposta), `ler_conversa`, `decidir_aprovacao`, `decidir_proposta`
  e `historico_de_mudancas`.
- O conector nunca faz mais do que a pessoa faria na tela: as permissões e o escopo são os dela.
- `/.well-known/*` responde 404 em JSON, para clientes que procuram OAuth seguirem com o token.

## Consequências

- Um agente com Claude Code faz gestão do time, tarefas e computador como os outros, com o mesmo
  controle.
- Um Claude de fora (inclusive um agente de testes) opera o broto pela conversa, com as
  permissões de quem gerou o token. O token não vence sozinho; apagá-lo na conta corta o acesso.
- O token `brt_` no fim do endereço vai em texto claro se o endereço for HTTP. Fora da máquina
  local, use só HTTPS (Tailscale serve ou funnel, ou um domínio). A tela avisa quando o endereço é
  `localhost`, que o Claude na nuvem não alcança.

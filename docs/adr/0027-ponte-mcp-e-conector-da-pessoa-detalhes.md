# 0027. Ponte MCP e conector da pessoa: limites, token e riscos

- Status: aceito
- Detalha: [ADR 0025](0025-conector-mcp-da-pessoa-e-ponte-do-claude-code.md) (não o substitui)
- Data: 2026-12-10

## Contexto

Duas portas MCP (HTTP, JSON-RPC, sem fluxo SSE) expõem as ferramentas do broto.chat a programas
de fora. Ambas dão poder real (criar agentes, mexer no cofre, mandar trabalho a colegas) e nasceram
sem registro de decisão:

- O Claude Code, quando é o cérebro de um agente ([ADR 0004](0004-provedores-de-ia.md) e seguintes),
  roda como programa próprio e precisa chamar as ferramentas do broto.
- A pessoa quer usar o broto.chat de dentro do claude.ai, que só aceita um endereço de conector e
  não deixa pôr cabeçalho.

## Decisão

### A ponte da execução: `/api/mcp/ponte`

- **Um token por execução.** Quando uma execução de agente com `claude-code` começa, o motor
  sorteia 24 bytes aleatórios (base64url), guarda numa tabela em memória (token → ferramentas
  daquela execução) e entrega ao programa em `Authorization: Bearer`. O token vale só enquanto a
  execução vive: é apagado no `finally` do motor, com sucesso, falha ou cancelamento. Depois
  disso a ponte responde 401. Não vai ao banco nem a logs e não sobrevive a reinício do servidor.
- **Grupos fora da ponte.** As ferramentas dos grupos `arquivos` e `comandos` não são listadas
  nem chamáveis pela ponte (a chamada devolve "Você não tem a ferramenta X"). O Claude Code já faz
  isso na pasta do agente com as ferramentas dele, e expor outra via de comando ou de arquivo
  abriria um caminho paralelo que escapa das regras dele.
- **Mesma autonomia e mesma aprovação.** Cada chamada pela ponte passa pelo mesmo `decide` do
  [ADR 0014](0014-autonomia-em-camadas.md): negar devolve erro sem contorno; perguntar cria a
  aprovação, avisa a pessoa e a chamada só volta quando alguém decide (até 30 minutos; sem decisão
  é erro); o modo automático passa pelo verificador. O resultado entra no registro de efeitos do
  [ADR 0021](0021-efeitos-avaliador-curadoria-e-traco.md). A ponte não é atalho de permissão.
- **Endereço interno.** O programa chega por `ENDERECO_INTERNO` ou `http://localhost:PORT`. O
  tráfego fica na máquina do servidor.

### O conector da pessoa: `/api/mcp/pessoa[/<token>]`

- **Token `brt_`.** É o token pessoal que a pessoa cria em Sua conta (o mesmo do CLI e de
  scripts): `brt_` + 24 bytes aleatórios. O servidor guarda só o hash (`hashDoToken`), como nas
  sessões. O token não vence sozinho e vale até a pessoa apagá-lo, que é como se corta o acesso.
- **Onde vai.** No cabeçalho `Authorization: Bearer` ou, para o claude.ai, no fim do endereço
  (`/api/mcp/pessoa/<token>`). O formato `brt_[\w-]+` é conferido antes de qualquer consulta.
- **Permissões da pessoa.** Cada ferramenta chama a própria API do servidor com o mesmo token,
  então vale exatamente o que a pessoa pode (papéis, escopo de visão do
  [ADR 0016](0016-escala-de-empresa-visibilidade-e-sso.md) e [ADR 0019](0019-scim-saml-e-escopo-completo.md),
  aprovações). O conector nunca ganha um caminho de serviço com mais poder.
- **Sem OAuth: `/.well-known/*` devolve 404 em JSON.** Quem procura a descoberta de OAuth recebe
  404, e não a página do app (que seria 200 com HTML e confundiria o cliente).
- **Token inválido:** 401 com erro JSON-RPC `-32001`. GET devolve 405 e DELETE 200.

## Riscos aceitos

- **Chave no endereço.** O token no caminho pode aparecer em histórico, logs de proxy e
  referências. Mitigação: é revogável, vale só o que a pessoa pode, e o endereço de ponta a ponta
  é do claude.ai. Logs de acesso do servidor não devem registrar o caminho de `/api/mcp/pessoa/`.
- **HTTP sem TLS.** O servidor local escuta em `http://127.0.0.1`. A ponte da execução fica na
  mesma máquina, onde o risco é igual ao de qualquer processo local. Já o conector da pessoa, se
  exposto por `http://` fora do localhost, manda o token em claro. Para alcance de fora, usar
  HTTPS ([ADR 0024](0024-app-de-computador-modos-e-este-computador.md): `tailscale serve` ou
  túnel com TLS) e `PUBLIC_URL` com `https://`. A tela do conector deve mostrar o aviso quando o
  endereço público não for HTTPS.
- **Token vazado da ponte.** Só serve enquanto a execução roda e dá só o que o agente poderia
  fazer, sob as mesmas aprovações.

## Consequências

- Mudar o que a ponte expõe (grupos) ou a vida do token exige ADR novo que substitua este.
- Testes de `apps/server/src/mcp.test.ts` cobrem o protocolo; faltam testes de que a ponte nega
  `arquivos` e `comandos` e de que o token some após a execução (a abrir como issue).

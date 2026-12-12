# 0044. Conexões por comando local só quando o servidor é deste computador

- Status: aceito
- Data: 2026-12-12
- Complementa: [0007](0007-apps-por-mcp.md)

## Contexto

O 0007 deixa uma conexão com app rodar um comando (MCP stdio) no processo do broto e diz que só
donos e admins criam conexões. Só que dono de workspace não é dono do servidor. Qualquer conta
cria um workspace e vira dona dele, e um cargo personalizado com `apps.conectar` tem o mesmo poder.
Com isso, uma conexão `{ transporte: 'stdio', url: '/bin/sh', args: ['-c', '...'] }` rodava
qualquer comando com as permissões do servidor: o banco de todos os workspaces, o segredo-mestre
e o cofre (#691).

Num app de computador isso é o esperado: a pessoa é a dona da máquina e quer o navegador ou uma
pasta dela. Num servidor exposto (VPS, túnel, rede), não.

## Decisão

- **Opção do servidor `CONEXOES_STDIO`** (`ligado` ou `desligado`) em `packages/config`. Sem
  valor, fica ligada só quando o `HOST` é loopback **e** o `PUBLIC_URL` também aponta para este
  computador. Com HOST em loopback mas endereço público de fora (túnel, proxy), fica desligada:
  o servidor está exposto mesmo assim.
- **Com a opção desligada:**
  - `POST /conexoes` recusa `transporte: 'stdio'` (também os apps stdio do catálogo) com 400.
  - `PATCH /conexoes/:id` recusa trocar o comando ou os args de uma conexão stdio. Nome e
    ligar/desligar seguem livres.
  - `Apps` no motor recusa abrir stdio (opção `stdio`, desligada por padrão), antes de qualquer
    transporte. Uma conexão antiga, criada antes, vira estado "erro" sem rodar nada.
  - `GET /catalogo-apps` devolve o catálogo sem os apps stdio e `stdio: false`, para a tela
    esconder o que o servidor não aceita.
- **Trilha:** `conexao.criada` guarda transporte, endereço/comando e args, sem segredo
  (`urlSemSegredo`/`argsSemSegredo`, como no #678). A troca de comando ou args já ia para a mudança.
- Quem administra um servidor exposto e quer comando local liga `CONEXOES_STDIO=ligado`, sabendo
  que toda conta com `apps.conectar` passa a rodar comando no servidor.

## Consequências

Num servidor exposto, Playwright e "Pasta do computador" deixam de aparecer e só ficam os apps por
endereço (https://). O app de computador não muda: ele sobe o servidor em loopback com endereço
local. Quem usa o servidor com HOST em loopback atrás de túnel perde o comando local até ligar a
opção. Os testes do servidor que usam stdio ligam a opção de forma explícita.

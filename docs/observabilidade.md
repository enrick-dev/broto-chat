# Observabilidade do servidor

Para quem roda o broto.chat em servidor. Tudo local: nada sai da máquina.

## Logs

Variáveis (só em `packages/config`):

- `LOG_FORMATO`: `texto` (padrão) ou `json`. Em servidor, use `json`: uma linha por evento.
- `LOG_NIVEL`: `debug`, `info` (padrão), `warn` ou `error`.

Cada pedido gera uma linha ao terminar, com `ts`, `nivel`, `msg: "pedido"`, `id`, `metodo`, `caminho`, `status` e `ms`. Resposta 5xx é `error`, 4xx é `warn`, o resto é `info`. `/api/health` e `/api/metricas` não entram no log.

```json
{"ts":"2026-12-11T16:00:00.000Z","nivel":"warn","msg":"pedido","id":"3f1c…","metodo":"GET","caminho":"/api/nada","status":404,"ms":2}
```

O `id` também volta no cabeçalho `X-Request-Id`. Se o pedido já trouxer um `X-Request-Id` válido (8 a 64 letras, números, `.`, `_` ou `-`), ele é mantido; assim dá para seguir um pedido pelo proxy até aqui.

Sem segredo no log:

- Campos chamados senha, token, secret, authorization, cookie ou api_key saem como `[oculto]`.
- Texto que parece segredo (`brt_…`, `Bearer …`, `chave=valor`, endereço com usuário e senha, chaves de provedores) é trocado por `[oculto]`.
- O caminho esconde o token de `/api/gatilho/`, `/api/convite/` e `/api/mcp/`. A query string nunca é registrada.

## Métricas

`GET /api/metricas`, em texto do Prometheus. Fica fechada até você definir `METRICAS_TOKEN` (mínimo 32 caracteres) e exige `Authorization: Bearer <token>`. Sem token ou com token errado: 401.

```sh
curl -H "Authorization: Bearer $METRICAS_TOKEN" http://localhost:3000/api/metricas
```

Séries:

- `broto_pedidos_total{metodo,rota,status}`: pedidos por rota (o padrão, como `/api/w/:ws/...`) e classe de status (`2xx`, `4xx`, `5xx`).
- `broto_pedidos_duracao_ms_total{metodo,rota,status}`: soma da duração. Divida pelo total para a média.
- `broto_ativo_segundos`: tempo desde que o servidor subiu.

Os contadores ficam na memória e zeram quando o servidor reinicia.

## Relatório de erros

O servidor guarda na memória os erros recentes, separados por workspace: até 100 por workspace, com os repetidos somados (`vezes`). Cada dono só vê os erros do próprio workspace. Nada sai sozinho: o relatório só existe quando o dono baixa.

- Erro 5xx de uma rota de workspace (`/api/w/<workspace>/…`) entra como `origem: "servidor"`, com o método e a rota (o padrão, sem token). Erro 5xx fora de um workspace vai só para o log.
- O app web conta um erro seu em `POST /api/w/<workspace>/erros` (precisa de sessão e de ser do workspace), com `tipo`, `mensagem`, `pilha` e `onde` (a tela). Entra como `origem: "web"`. Cada conta manda no máximo 30 por minuto; passou disso, recebe 429.
- Promessa rejeitada sem tratamento vai para o log e o servidor segue. Ela não pertence a nenhum workspace, então não entra no relatório de ninguém.
- Exceção síncrona fora de tudo vai para o log e derruba o servidor, como antes, porque o estado pode ter ficado quebrado. Quem cuida do serviço (systemd, Docker) sobe de novo.

Antes de guardar, cada texto passa pela mesma limpeza do log e também troca e-mails por `[e-mail]`, o nome de usuário de caminhos (`/Users/…`, `/home/…`, `C:\Users\…`) por `[pessoa]` e o que estiver entre aspas por `[texto]` (fica só o que parece nome de código, como `'nome'`), para não levar conteúdo de mensagem.

Para baixar, o dono do workspace abre:

```sh
curl -b "<cookie da sessão>" -o relatorio.json http://localhost:3000/api/w/<workspace>/erros/relatorio
```

O arquivo traz versão, sistema (`so`, `arquitetura`) e os erros do workspace, do mais recente ao mais antigo. A pessoa decide se manda para alguém. Os erros zeram quando o servidor reinicia.

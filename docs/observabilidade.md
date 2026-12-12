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

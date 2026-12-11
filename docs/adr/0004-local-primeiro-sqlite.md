# 0004. Local primeiro: SQLite no lugar do Postgres

- Status: aceito (substitui a linha "Banco" do 0002)
- Data: 2026-12-09

## Contexto

O broto.chat roda primeiro na máquina de quem usa, como o Gerenciador Local: um processo, uma pasta de
dados, sem Docker nem serviço externo. Uma das referências exige Postgres com pgvector, o que torna o
primeiro uso pesado.

## Decisão

- Banco: **SQLite** pelo `bun:sqlite`, num arquivo em `DATA_DIR/broto.db`, com WAL ligado.
- Migrações em SQL puro, numeradas, aplicadas na subida (`packages/db`).
- Cada agente tem uma pasta própria em `DATA_DIR/agentes/<id>`: é o "computador" dele.
- Fila de execuções na própria tabela `execucoes` (sem Redis), com retomada depois de aprovação.
- Tempo real por SSE (`/api/eventos`), mais simples que WebSocket atrás de proxies.
- Postgres fica como adaptador futuro para times grandes; o `docker-compose.yml` continua para isso.

## Consequências

Primeiro uso é `bun install && bun run dev`. Um processo só escreve no banco; para vários
servidores, entra o adaptador Postgres.

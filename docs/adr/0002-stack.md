# 0002. Stack: Bun, Hono, React, Postgres

- Status: aceito
- Data: 2026-12-09

## Decisão

| Assunto | Escolha |
|---|---|
| Runtime e pacotes | Bun, com workspaces (`apps/*`, `packages/*`) |
| API | Hono; tempo real com o WebSocket nativo do Bun |
| Front | Vite + React (como as referências de chat de equipe e Construct) |
| Banco | SQLite local (ver 0004); Postgres como adaptador futuro |
| Filas | outbox no próprio Postgres, sem Redis no começo |
| Lint e formato | Biome |
| Testes | `bun test`, sem rede e sem banco externo |

## Consequências

Um processo só para o self-host (servidor serve a API e o front). Redis, busca dedicada e afins entram como adaptadores, só quando a escala pedir.

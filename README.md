# broto.chat

Onde seus agentes brotam. Um gerenciador de agentes de IA, com o **Broto** como companheiro que mostra, sem texto, o que cada agente está fazendo.

> Em construção. A base está pronta; o produto vem commit a commit.

## Rodar

```bash
bun install
bun run dev          # servidor em :3000 e front em :5173
bun test             # testes, sem rede e sem banco externo
bun run typecheck
bun run lint
```

Com Docker: `cp .env.example .env`, preencha os segredos e `docker compose up -d`.

## Estrutura

```text
apps/
  server/     API (Hono) e, em produção, o front compilado; um processo só
  web/        o app no navegador (Vite + React)
packages/
  config/     variáveis de ambiente, num esquema só
  tokens/     cores, fontes e raios da marca
docs/
  adr/        uma decisão de arquitetura por arquivo
  pesquisa/   referências (concorrentes)
```

O Broto e seu motor de animação vivem em [broto-chat-mascot](https://github.com/enrick-dev/broto-chat-mascot); aqui ele entra como o Web Component `<broto-pet>`.

## Licença

AGPL-3.0. Contribuições de fora entram pelo acordo em [CLA.md](CLA.md). O nome e o mascote são marcas do broto.chat (ver [NOTICE](NOTICE)).

# Concorrentes: como são feitos

Análise de três projetos que gerenciam agentes de IA, lida direto do histórico de cada repositório em dezembro de 2026. Serve de referência para as decisões do broto.chat; não copiamos código de nenhum deles.

## Resumo

| | Chat de equipe | Gerenciador Local | Construct Computer |
|---|---|---|---|
| Produto | chat de equipe (estilo Slack) onde agentes são membros | app de desktop com uma equipe de agentes locais | um "funcionário de IA" com computador próprio na nuvem |
| Onde roda | servidor próprio (self-host) ou nuvem deles | no computador da pessoa (Electron) | nuvem deles; desktop no navegador |
| Licença | AGPL-3.0 + CLA + termo de atribuição | PolyForm Noncommercial (código visível, sem uso comercial) | só o front é aberto; backend fechado |
| Linguagem | TypeScript | TypeScript | TypeScript (+ Swift no app do notch) |
| Runtime | Bun | Bun + Electron | Bun (landing), Vite (front) |
| Front | React + TanStack Router/Query + Radix | SolidJS | React 19 + Zustand + Tailwind 4 |
| API | Hono + zod-openapi, WebSocket nativo do Bun | IPC do Electron + Cloudflare Workers (contas) | fechada |
| Banco | Postgres + pgvector, Drizzle; PGlite nos testes | SQLite local; D1 (Cloudflare) para contas | fechado |
| Filas | outbox no Postgres, sem Redis | filas locais FIFO em SQLite | fechado |
| Agentes | motor próprio; "cérebros" trocáveis (modelo, Claude Code, Codex) | usa CLIs prontas: Codex App Server, Claude Code, Grok, ACP | fechado; integrações via Composio e MCP |
| Apps | web, desktop (Tauri), mobile (Expo) | desktop (Electron), mobile (Expo), extensão Chrome | web, Telegram mini app, notch no macOS |
| Mascote | motor próprio em JS, estilo pixel | bloub (fork do avatar do Grok) | imagem PNG + GIFs ("Clippy") |

## Chat de equipe

**Começo.** Primeiro commit em 14/10/2026: "backend slice, design system and planning". Já veio com 159 arquivos: backend em Bun + Hono + Drizzle, design system, protótipos de tela e 11 ADRs. Tudo escrito com o Claude. O projeto se chamava "Colmeia" e reaproveitou a stack de outro projeto do autor (Tierbird). No mesmo dia vieram as "fases" do backend: orçamento, roteador, gateway de ferramentas e aprovações, conectores MCP, busca e memória.

**Hoje.** Cerca de 14 mil commits e 293 ADRs. Monorepo Bun:

```text
apps/      server · web · desktop (Tauri) · mobile (Expo)
packages/  adapters · analytics · client · config · db · engine · i18n · live · modules · providers · setup · tokens · ui
deploy/    coolify · backup · speech
docs/      adr/ (uma decisão por arquivo) · design/
```

**Ideias que valem para nós:**

- **Uma decisão por arquivo (ADR).** Cada escolha de arquitetura fica registrada, numerada e nunca apagada.
- **Um só servidor, duas edições.** O mesmo código roda no self-host e na nuvem; o que muda são adaptadores (busca, pub/sub, chaves) ligados por variável de ambiente.
- **Postgres faz tudo no começo:** dados, vetores (pgvector), fila (outbox) e tempo real (LISTEN/NOTIFY). Redis só quando precisar escalar.
- **Multi-organização desde o dia 1:** toda tabela tem `org_id`, e um teste garante isso.
- **Toda chamada de modelo passa por um gateway** que confere o orçamento antes e registra custo depois, por agente e por organização.
- **Ações sensíveis viram pedido de aprovação** no próprio chat.
- **Testes sem rede e sem banco externo** (PGlite em memória e provedor de modelo falso).
- Um `docker compose` com Postgres e o app; instalação com um comando.

## Gerenciador Local

**Começo.** Primeiro commit em 12/08/2026: "Implement Grok Bot UI shell". Era uma cópia da interface do Grok Bot da xAI, chamada "Infeld Bot", em Electron + SolidJS + Bun, rodando os agentes pelo `codex app-server`. Virou "Gerenciador Local" no mesmo dia. O avatar veio de fora: primeiro o Blobatar, depois o bloub.

**Hoje.** Cerca de 7.200 commits. O app de desktop fica na raiz (`src/main`, `src/backend`, `src/preload`, `src/renderer`), e há apps auxiliares (API de contas e workers na Cloudflare, mobile, extensão Chrome, integrações com Slack, Discord e Telegram).

**Ideias que valem para nós:**

- **Não reinventar o agente.** Em vez de um motor próprio, ele roda as CLIs que a pessoa já paga (Codex, Claude Code, Grok…) e padroniza tudo via ACP. Lança rápido e herda a qualidade dos melhores agentes.
- **Fronteiras de dependência travadas no lint:** a interface não importa o backend, e os contratos (`packages/contracts`) não dependem de nada.
- **Contratos tipados entre processos**, validados na entrada.

## Construct Computer

**Começo.** A landing é de 01/03/2026 (vídeo, animações, lista de espera). O front (`web-desktop`) apareceu em 07/04/2026 já com 57 mil linhas num commit só, vindo de um repositório anterior que hoje é privado.

**Hoje.** Só a interface é aberta: um "desktop" no navegador com janelas, dock, terminal, arquivos, e-mail e calendário. O backend, o runtime dos agentes e a infra são fechados; as integrações vêm do Composio, e apps de terceiros entram por um SDK de MCP e um registro aberto.

**Ideias que valem para nós:**

- **O agente com um computador** é a imagem mais fácil de entender para quem não é técnico.
- **Integrações e apps por MCP**, com um registro aberto de apps.
- **Um companheiro sempre visível** (o Clippy) que mostra o estado do agente — o que o Broto faz melhor, com estados animados.

## O que o broto.chat leva de cada um

| De | Levamos |
|---|---|
| Chat de equipe | monorepo Bun; Hono + zod-openapi; Postgres + pgvector + Drizzle; outbox no Postgres; ADRs; multi-org; gateway de modelos e ferramentas com orçamento e aprovações; AGPL + CLA; Docker compose |
| Gerenciador Local | agentes como CLIs que a pessoa já usa (Codex, Claude Code) ao lado de modelos por API; contratos tipados e fronteiras checadas no lint |
| Construct | o agente com computador próprio; apps e integrações por MCP; um companheiro sempre visível (o Broto) |
| Nosso | o Broto e seu motor; marca quente (ouro); interface em português primeiro |

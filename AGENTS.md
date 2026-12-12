# Notas para agentes de código

> Nota de renome (10/12/2026, #41): o agente principal do produto, antes chamado Lia, passou a se chamar Seiva, para não confundir com a Lia da equipe de desenvolvimento. O histórico abaixo foi mantido como estava.

Leia antes de mexer. Vale para qualquer agente (Claude Code, Codex, etc.).

## Comandos

`bun install` · `bun run dev` · `bun test` · `bun run typecheck` · `bun run lint`. Antes de concluir: os três últimos passando.

## Regras

- **Português no produto e nos documentos;** nomes de código podem ser em português ou inglês, mas consistentes dentro do pacote.
- **Estilo:** 2 espaços, aspas simples, sem ponto e vírgula (Biome).
- **Variáveis de ambiente só em `packages/config`.** Ninguém lê `process.env` direto.
- **Cores e fontes só de `packages/tokens`.** Ouro nunca é cor de texto sobre fundo claro.
- **Testes sem rede e sem banco externo.**
- **Uma decisão de arquitetura = um ADR** em `docs/adr/`, numerado, nunca apagado (substituído por outro).
- **Commits curtos**, no formato `tipo(escopo): o que mudou` (feat, fix, chore, docs, test, refactor, ci).
- **Componentes próprios em toda tela.** Nada de select, checkbox, rádio, data ou outro controle do navegador com a cara padrão.
- **Texto como o broto escreve:** curto, direto, sem travessão (—), no máximo uma pergunta por vez. Agente tem nome de gente (Lia, Tutu, Max); o cargo vai em "função". Ver `docs/marca-e-escrita.md`.
- **Código nosso.** Concorrentes são referência de experiência, nunca fonte de código ou arquivo. Commits e PRs não citam concorrentes pelo nome.
- **Autoria:** tudo que vai ao GitHub (commits e PRs) leva co-author do Claude, e somente dele (`Co-Authored-By: Claude ...`). Nenhum nome de agente como autor ou co-autor. Não reescrever o histórico antigo.
- **Teste o fluxo, não só os testes:** caminhos em `docs/como-testar.md`. Nunca digite a senha de alguém.

## Fronteiras entre pacotes

Cada app ou pacote só importa o que está na linha dele. O CI confere com `bun scripts/fronteiras.ts`.

| Quem | Pode importar |
| --- | --- |
| `packages/tipos`, `packages/tokens` | nada do repositório |
| `packages/config` | tipos |
| `packages/db` | tipos, config |
| `packages/motor` | tipos, config, db |
| `apps/server` | tipos, config, db, motor, tokens |
| `apps/web` | tipos, tokens (nunca server, db, motor ou config) |
| `apps/desktop`, `apps/maquina` | tipos, config |
| `apps/broto` | maquina, tipos, config |

Pacote nunca importa app. Ler o `package.json` (versão) vale em qualquer lugar. Exceção só com motivo e issue, na lista `EXCECOES` do script.

Dependência nova precisa de licença compatível com a AGPL-3.0 (`bun scripts/licencas.ts`) e de justificativa na issue.

PRs do Dependabot (`.github/dependabot.yml`): toda segunda, um PR agrupado com as minor e patch do `bun.lock` (major fica de fora e sobe à mão, com issue), um com as ações do GitHub e, por mês, o da imagem Docker. Versão nova só entra depois de alguns dias publicada (7 no Bun, 3 nas ações e no Docker); correção de vulnerabilidade não espera. Eles seguem o fluxo de qualquer PR: CI inteira verde (test, typecheck, lint, auditoria e licenças), o QA confere as notas de versão do que subiu e faz o squash. Se quebrar algo, o PR fica fechado e vira issue para o dono da área.

## Onde ler antes

- `docs/produto.md`: princípios, cores por papel, estrutura das telas e o Broto vivo.
- `docs/marca-e-escrita.md`: a marca, o mascote e como o produto escreve.
- `docs/como-testar.md`: do teste automático ao app de computador.
- `docs/adr/`: o porquê de cada decisão.
- `docs/pesquisa/`: concorrentes e agentes sempre ligados.

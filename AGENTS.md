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

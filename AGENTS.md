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

## Onde ler antes

- `docs/produto.md`: princípios, cores por papel, estrutura das telas e o Broto vivo.
- `docs/marca-e-escrita.md`: a marca, o mascote e como o produto escreve.
- `docs/como-testar.md`: do teste automático ao app de computador.
- `docs/adr/`: o porquê de cada decisão.
- `docs/pesquisa/`: concorrentes e agentes sempre ligados.

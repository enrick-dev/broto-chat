# Contribuindo

Obrigado por querer ajudar. Este guia é curto de propósito.

Ao participar, você segue o [Código de Conduta](CODE_OF_CONDUCT.md). Falhas de segurança não vão
em issue pública: veja [SECURITY.md](SECURITY.md).

## Antes de começar

1. Abra uma issue antes de um pull request grande. Use o modelo de bug ou de melhoria e descreva
   como saber que ficou pronto.
2. Espere alguém do projeto aceitar a issue. Assim ninguém faz trabalho que não entra.
3. Leia [AGENTS.md](AGENTS.md): estilo, regras do código e um ADR (`docs/adr/`) para cada
   decisão de arquitetura.

## Rodar e testar

Precisa do [Bun](https://bun.sh). Passo a passo completo em
[docs/como-testar.md](docs/como-testar.md).

```bash
bun install
bun run dev          # servidor em :3000 e front em :5173
bun test             # sem rede e sem banco externo
bun run typecheck
bun run lint
```

Os três últimos precisam passar antes de abrir o pull request.

## Pull request

- Branch própria, com nome como `tipo/escopo` (por exemplo `fix/login-sso`).
- Pequeno e focado em uma issue. Escreva `Fecha #número` na descrição.
- Commits curtos no formato `tipo(escopo): o que mudou` (feat, fix, chore, docs, test, refactor,
  ci).
- Commit feito com agente de código leva só o co-author do Claude, nunca nome de agente (ver
  [AGENTS.md](AGENTS.md)).
- Regra nova leva teste novo, na mesma pasta (`*.test.ts`).
- Nunca inclua dados de acesso, chaves ou arquivos de ambiente. O CI barra isso.
- Mudança que toca login, cofre, sessões ou permissões recebe revisão de segurança.
- Quem mantém o projeto revisa e faz o merge. Não faça merge do próprio pull request.
- Ao abrir o primeiro pull request, você concorda com o [acordo de contribuição](CLA.md).

## Texto e design

Português, curto, direto, sem travessão. Cores e fontes só de `packages/tokens`. Veja
[docs/marca-e-escrita.md](docs/marca-e-escrita.md).

## Licença

O código é AGPL-3.0 ([LICENSE](LICENSE)). Sua contribuição entra sob a mesma licença.

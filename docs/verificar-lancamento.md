# Como conferir um lançamento

Cada release do GitHub (tag `v*`) traz, além dos pacotes:

- `SHA256SUMS`: o SHA-256 de cada arquivo da release. O app de computador e o `instalar.sh` recusam o que não bate.
- `broto-chat.cdx.json`: o SBOM, a lista de todas as dependências de terceiros com versão e hash (formato CycloneDX 1.5), gerado do `bun.lock` da tag.

## Conferir os arquivos baixados

Na pasta com os arquivos e o `SHA256SUMS` da mesma release:

```sh
# Linux
sha256sum --check --ignore-missing SHA256SUMS
# Mac
shasum -a 256 --check --ignore-missing SHA256SUMS
```

Cada arquivo tem que sair `OK`. Qualquer `FAILED` quer dizer: não instale.

## Conferir as dependências

O SBOM serve para saber o que vai dentro de uma versão e cruzar com avisos de vulnerabilidade, sem baixar o código:

```sh
# quantas dependências e quais
jq '.components | length' broto-chat.cdx.json
jq -r '.components[] | "\(.name) \(.version)"' broto-chat.cdx.json
```

Ele também serve para ferramentas que leem CycloneDX (por exemplo `osv-scanner --sbom broto-chat.cdx.json` ou `grype sbom:broto-chat.cdx.json`).

Para gerar o mesmo SBOM a partir do código: `bun scripts/sbom.ts`.

## Vulnerabilidades no CI

O job `auditoria de dependências` do CI roda `bun audit --audit-level=high` em todo PR, na main e toda segunda. Vulnerabilidade alta ou crítica derruba o CI.

Exceção só com registro: abra uma issue explicando por que o aviso não se aplica (ou até quando fica), e acrescente `--ignore <ID do aviso>` ao comando no `.github/workflows/ci.yml`, com um comentário apontando para a issue. Sem issue, sem exceção.

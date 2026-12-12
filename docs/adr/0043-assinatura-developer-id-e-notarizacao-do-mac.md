# 0043. App de Mac: Developer ID, notarização e conferência da assinatura na atualização

- Status: proposto. Só entra em vigor depois do sim do Enrick à conta do Apple Developer Program
  (99 USD por ano). Até lá vale o ADR 0020 (assinatura ad-hoc), agora com o hardened runtime do
  ADR 0039.
- Data: 2026-12-11
- Tarefa: #271 (estudo em `docs/pesquisa/empacotamento-mac.md`)
- Completa: [0020](0020-app-para-mac.md) e [0039](0039-notch-do-mac-ajudante-swift.md)

## Contexto

O app de Mac sai assinado ad-hoc. Isso custa três coisas (detalhe no estudo):

1. O Gatekeeper bloqueia o primeiro uso, e o README manda tirar a quarentena no Terminal.
2. Cada versão tem uma assinatura diferente, e o macOS pode pedir de novo Gravação de tela e
   Acessibilidade depois de cada atualização.
3. O `atualiza.ts` confere o SHA-256 do zip, mas a soma vem do mesmo lançamento do GitHub que o
   zip. Quem consegue trocar o lançamento troca os dois juntos. A soma prova que o download chegou
   inteiro, não quem o fez.

O estudo comparou ficar como está, Developer ID com o nosso `atualiza.ts`, o `autoUpdater` do
Electron, o Sparkle e a Mac App Store. Ficou a segunda opção.

## Decisão

**Assinar com Developer ID e notarizar no job `mac` do `lancamento.yml`, e manter o
`atualiza.ts`.** O nosso atualizador já espera os agentes pararem e volta sozinho se a versão nova
não abrir. O `autoUpdater` e o Sparkle não fazem nenhum dos dois. A Mac App Store exige sandbox, o
que tiraria dos agentes as pastas e os apps do Mac.

### No lançamento

1. O certificado entra num keychain temporário do job, criado com uma senha aleatória gerada ali
   mesmo, nunca no keychain de login. O passo de limpeza roda com `if: always()` e apaga o keychain
   e os arquivos decodificados, mesmo quando o job falha.
2. `empacota.ts` assina de dentro para fora (ADR 0039) com `MAC_IDENTIDADE` = a identidade
   "Developer ID Application", com `--timestamp` e o hardened runtime. Com o Team ID, o
   `disable-library-validation` sai dos entitlements, porque ele só existe por causa do ad-hoc.
3. Cada zip (arm64 e x64) vai ao `xcrun notarytool submit --wait` com a chave da API do App Store
   Connect. Depois se roda `xcrun stapler staple` no app, o zip é refeito (`ditto -c -k
   --keepParent`) e só então se calcula o `SHA256SUMS`. Notarização recusada para o lançamento:
   nada é publicado sem ela.
4. O passo final confere: `codesign --verify --deep --strict`, `spctl --assess --type execute` e
   `stapler validate`.

### Segredos do CI

| Segredo | O que é |
| --- | --- |
| `MAC_CERT_P12_BASE64` | certificado Developer ID Application com a chave privada, `.p12` em base64 |
| `MAC_CERT_SENHA` | senha do `.p12` |
| `ASC_KEY_ID`, `ASC_ISSUER_ID` | identificadores da chave da API do App Store Connect |
| `ASC_KEY_P8_BASE64` | a chave da API (`.p8`) em base64, para o `notarytool` |

`MAC_IDENTIDADE` e o Team ID não são segredo e ficam como variável do ambiente.

Regras:

- **Num ambiente do GitHub, não no repositório:** o ambiente `lancamento-mac` tem os segredos, só
  roda para tags `v*` e pede a aprovação do Enrick a cada execução. O `workflow_dispatch` (teste
  de fumaça) e os PRs não entram nele e continuam assinando ad-hoc. Nenhum workflow usa
  `pull_request_target`.
- **Só no passo que precisa:** os segredos vão por `env:` no passo de importar e no de notarizar,
  nunca no job inteiro. Os arquivos decodificados ficam em `$RUNNER_TEMP` e são apagados no fim.
  Nada é impresso (`set +x` e nenhum `echo` de variável).
- **Sem action de terceiros com acesso aos segredos:** o keychain se monta com o `security` do
  macOS. Toda action do job `mac` fica presa por SHA.
- **A chave da API com o papel mínimo:** "Developer" no App Store Connect, nunca "Admin". Ela
  notariza, mas não mexe na conta.

### Quem tem acesso

- A conta da Apple é do Enrick (Account Holder). Só ele gera e revoga o certificado e a chave.
- No GitHub, quem administra o repositório pode trocar ou apagar os segredos, mas não lê-los. O
  `CODEOWNERS` já põe o `.github/` sob a revisão do Enrick, então um workflow que tente vazar um
  segredo passa por ele.
- Os agentes nunca recebem o `.p12`, a senha ou a `.p8`, nem pelo chat nem pelo cofre. Quem sobe
  os segredos é o Enrick, direto nas configurações do repositório.

### Como revogar

Se um segredo vazar (ou houver suspeita):

1. Revogar a chave da API no App Store Connect (Usuários e acesso, Chaves).
2. Revogar o certificado no developer.apple.com e pedir à Apple, pelo suporte do programa, que
   marque a data do vazamento. Assinaturas com data posterior deixam de valer, e as antigas, com
   carimbo de tempo anterior, continuam abrindo.
3. Apagar os segredos do ambiente `lancamento-mac` e gerar um certificado e uma chave novos.
4. Publicar uma versão nova assinada com o certificado novo. O Team ID não muda com o
   certificado, então a conferência do `atualiza.ts` continua aceitando a versão nova.
5. Registrar o caso numa issue de segurança, com a linha do tempo.

### Na atualização (`atualiza.ts`)

Antes de trocar o app, além do SHA-256:

1. `codesign --verify --deep --strict` no app novo. Falhou, não troca.
2. Ler o Team ID do app que está rodando e conferir o novo com o requisito
   `anchor apple generic and certificate leaf[subject.OU] = "<Team ID>"` (`codesign --verify -R`).
   Só a cadeia da Apple com o mesmo time passa.
3. `spctl --assess --type execute` no app novo (notarizado).
4. Nunca rebaixar: se o app atual tem Team ID e o novo não tem (ad-hoc ou sem assinatura), a
   atualização é recusada e fica registrada.
5. Transição única: o app ad-hoc de hoje não tem Team ID para comparar. Ele aceita a primeira versão
   com Developer ID se ela passar nos itens 1 e 3 e o Team ID for o que vem fixo no código
   (constante `TEAM_ID_BROTO` em `apps/desktop/src/assinaturaApp.ts`: o app de computador não
   depende de `packages/config`, e uma constante no código só muda com revisão). Daí em diante,
   vale o item 2.

Com isso, um zip trocado no GitHub não passa sem a chave da Apple. Isso fecha o item 3 do
contexto.

## Consequências

- Quem baixa abre o app sem passar pelo Terminal. O README do app perde esse passo.
- As permissões do macOS (Gravação de tela, Acessibilidade, microfone) ficam presas ao Team ID e
  deixam de ser pedidas a cada versão.
- Custo fixo de 99 USD por ano, e o lançamento passa a depender do serviço de notarização da
  Apple. Se ele cair, o lançamento espera.
- Um segredo de alto valor entra no CI. Por isso ele fica no ambiente com aprovação e só para tags.
- O `atualiza.ts` ganha código que só roda no Mac. Os testes simulam a saída do `codesign` e do
  `spctl`, sem chamar a Apple (testes sem rede).
- Implementação, depois do sim: segredos e ambiente (Enrick), passos do `lancamento.yml` (Caio),
  conferência no `atualiza.ts` com testes (Caio, com revisão de segurança do Téo).

## Implementação (#484)

O código já está pronto e desligado: sem os segredos, o job `mac` segue ad-hoc como hoje. Para
ligar, depois da conta:

1. No GitHub, criar o ambiente `lancamento-mac` com os cinco segredos da tabela e a variável
   `MAC_TEAM_ID`. Três regras seguram a segurança:
   - os segredos existem só no ambiente, nunca como segredos do repositório (lá, qualquer branch
     com o workflow alterado os leria);
   - o ambiente aceita só tags `v*` e tem o Enrick como revisor obrigatório (um
     `workflow_dispatch` disparado numa tag também entra nele);
   - um ruleset para as tags `v*` limita quem pode criá-las.
   No teste de fumaça seguinte, a página do job `mac` não pode mostrar ambiente nenhum.
2. Pôr o mesmo Team ID em `TEAM_ID_BROTO` (`apps/desktop/src/assinaturaApp.ts`) e lançar uma
   versão ainda ad-hoc com ele: é ela que aceita a primeira versão com Developer ID.
3. Lançar a versão seguinte: o job importa o certificado, assina com
   `entitlements.mac.devid.plist`, notariza com `scripts/notarizaMac.ts` e confere tudo.

Com a `MAC_TEAM_ID` definida, uma tag sem os segredos falha em vez de sair ad-hoc.

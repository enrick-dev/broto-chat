# Empacotamento do app de Mac: assinatura, notarização e atualização (issue #271)

Data: 2026-12-11. Autor: Caio (plataforma).

## Hoje (lido no código)

- **Empacotar:** `apps/desktop/scripts/empacota.ts` monta o app com o `@electron/packager`, de
  qualquer sistema, e fecha um `.zip` por arquitetura (arm64 e x64). No lançamento, o job `mac`
  do `lancamento.yml` roda em `macos-latest`.
- **Assinar:** ad-hoc (`codesign --sign -`), sem conta da Apple (ADR 0020). Com o PR do #505
  (ADR 0039), passa a ser de dentro para fora, com hardened runtime e entitlements, e o ajudante
  do notch entra no pacote. Sem `rcodesign`, o zip feito fora do Mac sai sem assinatura.
- **Atualizar:** `apps/desktop/src/atualiza.ts`, código nosso. De madrugada, com nenhum agente
  trabalhando, baixa o zip do lançamento do GitHub, confere o SHA-256 no `SHA256SUMS`, troca o
  app de lugar e guarda a versão de antes; se a nova não abrir duas vezes, volta sozinho.

O que isso custa para a pessoa hoje:
1. No primeiro uso, o Gatekeeper bloqueia o app baixado pelo navegador. O README manda tirar a
   quarentena no Terminal (`xattr -dr com.apple.quarantine`), o que não serve para quem não é
   técnico.
2. Cada versão tem uma assinatura ad-hoc diferente, então o macOS pode pedir de novo Gravação de
   tela e Acessibilidade depois de cada atualização (as permissões do TCC ficam presas à
   assinatura).
3. O SHA-256 confere a integridade do download, mas não diz *quem* fez o zip: quem controla o
   lançamento do GitHub controla o arquivo e a soma juntos.

## Opções

| | Assinatura | Notarização | Atualização | Custo | Riscos |
|---|---|---|---|---|---|
| **A. Como hoje** (ad-hoc + `atualiza.ts`) | ad-hoc | não | nossa, com SHA-256 | zero | itens 1 a 3 acima; o app parece suspeito para quem baixa |
| **B. Developer ID + notarização + `atualiza.ts`** | Developer ID Application | `xcrun notarytool submit --wait` e `stapler staple` no job `mac` | nossa, e passa a conferir a assinatura do app novo (`codesign --verify` e o Team ID igual ao do app atual) antes de trocar | Apple Developer Program, 99 USD por ano (conta de pessoa ou de empresa) | o certificado e a chave de API do App Store Connect viram segredos do CI; se vazarem, alguém assina em nosso nome (revoga-se pela conta da Apple) |
| C. Developer ID + `autoUpdater` do Electron (Squirrel.Mac) | Developer ID | sim | do Electron; exige app assinado e um servidor com o feed (ou o `update.electronjs.org`) | o da B | troca código nosso, que já tem volta automática e espera os agentes pararem, por um mecanismo que não tem nenhum dos dois |
| D. Developer ID + Sparkle | Developer ID | sim | Sparkle 2 (appcast assinado com EdDSA) | o da B | é framework nativo para apps AppKit; num app Electron vira um terceiro idioma e uma ponte só para atualizar |
| E. Mac App Store | Apple Distribution | revisão da loja | pela loja | o da B | sandbox obrigatório: os agentes não usariam pastas e apps do Mac como hoje. Inviável para o produto |

O `rcodesign` (Rust, código aberto) assina e notariza fora do Mac, com a chave da API do App
Store Connect. Não é preciso: o job `mac` já roda no macOS e tem `codesign` e `notarytool`.

## Recomendação

**B**, registrada no [ADR 0043](../adr/0043-assinatura-developer-id-e-notarizacao-do-mac.md). Manter o `atualiza.ts`, que é nosso e já tem o que importa (espera os agentes, confere a
soma, volta sozinho), e somar assinatura com Developer ID e notarização no job `mac` quando a
conta da Apple existir. O código do #505 já deixa isso a uma variável: `MAC_IDENTIDADE` troca o
ad-hoc pela identidade e liga o `--timestamp` e o `spctl --assess`. Faltam, nessa ordem:

1. Conta no Apple Developer Program (decisão e custo do Enrick: 99 USD por ano).
2. Segredos no CI, nunca no repositório: o certificado Developer ID em `.p12` (base64) e a senha
   dele, importados num keychain temporário do job, e a chave da API do App Store Connect para o
   `notarytool`. O keychain é apagado no fim do job.
3. Notarizar o zip de cada arquitetura, grampear (`stapler staple`) o app e refazer o zip.
4. O `atualiza.ts` conferir, antes de trocar, que o app novo passa em `codesign --verify --deep
   --strict` e tem o mesmo Team ID do app que está rodando. Isso fecha o item 3: um zip trocado no
   GitHub não passa sem a chave da Apple.
5. O README do app perde o passo do Terminal.

Enquanto não há conta, A continua valendo, agora com o hardened runtime (#505), que é o que a
notarização exige; nada do que foi feito se perde.

## Pedido de ADR

Para o Téo (segurança): ADR "Assinatura com Developer ID, notarização e conferência da assinatura na
atualização do app de Mac", com a opção B, os segredos do item 2 (onde ficam, quem tem acesso,
como revogar) e a conferência do Team ID no `atualiza.ts`. Ele só entra em vigor depois do sim do
Enrick à conta da Apple.

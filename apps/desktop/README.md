# broto.chat para Mac, Windows e Linux

Na primeira vez, as boas-vindas perguntam onde o broto roda:

- **Neste computador**: o app liga o servidor aqui (grátis, sem conta na nuvem; os dados ficam
  neste computador).
- **Num servidor**: um que você ou o time já roda, pelo endereço. O app acha sozinho um broto.chat
  rodando neste computador ou na sua rede do Tailscale.
- **Na nuvem do broto.chat**: ainda não abriu; a opção avisa e oferece as outras.
- **Instalar num servidor ou VPS**: mostra o comando (`instalar.sh`) para colar no servidor.

Fechar a janela não para os agentes: o broto fica na barra de menu (Mac) ou na bandeja (Windows e
Linux). Para sair de verdade, use "Sair do broto.chat".

## Este computador

Em Ajustes › Este computador (só no app):

- **Permissões do sistema** (Mac): Gravação de tela e Acessibilidade para os agentes verem a tela
  e mexerem no mouse e no teclado; Acesso total ao disco; Notificações; Microfone. No Linux, a
  sessão X11 com xdotool e ImageMagick. No Windows não há permissão a pedir.
- **Quem usa este computador**: libera o computador para os agentes de um workspace (vira uma
  máquina "conectada" dele). Um agente de cada vez no mouse e no teclado; a barra de menu mostra
  quem está usando e tem "Parar os agentes neste computador".
- **Alcançar de qualquer lugar** (modo neste computador): só aqui, pelo Tailscale (HTTPS, sem abrir
  portas) ou por um endereço seu (um túnel que leva até a porta do servidor).
- **Cópias**: toda noite na hora escolhida, as 14 mais novas, uma cópia também numa outra pasta
  (iCloud Drive, OneDrive…), copiar agora e restaurar.
- **Sempre pronto**: abrir ao ligar o computador, não dormir enquanto os agentes trabalham,
  atualizar sozinho de madrugada (e voltar para a versão de antes se a nova não abrir).
- **Pastas e ferramentas**, **Atividade** e **O app** (versão, atualização, trocar onde roda).

Os dados ficam na pasta do app (`~/Library/Application Support/broto.chat` no Mac,
`%APPDATA%\broto.chat` no Windows, `~/.config/broto.chat` no Linux). O segredo que cifra chaves
e senhas fica no cofre do sistema (Keychain, DPAPI, libsecret).

## Instalar

O app ainda não tem assinatura da Apple nem da Microsoft.

**Mac** (no Terminal, na pasta do .zip):

```sh
unzip -q broto.chat-0.2.0-mac-arm64.zip
xattr -dr com.apple.quarantine broto.chat.app
mv broto.chat.app /Applications/ && open /Applications/broto.chat.app
```

Sem a assinatura da Apple, o macOS pode pedir de novo as permissões (Gravação de tela,
Acessibilidade) depois de cada atualização.

**Windows**: descompacte e abra `broto.chat.exe`. O SmartScreen avisa na primeira vez ("Mais
informações › Executar assim mesmo").

**Linux**: descompacte e abra `broto.chat`. Para os agentes usarem a tela: sessão X11 e
`sudo apt install xdotool imagemagick`.

## Empacotar

De qualquer sistema, na raiz do repositório:

```sh
bun run app:mac            # build/broto.chat-<versão>-mac-arm64.zip  (ARCH=x64 para Intel)
bun run app:windows        # build/broto.chat-<versão>-windows-x64.zip
bun run app:linux          # build/broto.chat-<versão>-linux-x64.zip
bun run app:servidor       # build/broto-servidor-linux-x64.tar.gz (o que o instalar.sh baixa)
```

O servidor e a máquina vão compilados (`bun build --compile`): o computador não precisa de Bun.
No Mac, o ajudante do notch (`notch/`, ADR 0039) entra como binário universal (arm64 e x86_64) em
`Contents/Resources/broto-notch`, e o app é assinado de dentro para fora (`scripts/assinaturaMac.ts`):
cada peça antes de quem a contém, todas com o hardened runtime, e o app por último. Os
entitlements ficam em `recursos/entitlements.mac.plist`; o ajudante do notch não recebe nenhum.
`MAC_IDENTIDADE` troca a identidade (padrão `-`, ad-hoc). Fora do Mac o app sai sem o notch.
Uma tag `v<versão>` roda o workflow `lançamento`, que publica tudo isso com o `SHA256SUMS` que a
atualização do app e o `instalar.sh` conferem.

### Smoke test do binário

O `empacota.ts` já roda este teste sozinho quando o binário gerado roda na máquina do build (mesmo sistema e arquitetura); se falhar, o empacotamento para.

Antes de dar um zip ou binário como bom, suba o servidor compilado e confira:

```sh
bun run smoke:release build/servidor/broto-servidor   # caminho do binário do servidor
```

Ele usa dados temporários e falha se `/api/health` não responder, se faltar o campo `publico`, se a
versão for `dev`, se `/api/mcp/ponte` der 404 ou se a agente principal não se chamar Seiva.

## Desenvolver

```sh
bun run --filter @broto/web build
cd apps/desktop && bun run build:js && bunx electron .
```

Em desenvolvimento o app liga o servidor com `bun apps/server/src/main.ts` e a máquina com
`bun apps/maquina/src/main.ts`.

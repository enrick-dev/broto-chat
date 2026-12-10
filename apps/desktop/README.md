# broto.chat para Mac

O app liga o servidor do broto no seu Mac e abre a interface numa janela. Fechar a janela não
para os agentes: o broto fica na barra de menu (o Broto em preto) e as rotinas, webhooks e
tarefas longas seguem rodando. Para sair de verdade, use ⌘Q ou "Sair do broto.chat" na barra de
menu.

- Dados: `~/Library/Application Support/broto.chat/dados` (banco, pastas dos agentes).
- Segredo que cifra chaves e senhas: no Keychain do macOS.
- Registro do servidor: `~/Library/Logs/broto.chat/servidor.log`.
- Endereço: `http://localhost:47821` (dá para abrir no navegador também).
- Os agentes usam o PATH do seu terminal: o Claude Code, o git e o Ollama que você instalou
  funcionam sem configurar nada.

## Instalar o .zip (Apple Silicon)

O app ainda não tem assinatura da Apple, então o macOS pede uma confirmação. No Terminal, na
pasta onde baixou o .zip:

```sh
unzip -q broto.chat-0.1.0-mac-arm64.zip
xattr -dr com.apple.quarantine broto.chat.app
codesign --force --deep --sign - broto.chat.app
mv broto.chat.app /Applications/
open /Applications/broto.chat.app
```

`codesign --sign -` assina o app só para este Mac (ad-hoc); sem isso, o macOS em Apple Silicon
diz que o app está danificado. Para abrir ao ligar o Mac, marque "Abrir ao ligar o Mac" no menu
do Broto na barra de menu.

## Empacotar

De qualquer sistema (Linux, Mac), na raiz do repositório:

```sh
bun run app:mac            # build/broto.chat-<versão>-mac-arm64.zip
ARCH=x64 bun run app:mac   # Macs com Intel
```

No Mac, o script já assina ad-hoc e fecha o zip com `ditto`. O servidor vai compilado
(`bun build --compile`), então o Mac não precisa de Bun instalado.

## Desenvolver

```sh
bun run --filter @broto/web build
cd apps/desktop && bun run build:js && bunx electron .
```

Em desenvolvimento o app liga o servidor com `bun apps/server/src/main.ts`.

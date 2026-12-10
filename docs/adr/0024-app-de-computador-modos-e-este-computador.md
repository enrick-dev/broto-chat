# 0024. App de computador: onde o broto roda, e este computador para os agentes

- Status: aceito
- Data: 2026-12-10

## Contexto

O app de Mac do [ADR 0020](0020-app-para-mac.md) só sabia ligar o servidor no próprio Mac. Com o
app instalado, a pessoa precisa de mais coisas:
- usar de graça no próprio computador;
- entrar num servidor que ela ou o time já roda (uma VPS);
- instalar esse servidor;
- um dia, entrar na nuvem.

E, em qualquer desses casos, deixar os agentes usarem o próprio computador: ver a tela e mexer no
mouse e no teclado, com as permissões do sistema. Também precisa rodar no Windows e no Linux.

## Decisão

**Boas-vindas antes de tudo.** Na primeira vez, uma página local do app pergunta onde o broto
roda. É uma página nossa: um jardim à noite, com Brotos boiando, feita com o `<broto-pet>`.
- **Neste computador**: o app liga o servidor compilado, só em 127.0.0.1.
- **Num servidor**: o endereço de um servidor que já existe. O app confere o `/api/health`
  (que agora diz `app: broto.chat`) e acha sozinho os que estão por perto: neste computador e na
  rede do Tailscale.
- **Na nuvem**: o mesmo caminho, num endereço fixo. Enquanto a nuvem não abre, a opção avisa e
  oferece as outras.
- **Instalar num servidor**: mostra o `instalar.sh` para colar.

A escolha fica num `app.json` na pasta do app e muda pelo menu ("Trocar onde o broto roda").
Trocar não apaga os dados de nenhum lado. Se o servidor de fora não responde ao abrir, as
boas-vindas explicam e deixam tentar de novo ou trocar.

**Este computador para os agentes.** O programa da máquina (`apps/maquina`) ganhou o modo
`--computador`: em vez de uma tela virtual por agente, a tela de verdade.
- **Mac**: `screencapture` para a foto (reduzida aos pontos da tela) e eventos do CoreGraphics
  (por JXA) para o mouse e o teclado. O texto vai pela área de transferência, que volta ao que
  era depois.
- **Windows**: PowerShell com System.Drawing e user32.
- **Linux**: X11 com xdotool e ImageMagick.

Um agente de cada vez mexe no mouse e no teclado. Cada ação sai como uma linha `@uso`, que o app
mostra (barra de menu, seção, atividade) junto com "Parar os agentes neste computador". Os comandos
rodam na pasta do agente, mas com o HOME da pessoa: os logins do git e do Claude Code dela
continuam valendo.

Para liberar o computador, a página do broto cria uma máquina "conectada" no workspace (o que pede
`maquinas.gerenciar`) e entrega o token ao app pela ponte. O app guarda o token cifrado pelo
sistema (Keychain, DPAPI, libsecret) e liga um processo da máquina para cada workspace liberado.
Isso vale para o servidor daqui e para servidores de fora.

**A seção "Este computador"** (Ajustes, só dentro do app) tem estas partes:
- **Visão geral**: as permissões, quem usa o computador e o "sempre pronto".
  - No Mac, as permissões são Gravação de tela, Acessibilidade, Acesso total ao disco,
    Notificações e Microfone: o botão pede ao sistema e, se a pessoa já negou, abre os Ajustes
    do Sistema no lugar certo.
  - No Linux, a sessão X11 e as ferramentas, com o comando para instalar.
  - No Windows não há permissão a pedir.
- **Pastas e ferramentas**: as pastas do app e os programas que o PATH do terminal tem.
- **Servidor aqui**: o servidor deste computador, quem o alcança e as cópias.
- **Atividade**: o que o app e os agentes fizeram neste computador.
- **O app**: a versão, a atualização e onde o broto roda.

**Alcance.** O servidor daqui escuta só em 127.0.0.1. Para entrar de fora há dois caminhos:
- **Tailscale**: `tailscale serve` com HTTPS, sem abrir portas;
- **um endereço da pessoa**: um túnel que já leva até a porta.

O `PUBLIC_URL` acompanha, para os links e o login funcionarem.

**Sempre pronto.**
- Abrir ao ligar (no Linux, pelo autostart).
- Cópia do banco toda noite: `VACUUM INTO`, consistente com os agentes trabalhando, por uma rota
  que só o app abre com um `APP_TOKEN` de cada execução. Ficam as 14 mais novas, e uma cópia vai
  também para uma pasta escolhida. Restaurar guarda o banco de antes.
- Não dormir enquanto há execução ou agente usando o computador.
- Atualização de madrugada pelos lançamentos do GitHub:
  - o SHA-256 é conferido;
  - o app novo troca de lugar com o de antes, que fica ao lado;
  - duas aberturas sem confirmar e o app volta sozinho para a versão de antes.
  - No Windows, um script troca a pasta com o app fechado.

**Windows e Linux.** O mesmo empacotador gera os três sistemas a partir de qualquer um:
- o servidor e a máquina vão compilados para o alvo;
- o Electron de cada sistema;
- um zip com a pasta do app.

O workflow `lançamento`, a cada tag, publica:
- os apps (Mac arm64 e x64, Windows, Linux);
- o servidor para VPS (x64 e arm64);
- o `SHA256SUMS`.

**Servidor para VPS sem Bun.** O `instalar.sh` da raiz:
- baixa o servidor e a máquina compilados;
- confere o SHA-256;
- cria um usuário de serviço e um serviço do systemd;
- instala a tela dos agentes (Xtigervnc, navegador) para as máquinas "neste servidor", que agora
  ligam pelo programa compilado (`MAQUINA_BIN`);
- deixa a entrada por `--tailscale` ou `--dominio` (o Caddy cuida do HTTPS);
- mostra o endereço no fim.

O antigo `scripts/instalar-vps.sh` virou um atalho para ele.

## Consequências

- Um app só para os três sistemas, que serve tanto a quem roda tudo no próprio computador quanto a
  quem usa o servidor do time. Nos dois casos, o computador pode virar a máquina dos agentes.
- Mexer na tela de verdade é poderoso. Por isso:
  - continua valendo a autonomia de cada agente (pedir ok antes de agir);
  - a pessoa vê quem está usando o computador;
  - parar tudo é um clique;
  - nada acontece sem as permissões do sistema.
- Sem assinatura da Apple, o macOS pode pedir de novo as permissões depois de cada atualização
  (a assinatura ad-hoc muda a cada versão). A assinatura com Developer ID resolve, quando houver a
  conta.
- No Windows, o ícone do .exe só entra quando o pacote é feito no próprio Windows (o rcedit pede
  wine fora dele).
- Ver a tela ao vivo continua só nas telas virtuais (VNC). No computador da pessoa, os agentes
  trabalham por fotos.
- A nuvem do broto.chat aparece como opção, mas ainda não existe.

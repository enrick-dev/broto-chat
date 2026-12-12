#!/bin/sh
# Instala o servidor do broto.chat num Linux (uma VPS, um servidor do time) e deixa ligado sempre.
#
#   curl -fsSL https://raw.githubusercontent.com/enrick-dev/broto-chat/main/instalar.sh | sh
#
# Opções (depois de "sh -s --"):
#   --tailscale        só quem está na sua rede do Tailscale abre (sem abrir portas, com HTTPS)
#   --dominio D        um domínio seu que aponta para este servidor: o Caddy cuida do HTTPS
#   --porta N          porta do servidor (padrão 47821)
#   --versao V         uma versão específica (padrão: a mais nova)
#   --sem-tela         não instala a tela e o navegador dos agentes (só terminal e arquivos)
#   --inseguro         abre http://IP:porta para a internet, sem HTTPS (só para teste; senha e sessão passam abertas)
#   --atualizar        só troca o programa pela versão nova, mantendo os dados; se a nova
#                      não ligar, volta sozinho para a anterior
#   (a cópia noturna do banco entra na instalação completa, não no --atualizar; ver docs/copia-na-vps.md)
#
# Sem --tailscale nem --dominio, o servidor escuta só em 127.0.0.1 (nenhuma porta pública). No fim o
# instalador mostra o túnel SSH para o primeiro acesso. Para o time, use --dominio ou --tailscale.
set -eu
diz() { printf '\033[1;33m▸\033[0m %s\n' "$*"; }
falha() { printf '\033[1;31m✗\033[0m %s\n' "$*" >&2; exit 1; }
# opção que pede valor: "--porta" sozinho ou "--porta --tailscale" param com mensagem clara
valor() {
  case "${2:-}" in
    '' | --*) falha "a opção $1 precisa de um valor" ;;
  esac
}
# porta só número de 1 a 65535: ela vai para o ambiente, o Caddyfile e o tailscale serve
porta_valida() {
  case "$1" in
    '' | *[!0-9]*) falha "porta inválida: $1 (use um número de 1 a 65535)" ;;
  esac
  [ "${#1}" -le 5 ] && [ "$1" -ge 1 ] && [ "$1" -le 65535 ] || falha "porta inválida: $1 (use um número de 1 a 65535)"
}

REPO="enrick-dev/broto-chat"
PORTA=47821
VERSAO=""
DOMINIO=""
TAILSCALE=0
SO_ATUALIZA=0
TELA=1
INSEGURO=0
while [ $# -gt 0 ]; do
  case "$1" in
    --tailscale) TAILSCALE=1; shift ;;
    --dominio) valor "$@"; DOMINIO="$2"; shift 2 ;;
    --porta) valor "$@"; porta_valida "$2"; PORTA="$2"; shift 2 ;;
    --versao) valor "$@"; VERSAO="$2"; shift 2 ;;
    --atualizar) SO_ATUALIZA=1; shift ;;
    --sem-tela) TELA=0; shift ;;
    --inseguro) INSEGURO=1; shift ;;
    *) echo "opção desconhecida: $1" >&2; exit 1 ;;
  esac
done

[ "$(uname -s)" = Linux ] || falha "este instalador é para Linux. No Mac e no Windows, use o app do broto.chat."
SUDO=""
[ "$(id -u)" = 0 ] || SUDO="sudo"
command -v systemctl >/dev/null 2>&1 || falha "precisa do systemd (Ubuntu, Debian, Fedora…)"
command -v curl >/dev/null 2>&1 || falha "precisa do curl"

case "$(uname -m)" in
  x86_64 | amd64) ARQ=x64 ;;
  aarch64 | arm64) ARQ=arm64 ;;
  *) falha "processador não suportado: $(uname -m)" ;;
esac

PASTA=/opt/broto-chat
DADOS=/var/lib/broto-chat
AMBIENTE=/etc/broto-chat.env

# Aviso do segredo-mestre. Nunca imprime o valor. O mesmo texto aparece na Saúde do servidor.
aviso_segredo() {
  echo "  Guarde o BROTO_SECRET fora do servidor. Ele está em $AMBIENTE."
  echo "  Cofre, tokens e chaves só abrem com ele: uma cópia do banco sem ele não restaura o cofre."
}

# A soma SHA-256 é obrigatória: sem o SHA256SUMS da release, ou sem a linha do arquivo, não instala.
confere_soma() {
  curl -fsSL "$2" -o "$TMP/SHA256SUMS" 2>/dev/null || falha "não deu para baixar a soma SHA-256 ($2). Nada foi trocado."
  ESPERADO="$(grep " \*\{0,1\}$3\$" "$TMP/SHA256SUMS" | head -1 | cut -d' ' -f1)"
  [ -n "$ESPERADO" ] || falha "a soma SHA-256 de $3 não está no SHA256SUMS. Nada foi trocado."
  RECEBIDO="$(sha256sum "$1" | cut -d' ' -f1)"
  [ "$ESPERADO" = "$RECEBIDO" ] || falha "o arquivo baixado não confere (SHA-256). Nada foi trocado."
}

# Espera o /api/health responder na porta dada, por até $2 segundos.
espera_saude() {
  i=0
  until curl -fsS "http://127.0.0.1:$1/api/health" >/dev/null 2>&1; do
    i=$((i + 1))
    [ "$i" -lt "$2" ] || return 1
    sleep 1
  done
}

# Atualização que não ligou: devolve a pasta anterior e religa (#581).
volta_anterior() {
  [ -d "$PASTA.anterior" ] || falha "a versão nova não ligou e não há anterior para voltar. Veja: journalctl -u broto-chat -n 50"
  diz "a versão nova não ligou; voltando para a anterior"
  $SUDO systemctl stop broto-chat || true
  $SUDO rm -rf "$PASTA.quebrada"
  $SUDO mv "$PASTA" "$PASTA.quebrada"
  $SUDO mv "$PASTA.anterior" "$PASTA"
  $SUDO systemctl restart broto-chat
  espera_saude "$1" 60 || falha "nem a anterior ligou. Veja: journalctl -u broto-chat -n 50"
  falha "a versão nova não ligou; a anterior voltou e está no ar. A nova ficou em $PASTA.quebrada para análise."
}

if [ -n "$VERSAO" ]; then
  URL="https://github.com/$REPO/releases/download/v$VERSAO/broto-servidor-linux-$ARQ.tar.gz"
else
  URL="https://github.com/$REPO/releases/latest/download/broto-servidor-linux-$ARQ.tar.gz"
fi

diz "baixando o broto.chat ($ARQ)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
curl -fsSL "$URL" -o "$TMP/servidor.tar.gz" || falha "não deu para baixar $URL"
confere_soma "$TMP/servidor.tar.gz" "$(dirname "$URL")/SHA256SUMS" "broto-servidor-linux-$ARQ.tar.gz"
mkdir -p "$TMP/novo"
tar -xzf "$TMP/servidor.tar.gz" -C "$TMP/novo"

# o usuário do serviço: sem login, dono só dos dados
if ! id broto >/dev/null 2>&1; then
  $SUDO useradd --system --home "$DADOS" --shell /usr/sbin/nologin broto
fi
$SUDO mkdir -p "$PASTA" "$DADOS"
$SUDO rm -rf "$PASTA.anterior"
[ -d "$PASTA/web" ] && $SUDO mv "$PASTA" "$PASTA.anterior" && $SUDO mkdir -p "$PASTA"
$SUDO cp -r "$TMP/novo/." "$PASTA/"
$SUDO chmod 755 "$PASTA/broto-servidor" "$PASTA/broto-maquina"
$SUDO chown -R broto:broto "$DADOS"

if [ "$SO_ATUALIZA" = 1 ]; then
  # a porta de verdade é a do serviço instalado, não o padrão
  PORTA_SERVICO="$($SUDO sed -n 's/^PORT=//p' "$AMBIENTE" 2>/dev/null | tail -1 || true)"
  [ -n "$PORTA_SERVICO" ] || PORTA_SERVICO="$PORTA"
  $SUDO systemctl restart broto-chat
  diz "esperando a versão nova ligar"
  espera_saude "$PORTA_SERVICO" 60 || volta_anterior "$PORTA_SERVICO"
  diz "atualizado. Os dados continuam em $DADOS."
  exit 0
fi

# ---- a tela dos agentes: área de trabalho virtual e navegador (as máquinas "neste servidor")

if [ "$TELA" = 1 ] && command -v apt-get >/dev/null 2>&1; then
  diz "instalando a tela e o navegador dos agentes"
  export DEBIAN_FRONTEND=noninteractive
  $SUDO apt-get update -qq
  $SUDO apt-get install -y -qq tigervnc-standalone-server openbox xdotool imagemagick x11-xserver-utils fonts-noto-color-emoji >/dev/null
  if ! command -v google-chrome >/dev/null 2>&1 && ! command -v chromium >/dev/null 2>&1; then
    if [ "$(dpkg --print-architecture)" = amd64 ]; then
      curl -fsSL -o "$TMP/chrome.deb" https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb
      $SUDO apt-get install -y -qq "$TMP/chrome.deb" >/dev/null
    else
      $SUDO apt-get install -y -qq chromium >/dev/null
    fi
  fi
fi

# ---- por onde entra

HOST=127.0.0.1
if [ "$TAILSCALE" = 1 ]; then
  if ! command -v tailscale >/dev/null 2>&1; then
    diz "instalando o Tailscale"
    curl -fsSL https://tailscale.com/install.sh | $SUDO sh
  fi
  if ! $SUDO tailscale status >/dev/null 2>&1; then
    diz "entre na sua conta do Tailscale pelo link abaixo"
    $SUDO tailscale up
  fi
  NOME="$($SUDO tailscale status --json | sed -n 's/.*"DNSName": *"\([^"]*\)\.".*/\1/p' | head -1)"
  [ -n "$NOME" ] || falha "não achei o nome deste servidor no Tailscale"
  PUBLICO="https://$NOME"
elif [ -n "$DOMINIO" ]; then
  if ! command -v caddy >/dev/null 2>&1; then
    diz "instalando o Caddy (HTTPS automático)"
    if command -v apt-get >/dev/null 2>&1; then
      $SUDO apt-get install -y -qq debian-keyring debian-archive-keyring apt-transport-https gnupg >/dev/null
      curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | $SUDO gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
      curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | $SUDO tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
      $SUDO apt-get update -qq && $SUDO apt-get install -y -qq caddy >/dev/null
    elif command -v dnf >/dev/null 2>&1; then
      $SUDO dnf install -y -q caddy
    else
      falha "instale o Caddy (https://caddyserver.com/docs/install) e rode de novo"
    fi
  fi
  printf '%s {\n\treverse_proxy 127.0.0.1:%s\n}\n' "$DOMINIO" "$PORTA" | $SUDO tee /etc/caddy/Caddyfile >/dev/null
  $SUDO systemctl enable --now caddy >/dev/null 2>&1 || true
  $SUDO systemctl reload caddy
  PUBLICO="https://$DOMINIO"
elif [ "$INSEGURO" = 1 ]; then
  HOST=0.0.0.0
  printf '\033[1;31m!\033[0m --inseguro: a porta %s fica aberta na internet, sem HTTPS. Senha e sessão passam sem proteção.\n' "$PORTA" >&2
  IP="$(curl -fsS --max-time 5 https://api.ipify.org 2>/dev/null || hostname -I | cut -d' ' -f1)"
  PUBLICO="http://$IP:$PORTA"
else
  # padrão seguro: só esta máquina enxerga; o acesso vem por túnel SSH
  PUBLICO="http://127.0.0.1:$PORTA"
  if [ -f "$AMBIENTE" ] && $SUDO grep -q '^HOST=0.0.0.0' "$AMBIENTE"; then
    diz "atenção: este servidor estava aberto na internet e agora passa a escutar só em 127.0.0.1. Para manter aberto, rode com --inseguro; para o time, use --dominio ou --tailscale."
  fi
fi

# ---- ambiente e serviço (o segredo-mestre nasce uma vez e fica)

SEGREDO=""
[ -f "$AMBIENTE" ] && SEGREDO="$($SUDO sed -n 's/^BROTO_SECRET=//p' "$AMBIENTE")"
[ -n "$SEGREDO" ] || SEGREDO="$(head -c 32 /dev/urandom | base64 | tr -d '/+=\n' | head -c 43)"
$SUDO tee "$AMBIENTE" >/dev/null <<EOF
NODE_ENV=production
PORT=$PORTA
HOST=$HOST
PUBLIC_URL=$PUBLICO
DATA_DIR=$DADOS
WEB_DIR=$PASTA/web
MAQUINA_BIN=$PASTA/broto-maquina
BROTO_SECRET=$SEGREDO
EOF
$SUDO chmod 600 "$AMBIENTE"

$SUDO tee /etc/systemd/system/broto-chat.service >/dev/null <<EOF
[Unit]
Description=broto.chat
After=network-online.target
Wants=network-online.target

[Service]
User=broto
EnvironmentFile=$AMBIENTE
ExecStart=$PASTA/broto-servidor
Restart=always
RestartSec=3
NoNewPrivileges=true
ProtectSystem=full
ReadWritePaths=$DADOS

[Install]
WantedBy=multi-user.target
EOF
$SUDO systemctl daemon-reload
$SUDO systemctl enable --now broto-chat >/dev/null
$SUDO systemctl restart broto-chat

# ---- cópia noturna (#456): VACUUM INTO toda noite, as 14 mais novas ficam em $DADOS/copias

$SUDO mkdir -p "$DADOS/copias"
$SUDO chown broto:broto "$DADOS/copias"
$SUDO chmod 700 "$DADOS/copias"
$SUDO tee /usr/local/sbin/broto-copia >/dev/null <<'COPIA_SH'
#!/bin/sh
# Cópia noturna do broto.chat. Ajustes opcionais em /etc/broto-chat-copia.env (docs/copia-na-vps.md).
set -eu
DADOS="${DATA_DIR:-/var/lib/broto-chat}"
BIN="${BROTO_BIN:-/opt/broto-chat/broto-servidor}"
PASTA="${COPIAS_DIR:-$DADOS/copias}"
MANTER="${COPIAS_MANTER:-14}"
umask 077
mkdir -p "$PASTA"
NOME="broto-$(date -u +%Y-%m-%d_%H-%M-%S).db"
CIFRADA="$PASTA/$NOME.cifrada.tmp"
# limpa antes de começar: se a cópia ou a cifra falhar, não sobra .parcial nem .tmp
trap 'rm -f "$PASTA/$NOME.parcial" "$CIFRADA"' EXIT
"$BIN" copia "$PASTA/$NOME.parcial"
mv "$PASTA/$NOME.parcial" "$PASTA/$NOME"
# fica só com as mais novas (a data está no nome, então a ordem do nome é a ordem do tempo)
ls -1 "$PASTA" | grep '^broto-.*\.db$' | sort -r | tail -n +"$((MANTER + 1))" | while read -r velha; do
  rm -f "$PASTA/$velha"
done
echo "cópia pronta: $PASTA/$NOME"

# envio opcional para fora, sempre cifrado (AES-256, senha em COPIA_FORA_SENHA_ARQUIVO)
[ -n "${COPIA_FORA_PASTA:-}${COPIA_FORA_S3:-}" ] || exit 0
[ -r "${COPIA_FORA_SENHA_ARQUIVO:-}" ] || { echo "COPIA_FORA_SENHA_ARQUIVO não existe ou não dá para ler: não envio sem cifrar" >&2; exit 1; }
command -v openssl >/dev/null 2>&1 || { echo "precisa do openssl para cifrar" >&2; exit 1; }
openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -in "$PASTA/$NOME" -out "$CIFRADA" -pass "file:$COPIA_FORA_SENHA_ARQUIVO"
if [ -n "${COPIA_FORA_PASTA:-}" ]; then
  mkdir -p "$COPIA_FORA_PASTA"
  cp "$CIFRADA" "$COPIA_FORA_PASTA/$NOME.enc"
  ls -1 "$COPIA_FORA_PASTA" | grep '^broto-.*\.db\.enc$' | sort -r | tail -n +"$((MANTER + 1))" | while read -r velha; do
    rm -f "$COPIA_FORA_PASTA/$velha"
  done
fi
if [ -n "${COPIA_FORA_S3:-}" ]; then
  command -v aws >/dev/null 2>&1 || { echo "COPIA_FORA_S3 precisa do aws cli (serve qualquer S3 compatível, com COPIA_FORA_ENDPOINT)" >&2; exit 1; }
  aws s3 cp --only-show-errors ${COPIA_FORA_ENDPOINT:+--endpoint-url "$COPIA_FORA_ENDPOINT"} "$CIFRADA" "${COPIA_FORA_S3%/}/$NOME.enc"
fi
echo "cópia cifrada enviada para fora"
COPIA_SH
$SUDO chmod 755 /usr/local/sbin/broto-copia

$SUDO tee /etc/systemd/system/broto-chat-copia.service >/dev/null <<EOF
[Unit]
Description=broto.chat, cópia noturna do banco

[Service]
Type=oneshot
User=broto
Environment=DATA_DIR=$DADOS
EnvironmentFile=-/etc/broto-chat-copia.env
Environment=BROTO_BIN=$PASTA/broto-servidor
ExecStart=/usr/local/sbin/broto-copia
NoNewPrivileges=true
ProtectSystem=full
ProtectHome=true
PrivateTmp=true
ReadWritePaths=$DADOS
EOF
$SUDO tee /etc/systemd/system/broto-chat-copia.timer >/dev/null <<EOF
[Unit]
Description=broto.chat, cópia do banco toda noite

[Timer]
OnCalendar=*-*-* 03:30:00
RandomizedDelaySec=10min
Persistent=true

[Install]
WantedBy=timers.target
EOF
$SUDO systemctl daemon-reload
$SUDO systemctl enable --now broto-chat-copia.timer >/dev/null

if [ "$TAILSCALE" = 1 ]; then
  $SUDO tailscale serve --bg --https=443 "http://127.0.0.1:$PORTA" >/dev/null
fi

diz "esperando ligar"
espera_saude "$PORTA" 60 || falha "não ligou. Veja: journalctl -u broto-chat -n 50"

printf '\n\033[1;32m✓ broto.chat pronto em\033[0m  %s\n\n' "$PUBLICO"
if [ "$HOST" = 127.0.0.1 ] && [ -z "$DOMINIO" ] && [ "$TAILSCALE" = 0 ]; then
  SSH_HOST="$(hostname -I 2>/dev/null | cut -d' ' -f1)"
  echo "  Nenhuma porta foi aberta. Para o primeiro acesso, no SEU computador, rode:"
  echo ""
  echo "    ssh -L $PORTA:127.0.0.1:$PORTA seu-usuario@${SSH_HOST:-IP-DO-SERVIDOR}"
  echo ""
  echo "  e abra http://127.0.0.1:$PORTA no navegador (ou no app, em \"Num servidor\")."
  echo "  Para o time acessar sem túnel, rode de novo com --dominio seu.dominio.com ou --tailscale."
else
  echo "  Abra esse endereço no app do broto.chat (em \"Num servidor\") ou no navegador."
fi
echo "  Cópia do banco toda noite em $DADOS/copias (as 14 mais novas). Restaurar: docs/copia-na-vps.md."
echo "  Os dados ficam em $DADOS. Para atualizar: rode de novo com --atualizar."
aviso_segredo
[ "$HOST" = 0.0.0.0 ] && echo "  Sem HTTPS (--inseguro). Para o time, use --dominio seu.dominio.com ou --tailscale."
exit 0

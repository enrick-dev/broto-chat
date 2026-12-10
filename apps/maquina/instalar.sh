#!/bin/sh
# Instala e liga uma máquina do broto.chat neste computador ou VPS.
#
#   curl -fsSL https://seu.broto.chat/api/maquina/instalar.sh | sh -s -- --token <token> [--tela] [--servico]
#
#   --tela     instala a área de trabalho e o navegador (Linux com apt)
#   --servico  fica ligada sempre, como serviço do systemd (precisa de root)
#
# O servidor troca __SERVIDOR__ pelo próprio endereço ao entregar este arquivo.
set -eu
export HOME="${HOME:-/root}"

SERVIDOR="__SERVIDOR__"
TOKEN="${BROTO_TOKEN:-}"
TELA=0
SERVICO=0
while [ $# -gt 0 ]; do
  case "$1" in
    --token) TOKEN="$2"; shift 2 ;;
    --servidor) SERVIDOR="$2"; shift 2 ;;
    --tela) TELA=1; shift ;;
    --servico) SERVICO=1; shift ;;
    *) echo "opção desconhecida: $1" >&2; exit 1 ;;
  esac
done
[ -n "$TOKEN" ] || { echo "falta o --token (ele aparece ao adicionar a máquina no broto.chat)" >&2; exit 1; }

SUDO=""
[ "$(id -u)" = 0 ] || SUDO="sudo"
PASTA="${BROTO_PASTA:-$HOME/.broto-maquina}"
mkdir -p "$PASTA"

echo "broto.chat: preparando a máquina em $PASTA"

if ! command -v bun >/dev/null 2>&1 && [ ! -x "$HOME/.bun/bin/bun" ]; then
  command -v unzip >/dev/null 2>&1 || { command -v apt-get >/dev/null 2>&1 && $SUDO apt-get install -y -qq unzip; } || true
  curl -fsSL https://bun.sh/install | bash
fi
BUN="$(command -v bun 2>/dev/null || echo "$HOME/.bun/bin/bun")"

if [ "$TELA" = 1 ]; then
  if command -v apt-get >/dev/null 2>&1; then
    echo "broto.chat: instalando a tela (Xtigervnc, openbox, xdotool) e o navegador"
    $SUDO apt-get update -qq
    $SUDO env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq \
      tigervnc-standalone-server openbox xdotool imagemagick x11-xserver-utils \
      fonts-noto fonts-noto-color-emoji ca-certificates curl
    if ! command -v google-chrome >/dev/null 2>&1 && ! command -v chromium >/dev/null 2>&1; then
      if [ "$(dpkg --print-architecture)" = amd64 ]; then
        curl -fsSL -o /tmp/broto-chrome.deb https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb
        $SUDO env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq /tmp/broto-chrome.deb
        rm -f /tmp/broto-chrome.deb
      else
        $SUDO env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq chromium || true
      fi
    fi
  else
    echo "broto.chat: --tela só instala sozinho em Linux com apt; aqui a máquina fica só com terminal" >&2
  fi
fi

curl -fsSL "$SERVIDOR/api/maquina/programa.js" -o "$PASTA/maquina.js"

if [ "$SERVICO" = 1 ] && command -v systemctl >/dev/null 2>&1 && [ "$(id -u)" = 0 ]; then
  umask 077
  printf 'BROTO_SERVIDOR=%s\nBROTO_TOKEN=%s\nBROTO_RAIZ=%s\n' "$SERVIDOR" "$TOKEN" "$PASTA/dados" > "$PASTA/ambiente"
  cat > /etc/systemd/system/broto-maquina.service <<SERVICO
[Unit]
Description=Máquina do broto.chat
After=network-online.target
Wants=network-online.target

[Service]
EnvironmentFile=$PASTA/ambiente
ExecStart=$BUN $PASTA/maquina.js
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
SERVICO
  systemctl daemon-reload
  systemctl enable --now broto-maquina
  echo "broto.chat: máquina ligada como serviço (systemctl status broto-maquina)"
else
  echo "broto.chat: ligando (Ctrl+C desliga)"
  BROTO_TOKEN="$TOKEN" exec "$BUN" "$PASTA/maquina.js" --servidor "$SERVIDOR" --raiz "$PASTA/dados"
fi

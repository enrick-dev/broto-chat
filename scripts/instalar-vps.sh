#!/bin/sh
# Instala o broto.chat numa VPS Linux (Ubuntu ou Debian) e deixa ligado como serviço.
#
#   curl -fsSL https://raw.githubusercontent.com/enrick-dev/broto-chat/main/scripts/instalar-vps.sh | sudo sh -s -- --publico https://broto.suaempresa.com
#
#   --publico URL   o endereço pelo qual você e as máquinas chegam no servidor (domínio ou http://IP:3000)
#   --porta N       porta (padrão 3000)
#   --sem-tela      não instala a tela e o navegador dos agentes
#
# Ponha um proxy com HTTPS (Caddy, nginx) na frente quando usar um domínio.
set -eu
export HOME="${HOME:-/root}"

PUBLICO=""
PORTA=3000
TELA=1
REPO="${BROTO_REPO:-https://github.com/enrick-dev/broto-chat.git}"
PASTA="${BROTO_PASTA:-/opt/broto-chat}"
while [ $# -gt 0 ]; do
  case "$1" in
    --publico) PUBLICO="$2"; shift 2 ;;
    --porta) PORTA="$2"; shift 2 ;;
    --sem-tela) TELA=0; shift ;;
    *) echo "opção desconhecida: $1" >&2; exit 1 ;;
  esac
done
[ "$(id -u)" = 0 ] || { echo "rode como root (sudo)" >&2; exit 1; }
[ -n "$PUBLICO" ] || PUBLICO="http://$(hostname -I 2>/dev/null | awk '{print $1}'):$PORTA"

apt-get update -qq
DEBIAN_FRONTEND=noninteractive apt-get install -y -qq git curl unzip ca-certificates
command -v bun >/dev/null 2>&1 || [ -x "$HOME/.bun/bin/bun" ] || curl -fsSL https://bun.sh/install | bash
BUN="$(command -v bun 2>/dev/null || echo "$HOME/.bun/bin/bun")"

if [ -d "$PASTA/.git" ]; then git -C "$PASTA" pull --ff-only; else git clone --depth 1 "$REPO" "$PASTA"; fi
cd "$PASTA"
"$BUN" install --frozen-lockfile
"$BUN" run --filter '@broto/web' build
[ "$TELA" = 1 ] && "$BUN" apps/broto/src/main.ts preparar

cat > /etc/systemd/system/broto.service <<SERVICO
[Unit]
Description=broto.chat
After=network-online.target
Wants=network-online.target

[Service]
WorkingDirectory=$PASTA
ExecStart=$BUN $PASTA/apps/broto/src/main.ts iniciar --sem-abrir --porta $PORTA --dados /var/lib/broto --publico $PUBLICO
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
SERVICO
systemctl daemon-reload
systemctl enable --now broto
echo "broto.chat ligado em $PUBLICO (systemctl status broto)"

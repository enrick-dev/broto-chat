#!/bin/sh
# Mudou de lugar: o instalador de servidor agora é o instalar.sh da raiz, que baixa o servidor já
# compilado (sem Bun nem git na VPS). Este aqui só traduz as opções antigas e chama o novo.
#
#   curl -fsSL https://raw.githubusercontent.com/enrick-dev/broto-chat/main/instalar.sh | sh
set -eu
ARGS=""
while [ $# -gt 0 ]; do
  case "$1" in
    --publico)
      case "$2" in
        https://*) ARGS="$ARGS --dominio ${2#https://}" ;;
      esac
      shift 2 ;;
    --porta) ARGS="$ARGS --porta $2"; shift 2 ;;
    --sem-tela) ARGS="$ARGS --sem-tela"; shift ;;
    *) echo "opção desconhecida: $1" >&2; exit 1 ;;
  esac
done
# shellcheck disable=SC2086
curl -fsSL https://raw.githubusercontent.com/enrick-dev/broto-chat/main/instalar.sh | sh -s -- $ARGS

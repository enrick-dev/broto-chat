# A máquina dos agentes num contêiner: área de trabalho virtual, navegador e o programa que liga
# ao servidor do broto.chat. Construir na raiz do repositório:
#   docker build -f apps/maquina/Dockerfile -t broto-maquina .
FROM oven/bun:1-debian
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      tigervnc-standalone-server openbox xdotool imagemagick x11-xserver-utils \
      chromium fonts-noto fonts-noto-color-emoji ca-certificates curl git python3 \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json bun.lock ./
COPY packages/tipos packages/tipos
COPY apps/maquina apps/maquina
RUN bun install --filter @broto/maquina --production
RUN useradd -m agente && mkdir -p /dados && chown agente /dados
USER agente
ENV BROTO_RAIZ=/dados
CMD ["bun", "apps/maquina/src/main.ts"]

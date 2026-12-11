# Imagem única: o servidor serve a API e o front compilado; os dados ficam em /dados.
FROM oven/bun:1.4 AS build
WORKDIR /app
COPY . .
RUN bun install --frozen-lockfile && bun run --filter '@broto/web' build

FROM oven/bun:1.4-slim
WORKDIR /app
COPY --from=build /app /app
ENV NODE_ENV=production WEB_DIR=/app/apps/web/dist PORT=3000 DATA_DIR=/dados
VOLUME /dados
EXPOSE 3000
# Sem curl na imagem slim: o próprio bun consulta /api/health (falha se não responder 200).
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["bun", "-e", "const r = await fetch(`http://127.0.0.1:${process.env.PORT ?? 3000}/api/health`); process.exit(r.ok ? 0 : 1)"]
CMD ["bun", "apps/server/src/main.ts"]

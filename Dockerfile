# Imagem única: o servidor serve a API e o front compilado; os dados ficam em /dados.
FROM oven/bun:1.3 AS build
WORKDIR /app
COPY . .
RUN bun install --frozen-lockfile && bun run --filter '@broto/web' build

FROM oven/bun:1.3-slim
WORKDIR /app
COPY --from=build /app /app
ENV NODE_ENV=production WEB_DIR=/app/apps/web/dist PORT=3000 DATA_DIR=/dados
VOLUME /dados
EXPOSE 3000
CMD ["bun", "apps/server/src/main.ts"]

FROM node:26-bookworm-slim AS web
WORKDIR /app/client
COPY client/package*.json ./
RUN npm ci --no-audit --no-fund
COPY client/ ./
RUN npm run build

FROM node:26-bookworm-slim
WORKDIR /app/server
COPY server/package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY server/src ./src
COPY --from=web /app/client/dist /app/client/dist
USER node
EXPOSE 5000
CMD ["sh", "-c", "node src/scripts/setup-db.js && exec node src/server.js"]

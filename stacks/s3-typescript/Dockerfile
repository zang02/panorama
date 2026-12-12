# Контекст сборки — корень репозитория: docker build -f stacks/s3-typescript/Dockerfile .
# Образ содержит только API (contract/ и этот стек); статика фронтендов в него не входит —
# PROTO_DIR, WEB_DIST_DIR и MODELS_DIR задают каталоги, если API должен раздавать /proto/, /app/ и /static/models/.
FROM node:22-slim AS build
WORKDIR /app/stacks/s3-typescript
COPY stacks/s3-typescript/package*.json ./
RUN npm ci
COPY stacks/s3-typescript/ ./
# tsc -> dist/: в рабочем образе TypeScript не компилируется на лету
RUN npm run build

FROM node:22-slim
ENV NODE_ENV=production PORT=8003 ASSETS_DIR=/data/assets
WORKDIR /app/stacks/s3-typescript
COPY stacks/s3-typescript/package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/stacks/s3-typescript/dist ./dist
COPY stacks/s3-typescript/drizzle ./drizzle
COPY contract /app/contract
RUN mkdir -p /data/assets && chown -R node:node /data
USER node
VOLUME /data/assets
EXPOSE 8003
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8003)+'/api/v1/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "dist/index.js"]

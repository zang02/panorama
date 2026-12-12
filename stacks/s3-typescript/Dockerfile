# Не запускался в песочнице. Контекст сборки — корень репозитория (нужен contract/).
FROM node:22-slim
WORKDIR /app/stacks/s3-typescript
COPY stacks/s3-typescript/package*.json ./
RUN npm ci
COPY stacks/s3-typescript/ ./
COPY contract /app/contract
ENV PORT=8003 ASSETS_DIR=/data/assets
EXPOSE 8003
CMD ["npx", "tsx", "src/index.ts"]

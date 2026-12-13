# Фронтенды и шлюз: /app (React), /proto (прототип), /static/models (3D-модели), /api → бэкенд.
# Контекст сборки — корень репозитория: docker build -f deploy/web.Dockerfile .
FROM node:22-slim AS web
WORKDIR /src/web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend-proto/js/shared /src/frontend-proto/js/shared
COPY web/ ./
RUN npm run build

FROM nginx:1.27-alpine
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=web /src/web/dist /usr/share/nginx/html/app
COPY frontend-proto /usr/share/nginx/html/proto
COPY assets/models /usr/share/nginx/html/static/models
COPY assets/textures /usr/share/nginx/html/static/textures
EXPOSE 80
HEALTHCHECK --interval=10s --timeout=3s CMD wget -qO- http://127.0.0.1/healthz >/dev/null || exit 1

# Сборка из корня репозитория:  docker build -f stacks/s2-python/Dockerfile -t zhk-api-s2 .
# В образ попадают только contract/ и этот стек. Статика фронтендов (прототип, web/dist) и 3D-модели не копируются:
# при необходимости подключите их томами и задайте PROTO_DIR, WEB_DIST_DIR, MODELS_DIR.
FROM python:3.13-slim

ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 PIP_NO_CACHE_DIR=1 \
    PORT=8002 ASSETS_DIR=/data/assets FORWARDED_ALLOW_IPS=127.0.0.1

WORKDIR /srv/stacks/s2-python
COPY stacks/s2-python/requirements.txt .
RUN pip install -r requirements.txt

COPY contract /srv/contract
COPY stacks/s2-python/alembic.ini ./
COPY stacks/s2-python/migrations ./migrations
COPY stacks/s2-python/app ./app

RUN useradd --system --uid 10001 --no-create-home zhk \
    && mkdir -p /data/assets && chown zhk /data/assets
USER zhk
VOLUME /data/assets
EXPOSE 8002

HEALTHCHECK --interval=15s --timeout=3s --start-period=30s --retries=3 \
    CMD python -c "import os,urllib.request as u; u.urlopen('http://127.0.0.1:%s/api/v1/health' % os.environ.get('PORT', '8002'), timeout=2)" || exit 1

# Заголовки X-Forwarded-* обрабатывает само приложение (app/urls.py) только для адресов из FORWARDED_ALLOW_IPS,
# поэтому встроенные proxy-headers uvicorn отключены: иначе он перезаписал бы адрес клиента раньше.
CMD exec uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-8002}" --no-proxy-headers

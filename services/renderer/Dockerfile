# Сервис рендера ЖК: Blender (bpy) + Chromium для экспорта сцены.
# Сборка из корня репозитория: docker build -f services/renderer/Dockerfile .
FROM python:3.13-slim

ENV PYTHONUNBUFFERED=1 \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    REPO_ROOT=/app \
    PORT=8490 \
    RENDER_WORK_DIR=/data/render

# системные библиотеки для bpy (GL/X11-заглушки, OpenMP)
RUN apt-get update && apt-get install -y --no-install-recommends \
        libgl1 libegl1 libxi6 libxxf86vm1 libxfixes3 libxrender1 libsm6 libxkbcommon0 libgomp1 \
    && rm -rf /var/lib/apt/lists/*

COPY services/renderer/requirements.txt /tmp/requirements.txt
RUN pip install --no-cache-dir -r /tmp/requirements.txt \
    && playwright install --with-deps chromium \
    && rm -rf /var/lib/apt/lists/*

# движок прототипа и страница экспорта (frontend-proto), модели Kenney (assets/models) — в той же раскладке, что в репозитории
COPY frontend-proto/js /app/frontend-proto/js
COPY frontend-proto/vendor/three /app/frontend-proto/vendor/three
COPY frontend-proto/render /app/frontend-proto/render
COPY assets/models /app/assets/models
COPY assets/textures /app/assets/textures
COPY services/renderer/*.py /app/services/renderer/

WORKDIR /app/services/renderer
VOLUME /data/render
EXPOSE 8490
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
    CMD python -c "import os,urllib.request as u; u.urlopen('http://127.0.0.1:%s/health' % os.environ.get('PORT','8490'), timeout=4)"
CMD ["python", "service.py"]

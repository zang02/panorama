FROM python:3.13-slim
WORKDIR /srv/s2-python
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
# контракт и фронт-прототип монтируются/копируются рядом (см. docker-compose.yml)
ENV CONTRACT_DIR=/srv/contract FRONTEND_DIR=/srv/frontend-proto
EXPOSE 8002
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8002"]

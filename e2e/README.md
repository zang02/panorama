# Браузерные тесты (e2e)

Playwright (Python) + системный Chrome, WebGL через SwiftShader — работает без GPU.

```
pip install pytest playwright httpx
ZHK_SITE=http://127.0.0.1:8002 python3 -m pytest -q e2e/proto   # прототип против S2
ZHK_SITE=http://127.0.0.1:8003 python3 -m pytest -q e2e/proto   # тот же прототип против S3
ZHK_SITE=http://127.0.0.1:8003 python3 -m pytest -q e2e/web     # новый фронтенд (собранный, /app)
```

Фронтенды не зависят от бэкенда: оба набора тестов гоняются на S2 и S3 без изменений.

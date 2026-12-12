# Финальный рендер на облачной машине с GPU

Финальные кадры облёта (2 кольца × 36 кадров, 1600×900) на двух ядрах CPU идут около двух часов. На машине с
видеокартой NVIDIA Blender рендерит через OptiX или CUDA. Скорость на конкретной видеокарте здесь не измерялась:
в песочнице разработки GPU нет.

## Что нужно

- Облачная машина Linux (Ubuntu 22.04 или 24.04) с видеокартой NVIDIA и установленным драйвером.
- Docker и NVIDIA Container Toolkit. Проверка: `docker run --rm --gpus all nvidia/cuda:12.4.1-base-ubuntu22.04 nvidia-smi`.
- Около 15 ГБ диска: образ рендера с Blender и Chromium большой.

## Запуск

```bash
git clone https://github.com/zang02/panorama && cd panorama
cp .env.example .env                       # задайте JWT_SECRET и пароли
docker compose -f docker-compose.yml -f deploy/gpu.yml --profile s2 up --build -d
docker compose logs renderer | grep "\[render\]"    # после первого рендера: «GPU: OPTIX …» или «рендер на CPU»
```

Не открывайте порт 8080 в интернет. Подключайтесь через SSH-туннель:

```bash
ssh -L 8080:localhost:8080 user@<адрес-машины>
```

После этого на своём компьютере откройте http://localhost:8080/app/admin, раздел «Рендер», и запустите кадры
качества «Финал». Прогресс виден в списке задач. Когда задача готова, кадры появляются в фото-режиме витрины
(http://localhost:8080/app/, вкладка «Фото»).

## Если GPU не подхватился

- `RENDER_DEVICE` в `deploy/gpu.yml` можно задать явно: `OPTIX`, `CUDA`, `HIP` (AMD) или `CPU`.
- В логе `видеокарта … не найдена — рендер на CPU` означает одно из двух: контейнер не видит GPU (проверьте NVIDIA
  Container Toolkit) или драйвер не подходит сборке Blender 5.3.

## После показа

Машину с GPU можно остановить: кадры хранятся в томе `assets` бэкенда. Для постоянного хостинга нужен обычный
облачный сервер без GPU; рендер можно оставить на отдельной GPU-машине, указав её адрес в `RENDERER_URL`.

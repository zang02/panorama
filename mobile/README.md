# mobile/ — оболочка Capacitor

Подробно: `docs/mobile.md`. Коротко:

    cd mobile && npm install
    npm run cap:sync        # собирает web (VITE_NATIVE=1) и копирует в оболочку
    npm run cap:android     # создаёт android/ при первом запуске и открывает Android Studio
    npm run cap:ios         # только на macOS: создаёт ios/ и открывает Xcode

`android/` и `ios/` в репозиторий не добавляются (см. `.gitignore`).

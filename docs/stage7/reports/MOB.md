# Отчёт MOB — мобильное приложение (этап 7)

**Сделано**
- Мобильный интерфейс (`web/src/showcase/ui/Mobile.tsx`, `Sheet.tsx`, `ShowcasePage.tsx`): раскладка до 1023 px и телефон на боку; нижняя шторка (свёрнута/половина/полная), фильтры отдельным листом с «Показать N», карточка на весь экран с «Поделиться», нижняя таб-панель 3D/Фото/Этаж/Паркинг, инфраструктура свёрнута, цели ≥ 44 px, safe-area (`viewport-fit=cover`, переменные `--sat/--sab/--sal/--sar`). Без hover: первое касание — план и цена, второе — карточка; двойной тап по пустому месту сбрасывает камеру; сцена центрируется над шторкой. Десктоп ≥ 1024 px не менялся.
- Производительность (`lib/quality.ts`): профили low/mid/high, `?q=`, «Экономия» (1k без нормалей, меньше теней/деревьев), dpr ≤ 1.5 на мобильных, авто-снижение по FPS (только телефон, режим «Авто»), таймаут и фолбэк на процедурные текстуры, обработка потери WebGL-контекста.
- PWA: manifest (ru, иконки 192/512/maskable из собственной эмблемы, `web/scripts/gen_icons.py`), `sw.js` (оболочка, `/assets` и текстуры cache-first, API network-first, авторизованные запросы не кэшируются), `offline.html`; nginx — заголовки для sw/manifest.
- Capacitor (`mobile/`): `kz.zhk.panorama`, «ЖК Панорама», `server.url` из `CAP_SERVER_URL`, `VITE_API_BASE`, плагины StatusBar/SplashScreen/Share; `android/ios` в `.gitignore`. `npx cap sync` без платформ проходит. CI: `.github/workflows/android.yml`. Документ `docs/mobile.md`.
- Тесты `e2e/web/test_web_mobile.py` (iPhone 13, Pixel 7, планшет, ландшафт): 30 passed. Прежние 50: 48 passed сразу, 2 упали из-за `clients.claim()` в SW (подмена route-моков); claim убран, оба проходят. Скриншоты — `/home/claude/shots/s7/`.

**Не проверено**
Реальные устройства (жесты, FPS, чёлка, Safari/WebKit), сборка APK/AAB и iOS, `cap add`. Модуль `frontend-proto/js/shared` использует абсолютные `/static/...` (вне зоны) — при API на другом домене модели района в оболочке могут не загрузиться.

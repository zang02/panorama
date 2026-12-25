# Мобильное приложение «ЖК Панорама»

Приложение — та же React-витрина (`web/`, 3D на React Three Fiber), адаптированная под телефон, плюс PWA и оболочка Capacitor для Android и iOS. Отдельного кода под платформы нет: оболочка только упаковывает веб-сборку.

## Что внутри

| Слой | Где | Что делает |
| --- | --- | --- |
| Мобильный интерфейс | `web/src/showcase/ui/Mobile.tsx`, `Sheet.tsx`, `ShowcasePage.tsx` | нижняя шторка (свёрнута/половина/полная), фильтры отдельным листом, карточка на весь экран, нижняя таб-панель 3D/Фото/Этаж/Паркинг, инфраструктура свёрнута |
| Качество 3D | `web/src/lib/quality.ts` | профили low/mid/high, `?q=low\|mid\|high`, «Экономия», авто-снижение по FPS |
| PWA | `web/public/manifest.webmanifest`, `sw.js`, `offline.html`, `icons/` | установка на экран «Домой», офлайн-оболочка и кэш текстур |
| Оболочка | `mobile/` | Capacitor 7: `kz.zhk.panorama`, плагины StatusBar, SplashScreen, Share |
| Демо без сервера | `web/src/demo/server.ts`, `web/demo/api.json.gz` | `VITE_DEMO=1`: API отвечает из снимка данных, правки — на устройстве |
| CI | `.github/workflows/android.yml`, `ios.yml`, `pages.yml` | отладочный APK, IPA без подписи, демо на GitHub Pages; все — запуск вручную |

Мобильная раскладка включается при ширине окна до 1023 px (телефон, планшет в портрете) и для телефона на боку (высота до 500 px, сенсорный ввод). Шире — прежний десктопный вид. Касание по квартире в 3D, на этаже или на кадре показывает план и цену, повторное (или кнопка) открывает карточку; hover не нужен. Жесты в 3D: один палец вращает, два — зум и сдвиг, двойной тап по пустому месту сбрасывает камеру.

## Попробовать на iPhone

Мобильная версия — это сама витрина, отдельный репозиторий не нужен. Виртуальная машина с macOS тоже: без ускорения графики 3D в ней не оценить, а лицензия Apple разрешает её только на Mac.

**1. Через Safari, бесплатно, без Mac (рекомендуем).**

1. GitHub → репозиторий `panorama` → Settings → Pages → Source: **GitHub Actions** (один раз).
2. Actions → **pages** → Run workflow. Через 2–3 минуты в запуске появится адрес вида `https://zang02.github.io/panorama/`.
3. На iPhone (iOS 16.4 и новее) откройте адрес в Safari, дождитесь модели.
4. «Поделиться» → **На экран «Домой»** → Добавить. Приложение открывается с иконки на весь экран и после второго запуска работает без сети.

Сайт публичный: его откроет любой, у кого есть ссылка (поисковикам индексация запрещена). Заявки и правки админки остаются на устройстве, до застройщика не доходят. Админка: настройки вида → «Админ-панель», пароль не нужен.

**2. Как настоящее приложение (IPA), бесплатно, на 7 дней.**

1. Actions → **ios** → Run workflow → скачайте `zhk-panorama-ipa` и распакуйте.
2. На Windows поставьте iTunes с сайта Apple и Sideloadly, подключите iPhone кабелем.
3. Перетащите `zhk-panorama.ipa` в Sideloadly, укажите свой Apple ID (лучше отдельный), нажмите Start.
4. На iPhone: Настройки → Основные → VPN и управление устройством → доверять своему Apple ID; Настройки → Конфиденциальность и безопасность → Режим разработчика.

С бесплатным Apple ID подпись живёт 7 дней, затем установку повторяют. Раздача покупателям — TestFlight или App Store, 99 $ в год.

Сборку демо у себя проверяет `cd web && VITE_DEMO=1 npm run build && python3 -m http.server 8080 -d dist-demo` → `http://localhost:8080`. После изменения сидов обновите снимок: `python3 web/scripts/demo_snapshot.py http://127.0.0.1:8002`.

## Адреса и настройка сборки

- Веб (`/app/`): ничего не нужно, `/api` и `/static` отдаёт тот же сервер.
- Встроенная сборка для оболочки: `VITE_NATIVE=1` (hash-роутер, относительные пути, результат в `web/dist-native`) и `VITE_API_BASE=https://ваш-сервер` — адрес бэкенда, который отдаёт `/api/v1`, `/static/textures`, `/static/models`. Бэкенду нужен CORS для `https://localhost` и `capacitor://localhost`.
- `VITE_PUBLIC_URL` — публичный адрес сайта для кнопки «Поделиться» (в оболочке `location.origin` — это localhost).
- Режим разработки оболочки против живого vite: `CAP_SERVER_URL=http://<IP компьютера>:5173/app/ npm run cap:sync`.

Известное ограничение: модуль объектов района `frontend-proto/js/shared` (общий с прототипом) ходит за моделями по абсолютным путям `/static/...`; при `VITE_API_BASE` на другом домене эти модели в оболочке подтянутся только если сервер доступен по тому же origin либо путь будет доработан в общем модуле (вне зоны мобильного приложения).

## Сборка Android (APK/AAB)

Локально нужны Node 22, JDK 21 и Android Studio (или SDK + Gradle).

    cd mobile && npm install
    VITE_API_BASE=https://zhk.example.kz npm run cap:sync
    npm run cap:android          # первый раз создаёт android/ (npx cap add android) и открывает Android Studio

Отладочный APK: `cd mobile/android && ./gradlew assembleDebug` → `app/build/outputs/apk/debug/app-debug.apk`.

**Без своей машины:** GitHub → Actions → `android` → Run workflow (в поле можно указать адрес API; либо задать переменную репозитория `ZHK_API_BASE`) или тег `mobile-v0.1.0`. Артефакт `zhk-panorama-debug-apk` скачивается из запуска. Секреты не нужны; workflow собирает только debug-APK.

**Релиз (AAB для Google Play):**
1. Создайте ключ загрузки: `keytool -genkeypair -v -keystore upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000` и храните его вне репозитория.
2. В `mobile/android/app/build.gradle` добавьте `signingConfigs.release` (storeFile, пароли из `~/.gradle/gradle.properties`) и привяжите к `buildTypes.release`. Папка `android/` не коммитится, поэтому настройки подписи — у вас локально или в секретах CI.
3. `./gradlew bundleRelease` → `app/build/outputs/bundle/release/app-release.aab`.
4. Включите Play App Signing в консоли и загрузите AAB. Версии повышайте в `versionCode`/`versionName`.

## Сборка iOS

Нужен Mac с Xcode.

    cd mobile && npm install && npm run cap:ios     # создаёт ios/, открывает Xcode

В Xcode: выберите Team (Apple ID), Bundle Identifier `kz.zhk.panorama`, запустите на симуляторе или устройстве. Для TestFlight/App Store: Product → Archive → Distribute App (подпись и профили управляет Xcode, «Automatically manage signing»). Без Mac — workflow `ios` (IPA без подписи, см. «Попробовать на iPhone»).

## Иконки и заставка

Эмблема собственная (`web/public/icons/emblem.svg`), PNG для PWA генерирует `python3 web/scripts/gen_icons.py`. Для нативных иконок и заставки можно взять эти же файлы: `npx @capacitor/assets generate --iconBackgroundColor '#0a0f1e'` из `mobile/resources/` (положите туда `icon-only.png` 1024×1024 из эмблемы).

## Что бесплатно, что платно

| | Стоимость |
| --- | --- |
| Capacitor, плагины, React, GitHub Actions (публичный репозиторий; в частном есть бесплатный лимит минут), Android Studio, Xcode | бесплатно |
| Отладочный APK, установка на свои устройства, PWA | бесплатно |
| Google Play Console | 25 $ разово |
| Apple Developer Program (TestFlight, App Store; установка на устройство без него живёт 7 дней) | 99 $ в год |
| Mac для сборки iOS | не обязателен: в публичном репозитории macOS-раннеры GitHub бесплатны; для отладки в Xcode Mac нужен |
| Свой сервер и домен (HTTPS обязателен для PWA и API) | по тарифу хостинга |

## PWA на телефоне

Откройте `https://сервер/app/` в Chrome/Safari → «Установить приложение»/«На экран Домой». Service worker работает только по HTTPS (на localhost — тоже). Кэш: оболочка и `/app/assets/*` (сначала кэш), текстуры и модели `/static/*` (сначала кэш, не сбрасывается при обновлении), `/api/*` (сначала сеть, офлайн — последний ответ; запросы с авторизацией админки не кэшируются). Без сети открывается кэшированная оболочка и последние загруженные данные; совсем без кэша — `offline.html`.

## Качество 3D

`?q=low|mid|high` фиксирует уровень (авто-снижение выключено). Без параметра: десктоп — high без авто-снижения, телефон — mid с авто-снижением: если при движении камеры средняя частота кадров ниже ~26 дважды подряд (по 30 кадров), уровень падает на ступень (high → mid → low). Профили: dpr (мобильный не выше 1.5), тени (2048/1024/выкл.), карты нормалей, плотность деревьев и машин. «Экономия» (меню настроек, `?eco=1`) — текстуры 1k без нормалей, dpr ≤ 1.25, тени ≤ 512, меньше деревьев. При ошибке или таймауте загрузки фото-текстур остаются процедурные; `?tex=0` отключает фото-текстуры совсем. Потеря WebGL-контекста обрабатывается (перерисовка после восстановления).

## Проверки

`e2e/web/test_web_mobile.py` (эмуляция iPhone 13 и Pixel 7 в Chrome, планшет 820×1180, телефон на боку): шторка, фильтр «4 комнаты», карточка, таб-панель, касание-предпросмотр, цели ≥ 44 px, нет горизонтального скролла, manifest, service worker, офлайн, `?q=`, «Экономия». `e2e/web/test_web_demo.py` — демо-сборка из подпапки, заявка, админка, работа без сети. Не проверено: реальные устройства (жесты, FPS, безопасные зоны, Safari/WebKit), сборка APK/AAB, запуск workflow `ios` и `pages`.

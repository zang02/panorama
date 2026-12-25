"""Общие фикстуры браузерных тестов (Playwright + системный Chrome, WebGL через SwiftShader).

Переменные окружения:
  ZHK_SITE   — адрес сайта бэкенда, например http://127.0.0.1:8002 (страницы /proto/, /app/, API /api/v1)
  ZHK_WEB    — адрес фронтенда для web-тестов (по умолчанию ZHK_SITE + /app; для vite dev — http://127.0.0.1:5173/app)
  ZHK_CHROME — путь к Chrome (по умолчанию /usr/bin/google-chrome)
  ZHK_SHOTS  — папка для скриншотов при падении (по умолчанию /tmp/zhk-shots)
"""
import os, pathlib, pytest, httpx
from playwright.sync_api import sync_playwright

SITE = os.environ.get('ZHK_SITE', 'http://127.0.0.1:8002').rstrip('/')
WEB = os.environ.get('ZHK_WEB', SITE + '/app').rstrip('/')
API = SITE + '/api/v1'
SHOTS = pathlib.Path(os.environ.get('ZHK_SHOTS', '/tmp/zhk-shots'))
# папки для снимков, которые тесты сохраняют по ходу (этапы 4–11)
for _d in ('b2', 's4', 's5', 's6', 's7', 's8', 's8b', 's9', 's10', 's11'):
    pathlib.Path('/tmp/zhk-shots', _d).mkdir(parents=True, exist_ok=True)
ADMIN = (os.environ.get('ZHK_ADMIN_EMAIL', 'admin@example.com'), os.environ.get('ZHK_ADMIN_PASSWORD', 'admin12345'))
EDITOR = (os.environ.get('ZHK_EDITOR_EMAIL', 'editor@example.com'), os.environ.get('ZHK_EDITOR_PASSWORD', 'editor12345'))


@pytest.fixture(scope='session')
def api():
    with httpx.Client(base_url=API, timeout=30) as c:
        yield c


def token(api, who=ADMIN):
    r = api.post('/auth/login', json={'email': who[0], 'password': who[1]})
    r.raise_for_status()
    return r.json()['token']


@pytest.fixture(scope='session')
def admin_h(api):
    return {'Authorization': 'Bearer ' + token(api, ADMIN)}


@pytest.fixture(scope='session')
def browser():
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=os.environ.get('ZHK_CHROME', '/usr/bin/google-chrome'),
                              args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        yield b
        b.close()


@pytest.fixture()
def page(browser, request):
    ctx = browser.new_context(viewport={'width': 1440, 'height': 900}, locale='ru-RU', reduced_motion='reduce')  # движение машин и людей стоит: кадры и тесты детерминированы
    pg = ctx.new_page()
    pg.errors = []  # ошибки консоли и необработанные исключения страницы
    pg.on('console', lambda m: m.type == 'error' and pg.errors.append(m.text[:300]))
    pg.on('pageerror', lambda e: pg.errors.append('uncaught: ' + str(e)[:300]))
    yield pg
    if getattr(request.node, 'rep_call', None) and request.node.rep_call.failed:
        SHOTS.mkdir(parents=True, exist_ok=True)
        pg.screenshot(path=str(SHOTS / f'{request.node.name}.png'))
    ctx.close()


@pytest.hookimpl(hookwrapper=True)
def pytest_runtest_makereport(item, call):
    outcome = yield
    rep = outcome.get_result()
    setattr(item, 'rep_' + rep.when, rep)


def real_errors(errors):
    """Ошибки страницы без шума внешних сетей (шрифты/CDN в песочнице недоступны) и favicon."""
    noise = ('fonts.googleapis', 'fonts.gstatic', 'favicon', 'ERR_TUNNEL_CONNECTION_FAILED', 'ERR_CONNECTION')
    return [e for e in errors if not any(n in e for n in noise)]

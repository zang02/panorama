"""Общие помощники и фикстуры тестов прототипа на API (импортируются в тестовые модули): адреса страниц, данные ЖК «Аврора» из API, вход в админку."""
import pytest
from conftest import SITE, ADMIN, real_errors  # noqa: F401  (общие фикстуры e2e/conftest.py)

PROTO = SITE + '/proto/'
READY = 'body[data-ready]'
LOAD_TIMEOUT = 180_000


@pytest.fixture(scope='session')
def cx(api):
    """Первый ЖК из API (демо-ЖК «Аврора»)."""
    return api.get('/complexes').json()[0]


@pytest.fixture(scope='session')
def all_units(api, cx):
    """Все объекты ЖК постранично."""
    items, offset = [], 0
    while True:
        page = api.get(f"/complexes/{cx['id']}/units", params={'limit': 500, 'offset': offset}).json()
        items += page['items']
        offset += len(page['items'])
        if not page['items'] or offset >= page['total']:
            return items


@pytest.fixture(scope='session')
def programs(api):
    return {p['id']: p for p in api.get('/mortgage/programs').json()}


def open_page(page, path, timeout=LOAD_TIMEOUT):
    page.goto(PROTO + path)
    page.wait_for_selector(READY, state='attached', timeout=timeout)
    return page


def admin_login(page, who=ADMIN):
    """Открыть админку и войти через форму."""
    open_page(page, 'admin.html')
    page.fill('#login-email', who[0])
    page.fill('#login-pass', who[1])
    page.click('#login-btn')
    page.wait_for_selector('#login-modal', state='hidden')
    return page


def pick_unit(units, **want):
    """Первый объект с нужными полями (category, status) — предпочитаем с несколькими ипотечными программами."""
    found = [u for u in units if all(u.get(k) == v for k, v in want.items())]
    assert found, f'в данных нет объекта {want}'
    return max(found, key=lambda u: len(u['mortgage']))

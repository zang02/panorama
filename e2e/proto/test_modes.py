"""Режимы данных (демо без API) и модели района (GLB)."""
import re
import urllib.request
from conftest import SITE, real_errors
from proto_helpers import open_page, cx, all_units  # noqa: F401
import pytest


def test_demo_mode_without_api(page):
    api_calls = []
    page.on('request', lambda r: '/api/v1/' in r.url and not r.url.endswith('/health') and api_calls.append(r.url))
    page.route('**/api/v1/health', lambda r: r.fulfill(status=404, content_type='application/json',
                                                       body='{"error":{"code":"not_found","message":"x"}}'))
    open_page(page, 'index.html')
    assert page.get_attribute('#mode-badge', 'data-mode') == 'demo'
    assert 'Демо' in page.inner_text('#mode-badge')
    total = page.evaluate('state.active.units.length')
    assert total > 0 and int(page.inner_text('#f-count')) == total
    assert page.evaluate("!!document.querySelector('#stage canvas')")
    # карточка: в демо-режиме заявка бронирует объект в localStorage
    uid = page.evaluate("state.active.units.find(u => u.status === 'free' && u.category === 'apartment').id")
    page.evaluate('id => selectUnit(id)', uid)
    page.fill('#lead-form [name=name]', 'Демо')
    page.fill('#lead-form [name=phone]', '+7 900 123-45-67')
    page.click('#lead-form button[type=submit]')
    page.wait_for_function("document.getElementById('toast-m').textContent.includes('бронь')")
    assert page.evaluate("id => JSON.parse(localStorage.getItem(APP.STORE)).complexes[0].units.find(u => u.id === id).status", uid) == 'reserved'
    assert api_calls == []
    assert [e for e in real_errors(page.errors) if '404' not in e] == []


def test_admin_demo_mode_has_no_login(page):
    page.route('**/api/v1/health', lambda r: r.fulfill(status=404, content_type='application/json', body='{}'))
    open_page(page, 'admin.html')
    assert page.get_attribute('body', 'data-mode') == 'demo'
    assert not page.is_visible('#login-modal') and not page.is_visible('#user-box')
    assert not page.is_visible('#t-leads')
    before = page.evaluate('state.active.units.length')
    page.click('#t-build')
    page.click('button:has-text("Жилой")')
    assert page.evaluate('state.active.buildings.length') == 4
    assert page.evaluate('state.active.units.length') > before
    assert page.evaluate('APP.load().active.buildings.length') == 4  # сохранено в localStorage


def _engine_supports_models():
    html = urllib.request.urlopen(SITE + '/proto/index.html').read().decode()
    return 'js/scene/models.js' in html or re.search(r'<script src="[^"]*[Mm]odels?[^"]*\.js">', html) is not None


def test_env_object_with_model_loads_glb(page, api, cx, admin_h):
    if not _engine_supports_models():
        pytest.skip('движок прототипа (зона R) ещё не подключает модели Kenney в index.html')
    key = 'kenney-city-commercial/building-n'
    env = api.post(f"/complexes/{cx['id']}/env", headers=admin_h,
                   json={'type': 'hospital', 'name': 'Тест GLB', 'x': -40, 'z': 30, 'model': key})
    assert env.status_code == 201, env.text
    glb = []
    page.on('response', lambda r: r.url.endswith('.glb') and glb.append((r.status, r.url)))
    try:
        open_page(page, 'index.html')
        page.wait_for_timeout(8000)
        assert any(s == 200 and 'building-n.glb' in u for s, u in glb), glb
        assert real_errors(page.errors) == []
    finally:
        api.delete(f"/env/{env.json()['id']}", headers=admin_h)


def test_admin_model_picker_for_env(page, api, cx, admin_h):
    """Выбор 3D-модели в админке пишет поле model и показывает превью из previews/."""
    from proto_helpers import admin_login
    env = api.post(f"/complexes/{cx['id']}/env", headers=admin_h,
                   json={'type': 'shop', 'name': 'Тест выбор модели', 'x': -40, 'z': -30}).json()
    try:
        admin_login(page)
        page.click('#t-env')
        sel = page.locator(f'select[data-model="{env["id"]}"]')
        sel.wait_for()
        sel.select_option('kenney-city-commercial/building-c')
        page.wait_for_selector(f'[data-env="{env["id"]}"] img[src$="previews/building-c.png"]')
        assert api.get(f"/complexes/{cx['id']}").json()['env'] and \
            [e for e in api.get(f"/complexes/{cx['id']}").json()['env'] if e['id'] == env['id']][0]['model'] == 'kenney-city-commercial/building-c'
        assert page.evaluate("""() => new Promise(r => { const i = document.querySelector('img[src$="previews/building-c.png"]');
            r(i.complete && i.naturalWidth > 0); })""")
    finally:
        api.delete(f"/env/{env['id']}", headers=admin_h)

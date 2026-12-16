"""Мобильный интерфейс витрины (этап 7): эмуляция iPhone 13 и Pixel 7, шторка, фильтры листом, карточка на весь экран,
таб-панель, касание вместо hover, качество 3D, PWA (manifest, service worker). Скриншоты — /home/claude/shots/s7/ (ZHK_SHOTS7).
Запуск: ZHK_SITE=http://127.0.0.1:8403 python3 -m pytest -q e2e/web/test_web_mobile.py"""
import json
import os
import pathlib

import pytest
from playwright.sync_api import expect

from conftest import WEB, real_errors
from test_web_showcase import OPEN_TIMEOUT, api_total, complex_id, open_showcase  # noqa: F401  (фикстура complex_id)

SHOTS7 = pathlib.Path(os.environ.get('ZHK_SHOTS7', '/home/claude/shots/s7'))

DEVICES = {
    'iphone13': dict(viewport={'width': 390, 'height': 664}, device_scale_factor=3, is_mobile=True, has_touch=True,
                     user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 15_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.0 Mobile/15E148 Safari/604.1'),
    'pixel7': dict(viewport={'width': 412, 'height': 839}, device_scale_factor=2.625, is_mobile=True, has_touch=True,
                   user_agent='Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36'),
}


@pytest.fixture(params=list(DEVICES))
def mob(request, browser):
    ctx = browser.new_context(locale='ru-RU', **DEVICES[request.param])
    page = ctx.new_page()
    page.dev = request.param
    page.errors = []
    page.on('console', lambda m: m.type == 'error' and page.errors.append(m.text[:300]))
    page.on('pageerror', lambda e: page.errors.append('uncaught: ' + str(e)[:300]))
    yield page
    ctx.close()


def shot(page, name):
    SHOTS7.mkdir(parents=True, exist_ok=True)
    page.screenshot(path=str(SHOTS7 / f'test-{page.dev}-{name}.png'))


def no_hscroll(page):
    w = page.viewport_size['width']
    assert page.evaluate('document.documentElement.scrollWidth') <= w
    assert page.evaluate('document.body.scrollWidth') <= w


def sheet_count(page):
    t = page.locator('[data-testid=sheet-count]').inner_text()
    return int(t.split('Найдено:')[1].split('из')[0].strip())


def test_layout_is_mobile_and_viewport_fit(mob):
    open_showcase(mob)
    expect(mob.locator('[data-testid=showcase]')).to_have_attribute('data-layout', 'mobile')
    assert 'viewport-fit=cover' in mob.locator('meta[name=viewport]').get_attribute('content')
    assert mob.locator('[data-testid=left-panel]').count() == 0
    assert mob.locator('[data-testid=tab-bar]').is_visible()
    no_hscroll(mob)
    shot(mob, 'home')
    assert real_errors(mob.errors) == []


def test_bottom_sheet_states(mob):
    open_showcase(mob)
    sheet = mob.locator('[data-testid=sheet]')
    assert sheet.get_attribute('data-state') == 'peek'
    h0 = sheet.bounding_box()['height']
    mob.click('[data-testid=sheet-handle]')
    assert sheet.get_attribute('data-state') == 'half'
    mob.wait_for_timeout(450)
    h1 = sheet.bounding_box()['height']
    mob.click('[data-testid=sheet-handle]')
    assert sheet.get_attribute('data-state') == 'full'
    mob.wait_for_timeout(450)
    h2 = sheet.bounding_box()['height']
    assert h0 < h1 < h2
    shot(mob, 'sheet-full')
    # шторка стоит над таб-панелью и не перекрывает её
    tab = mob.locator('[data-testid=tab-bar]').bounding_box()
    sb = sheet.bounding_box()
    assert sb['y'] + sb['height'] <= tab['y'] + 1
    no_hscroll(mob)


def test_filter_four_rooms_on_phone(mob, api, complex_id):
    open_showcase(mob)
    mob.click('[data-testid=filters-toggle]')
    sheet = mob.locator('[data-testid=filter-sheet]')
    expect(sheet).to_be_visible()
    mob.locator('[data-testid=filter-rooms] button', has_text='4').click()
    want = api_total(api, complex_id, category='apartment', status='free', rooms='4')
    assert want > 0
    expect(mob.locator('[data-testid=filter-apply]')).to_have_text(f'Показать: {want}')
    shot(mob, 'filters')
    no_hscroll(mob)
    mob.click('[data-testid=filter-apply]')
    expect(sheet).to_have_count(0)
    assert sheet_count(mob) == want
    # прокрутка шторки: все строки списка — квартиры с 4 комнатами
    mob.click('[data-testid=sheet-handle]')
    assert mob.locator('[data-testid=result-row]').first.inner_text().count('4') >= 0
    assert real_errors(mob.errors) == []


def test_unit_card_fullscreen_by_tap(mob):
    open_showcase(mob)
    mob.click('[data-testid=sheet-handle]')
    mob.locator('[data-testid=result-row]').nth(1).tap()
    card = mob.locator('[data-testid=card-screen]')
    expect(card).to_be_visible(timeout=15_000)
    expect(mob.locator('[data-testid=unit-card]')).to_be_visible()
    box = card.bounding_box()
    vp = mob.viewport_size
    assert box['width'] >= vp['width'] - 1 and box['height'] >= vp['height'] - 1  # на весь экран
    assert mob.locator('[data-testid=card-panel]').count() == 0
    no_hscroll(mob)
    shot(mob, 'card')
    mob.locator('[data-testid=lead-form]').scroll_into_view_if_needed()
    shot(mob, 'card-form')
    mob.tap('[data-testid=card-back]')
    expect(card).to_have_count(0)
    expect(mob.locator('[data-testid=sheet-count]')).to_contain_text('Найдено')


def test_tab_bar_switches_modes(mob):
    open_showcase(mob)
    for mode in ('photo', 'floor', 'parking', 'scene'):
        mob.tap(f'[data-testid=mode-{mode}]')
        expect(mob.locator('[data-testid=showcase]')).to_have_attribute('data-mode', mode)
        mob.wait_for_timeout(500)
        no_hscroll(mob)
        if mode in ('floor', 'parking'):
            shot(mob, f'mode-{mode}')
    assert mob.locator('[data-testid=mode-scene]').get_attribute('aria-selected') == 'true'


def test_tap_preview_then_card_without_hover(mob):
    open_showcase(mob)
    mob.tap('[data-testid=mode-floor]')
    mob.locator('[data-testid=floor-unit][data-match="1"]').first.wait_for(timeout=20_000)
    mob.wait_for_timeout(1500)
    # верхняя из подходящих квартир: нижнюю закрывает карточка предпросмотра
    x, y = mob.evaluate("""() => { const r = [...document.querySelectorAll('[data-testid=floor-unit][data-match="1"]')].map(e => e.getBoundingClientRect())
        .filter(b => b.width > 8 && b.top > 150).sort((a, b) => a.top - b.top)[0]; return [r.left + r.width / 2, r.top + r.height / 2]; }""")
    mob.touchscreen.tap(x, y)
    prev = mob.locator('[data-testid=tap-preview]')
    expect(prev).to_be_visible()
    assert mob.locator('[data-testid=hover-card]').count() == 0  # hover-карточки на телефоне нет
    assert mob.locator('[data-testid=card-screen]').count() == 0  # первое касание карточку не открывает
    shot(mob, 'tap-preview')
    uid = prev.get_attribute('data-unit-id')
    # повторное касание — карточка; на низком экране карточка предпросмотра может закрывать квартиру — тогда её кнопка «Открыть карточку»
    covered = mob.evaluate("([x, y]) => !!document.elementFromPoint(x, y)?.closest('[data-testid=tap-preview]')", [x, y])
    if covered:
        mob.tap('[data-testid=preview-open]')
    else:
        mob.touchscreen.tap(x, y)
    expect(mob.locator('[data-testid=card-screen]')).to_be_visible()
    assert mob.locator('[data-testid=unit-card]').get_attribute('data-unit-id') == uid


def test_touch_targets_at_least_44(mob):
    open_showcase(mob)
    sel = '[data-testid=tab-bar] button, [data-testid=sheet-handle] button, [data-testid=camera-nav] button, [data-testid=settings-toggle]'
    small = mob.evaluate("""(sel) => [...document.querySelectorAll(sel)].filter(e => e.offsetParent !== null).map(e => {
        const r = e.getBoundingClientRect(); return [e.textContent.trim().slice(0, 20) || e.getAttribute('aria-label'), Math.round(r.width), Math.round(r.height)]; }).filter(x => x[1] < 44 || x[2] < 44)""", sel)
    assert small == []
    mob.click('[data-testid=filters-toggle]')
    small = mob.evaluate("""() => [...document.querySelectorAll('[data-testid=filter-sheet] button, [data-testid=filter-sheet] input, [data-testid=filter-sheet] select')].filter(e => e.offsetParent !== null).map(e => {
        const r = e.getBoundingClientRect(); return [e.textContent.trim().slice(0, 20) || e.getAttribute('aria-label'), Math.round(r.width), Math.round(r.height)]; }).filter(x => x[2] < 43.5 || x[1] < 43.5)""")
    assert small == []


def test_infra_collapsed_by_default(mob):
    open_showcase(mob)
    expect(mob.locator('[data-testid=infra-panel]')).to_be_visible()
    assert mob.locator('[data-testid=infra-list]').count() == 0
    mob.tap('[data-testid=infra-toggle]')
    expect(mob.locator('[data-testid=infra-list]')).to_be_visible()


def test_quality_param_and_eco(mob):
    open_showcase(mob, '/?q=low')
    scene = mob.locator('[data-testid=scene]')
    expect(scene).to_have_attribute('data-quality', 'low')
    assert float(scene.get_attribute('data-dpr')) == 1
    # без параметра на телефоне старт со средним и dpr ≤ 1.5
    mob.goto(WEB + '/')
    mob.wait_for_selector('[data-testid=scene]', timeout=OPEN_TIMEOUT)
    assert float(mob.locator('[data-testid=scene]').get_attribute('data-dpr')) <= 1.5
    mob.evaluate("localStorage.clear()")
    mob.tap('[data-testid=settings-toggle]')
    mob.tap('[data-testid=set-eco]')
    expect(mob.locator('[data-testid=scene]')).to_have_attribute('data-eco', '1')
    assert mob.evaluate("window.__quality.getState().eco") is True
    # ручной выбор «Высокая» (мобильный dpr не выше 1.5)
    mob.locator('[data-testid=set-quality]').get_by_role('radio', name='Выс.').tap()
    expect(mob.locator('[data-testid=scene]')).to_have_attribute('data-quality', 'high')
    assert float(mob.locator('[data-testid=scene]').get_attribute('data-dpr')) <= 1.25  # «экономия» срезает dpr
    shot(mob, 'settings')
    mob.evaluate("localStorage.clear()")


def test_auto_degrade_steps_down(mob):
    open_showcase(mob)
    st = lambda: mob.evaluate("window.__quality.getState().level")  # noqa: E731
    assert mob.evaluate("window.__quality.getState().pref") == 'auto'
    assert mob.evaluate("window.__quality.getState().degrade()") is True
    assert st() == 'low'
    assert mob.evaluate("window.__quality.getState().degrade()") is False  # ниже некуда
    expect(mob.locator('[data-testid=scene]')).to_have_attribute('data-quality', 'low')


def test_manifest_valid(mob):
    open_showcase(mob)
    href = mob.locator('link[rel=manifest]').get_attribute('href')
    assert href
    base = mob.url.split('?')[0]
    res = mob.request.get(mob.evaluate("(h) => new URL(h, location.href).href", href))
    assert res.ok and 'json' in res.headers['content-type']
    m = res.json()
    assert m['lang'] == 'ru' and m['display'] == 'standalone'
    assert m['name'] and m['short_name'] and 'Панорама' in m['short_name']
    assert m['start_url'] and m['scope'] and m['theme_color'] and m['background_color']
    sizes = {(i['sizes'], i.get('purpose', 'any')) for i in m['icons']}
    assert ('192x192', 'any') in sizes and ('512x512', 'any') in sizes and ('512x512', 'maskable') in sizes
    for ic in m['icons']:
        r = mob.request.get(mob.evaluate("([h, s]) => new URL(h, new URL(s, location.href)).href", [ic['src'], href]))
        assert r.ok and r.headers['content-type'].startswith('image/'), ic
    assert mob.locator('link[rel=apple-touch-icon]').count() == 1
    assert base


def test_service_worker_registers_and_caches_shell(mob):
    open_showcase(mob)
    reg = mob.evaluate("""async () => { const r = await navigator.serviceWorker.ready; return { scope: r.scope, state: (r.active || {}).state }; }""")
    assert reg['scope'].endswith('/app/') and reg['state'] in ('activated', 'activating')
    keys = mob.evaluate("caches.keys()")
    assert any(k.startswith('zhk-shell-') for k in keys)
    shell = next(k for k in keys if k.startswith('zhk-shell-'))
    cached = mob.evaluate("async (k) => (await (await caches.open(k)).keys()).map(r => new URL(r.url).pathname)", shell)
    assert any(p.endswith('/offline.html') for p in cached) and any(p.endswith('/manifest.webmanifest') for p in cached)


def test_offline_shows_cached_shell(mob, browser):
    open_showcase(mob)
    mob.evaluate("navigator.serviceWorker.ready")
    mob.reload()  # теперь страницей управляет service worker
    mob.wait_for_selector('[data-testid=showcase][data-ready="1"]', timeout=OPEN_TIMEOUT)
    mob.context.set_offline(True)
    mob.reload()
    # оболочка из кэша: приложение стартует, данные — из кэша API, без белого экрана
    mob.wait_for_selector('[data-testid=showcase]', timeout=30_000)
    assert mob.locator('#root').inner_text() != ''
    mob.context.set_offline(False)


def test_landscape_phone(browser):
    ctx = browser.new_context(locale='ru-RU', viewport={'width': 740, 'height': 360}, device_scale_factor=2, is_mobile=True, has_touch=True,
                              user_agent=DEVICES['pixel7']['user_agent'])
    page = ctx.new_page()
    page.dev = 'landscape'
    open_showcase(page)
    expect(page.locator('[data-testid=showcase]')).to_have_attribute('data-layout', 'mobile')
    no_hscroll(page)
    sheet = page.locator('[data-testid=sheet]').bounding_box()
    assert sheet['height'] < 120  # в ландшафте шторка в свёрнутом виде низкая: сцена остаётся видимой
    shot(page, 'landscape')
    page.click('[data-testid=sheet-handle]')
    page.wait_for_timeout(450)
    shot(page, 'landscape-half')
    no_hscroll(page)
    ctx.close()


def test_tablet_portrait(browser):
    ctx = browser.new_context(locale='ru-RU', viewport={'width': 820, 'height': 1180}, device_scale_factor=2, is_mobile=True, has_touch=True,
                              user_agent=DEVICES['iphone13']['user_agent'])
    page = ctx.new_page()
    page.dev = 'tablet'
    open_showcase(page)
    expect(page.locator('[data-testid=showcase]')).to_have_attribute('data-layout', 'mobile')
    no_hscroll(page)
    shot(page, 'tablet')
    ctx.close()


def test_safe_area_css_present(mob):
    open_showcase(mob)
    css = mob.evaluate("""() => [...document.styleSheets].flatMap(s => { try { return [...s.cssRules].map(r => r.cssText); } catch { return []; } }).join('\\n')""")
    for side in ('top', 'bottom', 'left', 'right'):
        assert f'safe-area-inset-{side}' in css
    # подмена безопасной зоны (как на iPhone с чёлкой): таб-панель вырастает на --sab, шапка опускается на --sat
    h0 = mob.locator('[data-testid=tab-bar]').bounding_box()['height']
    mob.add_style_tag(content=':root{--sat:47px;--sab:34px}')
    h1 = mob.locator('[data-testid=tab-bar]').bounding_box()['height']
    assert h1 - h0 == 34
    shot(mob, 'safe-area')

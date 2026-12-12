"""Браузерные тесты витрины на React (web/src/showcase): загрузка, фильтры, карточка и заявка, этаж, фото-режим, мобильная шторка.
Запуск: ZHK_SITE=http://127.0.0.1:8203 ZHK_WEB=http://127.0.0.1:5201/app python3 -m pytest -q e2e/web/test_showcase.py"""
import json
import time
import uuid

import pytest

from conftest import ADMIN, WEB, real_errors, token

OPEN_TIMEOUT = 90_000


@pytest.fixture(scope='module')
def complex_id(api):
    return api.get('/complexes').json()[0]['id']


@pytest.fixture(scope='module')
def units(api, complex_id):
    return api.get(f'/complexes/{complex_id}/units', params={'limit': 500}).json()['items']


def open_showcase(page, path='/', wait=True):
    # favicon.ico у витрины нет (index.html вне зоны B1) — не считаем 404 ошибкой консоли
    page.route('**/favicon.ico', lambda r: r.fulfill(status=204))
    page.goto(WEB + path)
    if wait:
        page.wait_for_selector('[data-testid=showcase][data-ready="1"]', timeout=OPEN_TIMEOUT)
        page.wait_for_selector('[data-testid=result-row], [data-testid=results-empty]', timeout=OPEN_TIMEOUT)


def count(page):
    return int(page.locator('[data-testid=results-count-value]').first.inner_text())


def api_total(api, complex_id, **q):
    return api.get(f'/complexes/{complex_id}/units', params={**q, 'limit': 1}).json()['total']


def test_load_canvas_no_console_errors(page):
    open_showcase(page)
    page.wait_for_selector('[data-testid=scene] canvas', timeout=OPEN_TIMEOUT)
    page.wait_for_function("document.querySelector('[data-testid=scene] canvas').getBoundingClientRect().width > 600", timeout=30_000)
    box = page.locator('[data-testid=scene] canvas').bounding_box()
    assert box['width'] > 600 and box['height'] > 400
    time.sleep(4)
    assert page.locator('[data-testid=left-panel]').is_visible()
    assert real_errors(page.errors) == []


def test_filters_match_api(page, api, complex_id):
    open_showcase(page)
    # по умолчанию: свободные квартиры
    assert count(page) == api_total(api, complex_id, category='apartment', status='free')

    page.get_by_role('radio', name='Любой').click()
    assert count(page) == api_total(api, complex_id, category='apartment')

    page.locator('[data-testid=filter-rooms] button', has_text='2').click()
    assert count(page) == api_total(api, complex_id, category='apartment', rooms='2')

    page.locator('[data-testid=filter-rooms] button', has_text='3').click()
    assert count(page) == api_total(api, complex_id, category='apartment', rooms='2,3')

    page.fill('[data-testid=filter-price-min]', '12')
    page.fill('[data-testid=filter-price-max]', '30')
    assert count(page) == api_total(api, complex_id, category='apartment', rooms='2,3', priceMin=12, priceMax=30)

    page.fill('[data-testid=filter-area-min]', '50')
    page.fill('[data-testid=filter-area-max]', '90')
    assert count(page) == api_total(api, complex_id, category='apartment', rooms='2,3', priceMin=12, priceMax=30, areaMin=50, areaMax=90)

    page.select_option('[data-testid=filter-mortgage]', 'family')
    assert count(page) == api_total(api, complex_id, category='apartment', rooms='2,3', priceMin=12, priceMax=30, areaMin=50, areaMax=90, mortgage='family')

    page.click('[data-testid=filter-reset]')
    assert count(page) == api_total(api, complex_id, category='apartment', status='free')
    page.get_by_role('radio', name='Парковки', exact=False).click() if False else None
    page.get_by_role('radio', name='Паркинг').click()
    page.get_by_role('radio', name='Любой').click()
    assert count(page) == api_total(api, complex_id, category='parking')
    assert real_errors(page.errors) == []


def test_unit_card_and_lead(page, api, complex_id, units):
    open_showcase(page)
    programs = {p['id']: p['name'] for p in api.get('/mortgage/programs').json()}
    page.locator('[data-testid=result-row]').nth(1).click()
    card = page.locator('[data-testid=unit-card]')
    card.wait_for(timeout=15_000)
    unit = next(u for u in units if u['id'] == card.get_attribute('data-unit-id'))
    assert card.locator('svg').count() >= 1  # планировка
    shown = [t.strip() for t in page.locator('[data-testid=card-mortgage] li').all_inner_texts()]
    assert sorted(shown) == sorted(programs[i] for i in unit['mortgage'])  # названия, а не id

    # 422: пустая форма
    page.click('[data-testid=lead-submit]')
    err = page.locator('[data-testid=lead-error]')
    err.wait_for(timeout=10_000)
    assert err.get_attribute('data-status') == '422'

    name = 'Тест ' + uuid.uuid4().hex[:6]
    page.fill('[data-testid=lead-name]', name)
    page.fill('[data-testid=lead-phone]', '+7 900 123-45-67')
    page.fill('[data-testid=lead-comment]', 'e2e витрина')
    page.click('[data-testid=lead-submit]')
    page.wait_for_selector('[data-testid=lead-success]', timeout=15_000)
    leads = api.get('/leads', params={'complexId': complex_id}, headers={'Authorization': 'Bearer ' + token(api, ADMIN)}).json()
    mine = [x for x in leads if x['name'] == name]
    assert len(mine) == 1 and mine[0]['unitId'] == unit['id']


def test_lead_rate_limit_message(page):
    open_showcase(page)
    page.route('**/api/v1/leads', lambda r: r.fulfill(status=429, content_type='application/json',
                                                        body=json.dumps({'error': {'code': 'rate_limited', 'message': 'Слишком часто'}})))
    page.locator('[data-testid=result-row]').first.click()
    page.fill('[data-testid=lead-name]', 'Анна')
    page.fill('[data-testid=lead-phone]', '+79001234567')
    page.click('[data-testid=lead-submit]')
    err = page.locator('[data-testid=lead-error]')
    err.wait_for(timeout=10_000)
    assert err.get_attribute('data-status') == '429' and 'Подождите' in err.inner_text()


def test_hover_card_and_list_sync(page):
    open_showcase(page)
    page.locator('[data-testid=result-row]').nth(3).hover()
    # наведение из списка подсвечивает объект (строка выделена), всплывашка только для курсора над сценой/кадрами
    assert page.locator('[data-testid=result-row]').nth(3).evaluate('e => e.className').count('bg-white/10') == 1


def test_floor_view(page, api, complex_id, units):
    open_showcase(page)
    page.click('[data-testid=mode-floor]')
    page.wait_for_selector('[data-testid=floor-plan]', timeout=15_000)
    label = page.locator('[data-testid=floor-label]').inner_text()
    floor = int(label.split()[-1])
    building = api.get(f'/complexes/{complex_id}').json()['buildings']
    first = next(b for b in building if b['kind'] == 'residential')
    expected = [u for u in units if u['buildingId'] == first['id'] and u['floor'] == floor]
    assert page.locator('[data-testid=floor-unit]').count() == len(expected) > 0
    # смена этажа
    page.click('[data-testid=floor-up]')
    floor += 1
    assert int(page.locator('[data-testid=floor-label]').inner_text().split()[-1]) == floor
    expected = [u for u in units if u['buildingId'] == first['id'] and u['floor'] == floor]
    assert page.locator('[data-testid=floor-unit]').count() == len(expected)
    # клик по объекту открывает карточку
    page.locator('[data-testid=floor-unit]').first.click()
    page.wait_for_selector('[data-testid=unit-card]', timeout=10_000)
    # наведение показывает планировку
    page.locator('[data-testid=floor-unit]').nth(1).hover()
    page.wait_for_selector('[data-testid=hover-card]', timeout=5_000)
    assert real_errors(page.errors) == []


def test_photo_mode_fixture(page):
    open_showcase(page, '/?photo=dev')
    page.wait_for_selector('[data-testid=photo-stage]', timeout=OPEN_TIMEOUT)
    page.wait_for_selector('[data-testid=photo-poly]', timeout=OPEN_TIMEOUT)
    assert page.locator('[data-testid=photo-stale]').count() == 0
    before = page.locator('[data-testid=photo-frame]').inner_text()
    page.click('[data-testid=photo-next]')
    assert page.locator('[data-testid=photo-frame]').inner_text() != before
    # перетаскивание поворачивает облёт
    box = page.locator('[data-testid=photo-stage]').bounding_box()
    f0 = page.locator('[data-testid=photo-frame]').inner_text()
    page.mouse.move(box['x'] + 100, box['y'] + 60)
    page.mouse.down()
    page.mouse.move(box['x'] + 260, box['y'] + 60, steps=6)
    page.mouse.up()
    assert page.locator('[data-testid=photo-frame]').inner_text() != f0
    # полигон: наведение и клик
    poly = page.locator('[data-testid=photo-poly][data-unit-id]').nth(5)
    pb = poly.bounding_box()
    cx, cy = pb['x'] + pb['width'] / 2, pb['y'] + pb['height'] / 2
    page.mouse.move(cx - 30, cy - 30)
    page.mouse.move(cx, cy, steps=3)
    page.wait_for_selector('[data-testid=hover-card]', timeout=5_000)
    page.mouse.click(cx, cy)
    page.wait_for_selector('[data-testid=unit-card]', timeout=10_000)
    assert real_errors(page.errors) == []


def test_photo_mode_stale_banner(page, complex_id):
    job = {'id': 'rj_dev', 'complexId': complex_id, 'kind': 'frames', 'state': 'done', 'geometryHash': 'old', 'quality': 'preview',
           'progress': 1, 'createdAt': '2026-12-12T10:00:00Z', 'finishedAt': '2026-12-12T10:01:00Z', 'manifestUrl': WEB + '/dev/manifest.json'}
    page.route('**/render-jobs', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps([job])))
    open_showcase(page)
    page.click('[data-testid=mode-photo]')
    page.wait_for_selector('[data-testid=photo-stage]', timeout=OPEN_TIMEOUT)
    page.wait_for_selector('[data-testid=photo-stale]', timeout=10_000)


def test_photo_mode_without_render(page):
    open_showcase(page)
    page.click('[data-testid=mode-photo]')
    page.wait_for_selector('[data-testid=photo-empty]', timeout=15_000)


def test_mobile_bottom_sheet(browser):
    ctx = browser.new_context(viewport={'width': 390, 'height': 844}, locale='ru-RU', has_touch=True, is_mobile=True)
    page = ctx.new_page()
    errors = []
    page.on('console', lambda m: m.type == 'error' and errors.append(m.text[:300]))
    open_showcase(page)
    sheet = page.locator('[data-testid=sheet]')
    assert sheet.get_attribute('data-state') == 'peek'
    page.click('[data-testid=sheet-handle]')
    assert sheet.get_attribute('data-state') == 'half'
    page.locator('[data-testid=result-row]').first.click()
    page.wait_for_selector('[data-testid=unit-card]', timeout=15_000)
    assert page.locator('[data-testid=card-panel]').count() == 0  # на мобильном карточка внутри шторки
    assert page.evaluate('document.documentElement.scrollWidth') <= 390
    ctx.close()
    assert errors == [] or all('favicon' in e or '404' in e for e in errors)

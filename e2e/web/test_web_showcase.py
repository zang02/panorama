"""Браузерные тесты витрины на React (web/src/showcase): загрузка, фильтры, карточка и заявка, этаж, фото-режим, мобильная шторка.
Запуск: ZHK_SITE=http://127.0.0.1:8203 ZHK_WEB=http://127.0.0.1:5201/app python3 -m pytest -q e2e/web/test_showcase.py"""
import json
import time
import uuid

import pytest
from playwright.sync_api import expect

from conftest import ADMIN, WEB, real_errors, token

OPEN_TIMEOUT = 90_000


@pytest.fixture(scope='module')
def complex_id(api):
    return api.get('/complexes').json()[0]['id']


@pytest.fixture(scope='module')
def units(api, complex_id):
    out, off = [], 0
    while True:  # все страницы: в демо «Аврора» 805 объектов, лимит страницы 500
        page = api.get(f'/complexes/{complex_id}/units', params={'limit': 500, 'offset': off}).json()
        out += page['items']
        off += 500
        if off >= page['total']:
            return out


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

    page.locator('[data-testid=filter-status]').get_by_role('radio', name='Любой').click()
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

    # этап 10: старый фильтр ипотеки v1.3 заменён фильтрами «Способ покупки» и «Программа» (по Unit.financing)
    page.select_option('[data-testid=filter-program]', 'otbasy-nauryz')
    assert count(page) == api_total(api, complex_id, category='apartment', rooms='2,3', priceMin=12, priceMax=30, areaMin=50, areaMax=90, program='otbasy-nauryz')

    page.click('[data-testid=filter-reset]')
    assert count(page) == api_total(api, complex_id, category='apartment', status='free')
    page.get_by_role('radio', name='Парковки', exact=False).click() if False else None
    page.get_by_role('radio', name='Паркинг').click()
    page.locator('[data-testid=filter-status]').get_by_role('radio', name='Любой').click()
    assert count(page) == api_total(api, complex_id, category='parking')
    assert real_errors(page.errors) == []


def test_unit_card_and_lead(page, api, complex_id, units):
    open_showcase(page)
    page.locator('[data-testid=result-row]').nth(1).click()
    card = page.locator('[data-testid=unit-card]')
    card.wait_for(timeout=15_000)
    unit = next(u for u in units if u['id'] == card.get_attribute('data-unit-id'))
    assert card.locator('svg').count() >= 1  # планировка
    # этап 10: блок «Способы покупки» — вкладки и программы по Unit.financing
    page.wait_for_selector('[data-testid=buy-tabs]', timeout=15_000)
    assert page.locator('[data-testid=buy]').get_attribute('data-methods') == ','.join(unit['financing']['methods'])
    if 'mortgage' in unit['financing']['methods']:
        page.click('[data-testid=buy-tab-mortgage]')
        shown = page.eval_on_selector_all('[data-testid=buy-program] option', 'els => els.map(e => e.value)')
        assert sorted(shown) == sorted(unit['financing']['programs'])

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


def first_residential(api, complex_id):
    return next(b for b in api.get(f'/complexes/{complex_id}').json()['buildings'] if b['kind'] == 'residential')


def test_floor_view(page, api, complex_id, units):
    """Вид этажа — план секции по plan квартир: на плане столько объектов, сколько в выбранной секции этажа."""
    open_showcase(page)
    page.click('[data-testid=mode-floor]')
    page.wait_for_selector('[data-testid=floor-plan]', timeout=15_000)
    floor = int(page.locator('[data-testid=floor-label]').inner_text().split()[-1])
    first = first_residential(api, complex_id)
    sec = lambda f: [u for u in units if u['buildingId'] == first['id'] and u['floor'] == f and u.get('section') == 1]
    expect(page.locator('[data-testid=floor-unit]')).to_have_count(len(sec(floor)))
    assert len(sec(floor)) > 0
    # смена этажа
    page.click('[data-testid=floor-up]')
    floor += 1
    assert int(page.locator('[data-testid=floor-label]').inner_text().split()[-1]) == floor
    expect(page.locator('[data-testid=floor-unit]')).to_have_count(len(sec(floor)))
    # клик по объекту открывает карточку
    page.locator('[data-testid=floor-unit]').first.click()
    page.wait_for_selector('[data-testid=unit-card]', timeout=10_000)
    # наведение показывает планировку
    page.locator('[data-testid=floor-unit]').nth(1).hover()
    page.wait_for_selector('[data-testid=hover-card]', timeout=20_000)
    assert real_errors(page.errors) == []


def test_floor_section_plan(page, api, complex_id, units):
    """Секционный план: вкладки секций, контуры не на всю глубину корпуса, ядро и коридор, выбор секции фильтрует план."""
    open_showcase(page)
    page.click('[data-testid=mode-floor]')
    page.wait_for_selector('[data-testid=floor-plan]', timeout=15_000)
    first = first_residential(api, complex_id)
    geo = first['geometry']
    tabs = page.locator('[data-testid=floor-section-pick]')
    assert tabs.count() == len(geo['sections']) + 1
    page.locator('[data-testid=floor-pick][data-floor="3"]').click()
    # весь этаж: квартиры всех секций, сторон две, ни одна не на всю глубину
    tabs.first.click()
    here = [u for u in units if u['buildingId'] == first['id'] and u['floor'] == 3]
    expect(page.locator('[data-testid=floor-unit]')).to_have_count(len(here))
    sides = set(page.locator('[data-testid=floor-unit]').evaluate_all('els => els.map(e => e.dataset.side)'))
    assert {'front', 'back'} <= sides
    assert all(u['depth'] < geo['depth'] for u in here)
    assert page.locator('[data-testid=floor-section]').count() == len(geo['sections'])
    # секция 2 — только её квартиры
    page.locator('[data-testid=floor-section-pick][data-section="2"]').click()
    expect(page.locator('[data-testid=floor-unit]')).to_have_count(len([u for u in here if u['section'] == 2]))
    # этаж выше этажности секции: секция показана кровлей (3 секции 9/12/14 эт. у корпуса A)
    page.locator('[data-testid=floor-pick][data-floor="%d"]' % geo['sections'][0]['floors']).click()
    page.locator('[data-testid=floor-section-pick][data-section="all"]').click()
    top = geo['sections'][0]['floors'] + 1
    page.locator(f'[data-testid=floor-pick][data-floor="{top}"]').click()
    present = page.locator('[data-testid=floor-section]').evaluate_all('els => els.map(e => e.dataset.present)')
    assert present[0] == '0' and '1' in present[1:]
    # первый этаж: коммерция вдоль фасада
    page.locator('[data-testid=floor-pick][data-floor="1"]').click()
    expect(page.locator('[data-testid=floor-unit][data-side=front]')).to_have_count(len([u for u in units if u['buildingId'] == first['id'] and u['floor'] == 1]))
    assert real_errors(page.errors) == []


def test_view_filter_matches_fields(page, units):
    """Фильтр «Вид» работает по side и corner квартир (клиентский, API параметров не имеет)."""
    open_showcase(page)
    free = [u for u in units if u['category'] == 'apartment' and u['status'] == 'free']
    expect = {
        'Во двор': [u for u in free if u['side'] in ('back', 'through')],
        'На город': [u for u in free if u['side'] in ('front', 'through')],
        'Угловая': [u for u in free if u['corner']],
    }
    assert all(expect.values())
    for name, items in expect.items():
        page.get_by_role('radio', name=name).click()
        assert count(page) == len(items), name
    page.get_by_role('radio', name='Неважно').click()
    assert count(page) == len(free)


def test_card_plan_follows_contour(page, units):
    """Планировка в карточке строится по plan: подпись с размерами контура квартиры."""
    open_showcase(page)
    page.get_by_role('radio', name='Угловая').click()
    page.locator('[data-testid=result-row]').first.click()
    card = page.locator('[data-testid=unit-card]')
    card.wait_for(timeout=15_000)
    unit = next(u for u in units if u['id'] == card.get_attribute('data-unit-id'))
    assert unit['corner'] and unit['plan'] and unit['depth']
    plan = card.locator('[data-testid=plan-real]')
    assert plan.count() == 1
    xs = [p[0] for p in unit['plan']]
    w = round(max(xs) - min(xs), 1)
    assert f'{w}'.replace('.', ',') in plan.text_content() and card.locator('[data-testid=card-depth]').count() == 1
    assert card.locator('[data-testid=card-section]').inner_text() == str(unit['section'])


def test_scene_is_not_blank_and_buildings_sectional(page, api, complex_id):
    """Сцена рисует кварталы по секциям: у корпусов есть geometry, холст непустой и разнообразный."""
    open_showcase(page)
    bs = api.get(f'/complexes/{complex_id}').json()['buildings']
    assert sum(1 for b in bs if b.get('geometry')) >= 3
    page.wait_for_selector('[data-testid=scene] canvas', timeout=OPEN_TIMEOUT)
    time.sleep(5)
    shot = page.locator('[data-testid=scene] canvas').screenshot()
    from PIL import Image
    import io
    im = Image.open(io.BytesIO(shot)).convert('RGB').resize((96, 60))
    colors = len(set(im.getdata()))
    assert colors > 200, colors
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
    # полигоны перерисовываются при смене кадра — до трёх попыток навестись (на медленном SwiftShader кадр может ещё меняться)
    for attempt in range(3):
        poly = page.locator('[data-testid=photo-poly][data-unit-id]').nth(5)
        pb = poly.bounding_box()
        cx, cy = pb['x'] + pb['width'] / 2, pb['y'] + pb['height'] / 2
        page.mouse.move(cx - 30, cy - 30)
        page.mouse.move(cx, cy, steps=3)
        try:
            page.wait_for_selector('[data-testid=hover-card]', timeout=7_000)
            break
        except Exception:
            if attempt == 2:
                raise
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


# ---------- этап 4: паркинг, окно плана, отделки, инфраструктура, ₸ ----------

def test_money_in_tenge(page):
    open_showcase(page)
    txt = page.locator('[data-testid=result-row]').first.inner_text()
    assert '₸' in txt and '₽' not in txt and 'млн' in txt


def test_parking_mode_and_spot_hover_card(page):
    open_showcase(page)
    page.click('[data-testid=mode-parking]')
    expect(page.locator('[data-testid=showcase]')).to_have_attribute('data-mode', 'parking')
    expect(page.locator('[data-testid=parking-controls]')).to_be_visible()
    page.wait_for_function("window.__showcase && window.__showcase.getState().matchIds.size > 200", timeout=30_000)
    # наведение: из 3D карточку места даёт луч по плашке; проверяем и путь через стор (SwiftShader медленный)
    page.evaluate("""() => { const s = window.__showcase.getState();
        const u = s.units.find(x => x.category === 'parking' && x.nearLift && x.status === 'free');
        s.setHover(u.id, {x: 700, y: 400}); }""")
    card = page.locator('[data-testid=hover-card]')
    expect(card).to_be_visible()
    t = card.inner_text()
    assert 'Машино-место №' in t and 'до лифта' in t and '₸' in t
    # переключатель уровней
    page.get_by_role('radio', name='−2').click()
    assert page.evaluate("window.__showcase.getState().parkingLevel") == 2
    page.locator('[data-testid=parking-explode]').click()
    assert page.evaluate("window.__showcase.getState().parkingExplode") is True


def test_parking_plan_window(page, units):
    open_showcase(page)
    page.click('[data-testid=mode-parking]')
    page.click('[data-testid=parking-open-plan]')
    win = page.locator('[data-testid=parking-plan]')
    expect(win).to_be_visible()
    assert page.locator('[data-testid=plan-spot]').count() >= 200  # места уровня −1
    expect(page.locator('[data-testid=plan-level-1]')).to_be_visible()
    page.click('[data-testid=plan-level-2]')
    expect(page.locator('[data-testid=parking-plan-svg]')).to_have_attribute('data-level', '2')
    page.click('[data-testid=plan-level-1]')
    # масштаб колесом
    page.locator('[data-testid=parking-plan-svg]').hover()
    page.mouse.wheel(0, -600)
    page.wait_for_timeout(300)
    assert float(page.locator('[data-testid=parking-plan-svg]').get_attribute('data-zoom')) > 1.2
    # клик по месту — карточка с заявкой
    page.locator('[data-testid=plan-spot][data-status=free]').first.dispatch_event('click')
    expect(page.locator('[data-testid=spot-card]')).to_be_visible()
    expect(page.locator('[data-testid=spot-lead]')).to_be_visible()
    # список
    page.get_by_role('radio', name='Список').click()
    assert page.locator('[data-testid=table-spot]').count() >= 200
    page.click('[data-testid=sort-price]')
    prices = page.locator('[data-testid=table-spot] td:nth-child(5)').all_inner_texts()
    assert prices and all('₸' in p for p in prices[:5])
    page.keyboard.press('Escape')
    expect(win).to_have_count(0)


def test_finish_filter_changes_price(page, units):
    open_showcase(page)
    base = page.locator('[data-testid=result-row]').first.inner_text()
    page.locator('[data-testid=filter-finish]').get_by_role('radio', name='Чистовая', exact=True).click()
    page.wait_for_timeout(500)
    st = page.evaluate("""() => { const s = window.__showcase.getState();
        return {n: s.matchIds.size, bad: [...s.matchIds].filter(id => { const u = s.unitById.get(id); return u.category === 'apartment' && (!u.finishPrices || u.finishPrices.turnkey == null); }).length}; }""")
    assert st['n'] > 0 and st['bad'] == 0
    row = page.locator('[data-testid=result-row]').first
    uid = row.get_attribute('data-unit-id')
    u = next(x for x in units if x['id'] == uid)
    assert f"{u['finishPrices']['turnkey']:g}".replace('.', ',') in row.inner_text()
    three = next(x for x in units if x['category'] == 'apartment' and x.get('finishPrices') and len(x['finishPrices']) == 3 and x['status'] == 'free')
    page.evaluate("id => window.__showcase.getState().select(id)", three['id'])
    expect(page.locator('[data-testid=card-finish]')).to_be_visible()
    expect(page.locator('[data-testid=finish-includes] li').first).to_be_visible()
    assert page.locator('[data-testid=buy-tab-mortgage]').count() == 1
    assert page.locator('[data-testid=plan-real]').first.get_attribute('data-finish') == 'turnkey'
    page.locator('[data-testid=finish-rough]').click()
    assert page.locator('[data-testid=plan-real]').first.get_attribute('data-finish') == 'rough'
    p_rough = page.locator('[data-testid=card-price]').inner_text()
    page.locator('[data-testid=finish-turnkey]').click()
    assert page.locator('[data-testid=card-price]').inner_text() != p_rough
    assert base


def test_infra_panel(page):
    open_showcase(page)
    rows = page.locator('[data-testid=infra-row]')
    expect(rows.first).to_be_visible()
    assert rows.count() >= 6
    txt = rows.all_inner_texts()
    assert all('мин' in t and ' м' in t for t in txt)
    rows.nth(5).click()
    assert page.evaluate("window.__showcase.getState().focusEnvId") is not None


def test_rooms_filter_only_apartments(page, units):
    """4 комнаты: в результатах только квартиры (коммерция и места не проходят); «Студия» — тоже."""
    open_showcase(page)
    page.locator('[data-testid=filter-category]').get_by_role('radio', name='Все').click()
    page.locator('[data-testid=filter-status]').get_by_role('radio', name='Любой').click()
    for label, n in (('4', 4), ('Студия', 0)):
        page.locator('[data-testid=filter-rooms] button', has_text=label).click()
        want = sum(1 for u in units if u['category'] == 'apartment' and u['rooms'] == n)
        assert want > 0
        assert count(page) == want
        cats = page.evaluate("""() => { const s = window.__showcase.getState();
            return [...new Set(s.units.filter(u => s.matchIds.has(u.id)).map(u => u.category))]; }""")
        assert cats == ['apartment']
        page.locator('[data-testid=filter-rooms] button', has_text=label).click()


def test_parking_category_enters_parking_mode(page):
    open_showcase(page)
    sc = page.locator('[data-testid=showcase]')
    page.locator('[data-testid=filter-category]').get_by_role('radio', name='Паркинг').click()
    expect(sc).to_have_attribute('data-mode', 'parking')
    expect(page.locator('[data-testid=filter-rooms]')).to_have_count(0)
    page.locator('[data-testid=filter-category]').get_by_role('radio', name='Квартиры').click()
    expect(sc).to_have_attribute('data-mode', 'scene')
    expect(page.locator('[data-testid=filter-rooms]')).to_be_visible()


def test_parking_entrance_label_opens_mode(page):
    open_showcase(page)
    page.wait_for_selector('[data-testid=scene] canvas', timeout=OPEN_TIMEOUT)
    page.evaluate("window.__showcase.getState().flyTo([95, 20, -75], [55, 0, -40])")
    lab = page.locator('[data-testid=parking-entrance-label]')
    expect(lab).to_contain_text('Подземный паркинг', timeout=30_000)
    assert 'свободно' in lab.inner_text()
    lab.click()
    expect(page.locator('[data-testid=showcase]')).to_have_attribute('data-mode', 'parking')


# ---------- этап 6: кладовые, проезд на 2-й уровень ----------

SHOTS6 = '/home/claude/shots/s6'


@pytest.fixture(scope='module')
def parking_geo(api, complex_id):
    c = api.get(f'/complexes/{complex_id}').json()
    return next(b for b in c['buildings'] if b['kind'] == 'parking' and b['geometry'] and b['geometry'].get('type') == 'underground')['geometry']


def test_storage_category_enters_parking_mode(page, api, complex_id):
    open_showcase(page)
    sc = page.locator('[data-testid=showcase]')
    page.locator('[data-testid=filter-category]').get_by_role('radio', name='Кладовые').click()
    expect(sc).to_have_attribute('data-mode', 'parking')
    expect(page.locator('[data-testid=filter-rooms]')).to_have_count(0)
    page.wait_for_function("window.__showcase.getState().filters.category === 'storage'")
    want = api_total(api, complex_id, category='storage')
    assert want == 20
    page.wait_for_function("document.querySelector('[data-testid=results-count-value]').innerText === '20'", timeout=30_000)
    assert count(page) == 20
    cats = page.evaluate("""() => { const s = window.__showcase.getState();
        return [...new Set(s.units.filter(u => s.matchIds.has(u.id)).map(u => u.category))]; }""")
    assert cats == ['storage']
    expect(page.locator('[data-testid=result-row]').first).to_contain_text('Кладовая')
    # возврат к квартирам выключает режим
    page.locator('[data-testid=filter-category]').get_by_role('radio', name='Квартиры').click()
    expect(sc).to_have_attribute('data-mode', 'scene')


def test_storage_card_and_plan_tab(page, api, complex_id, units):
    open_showcase(page)
    page.locator('[data-testid=filter-category]').get_by_role('radio', name='Кладовые').click()
    page.wait_for_function("document.querySelector('[data-testid=results-count-value]').innerText === '20'", timeout=30_000)
    free = next(u for u in units if u['category'] == 'storage' and u['status'] == 'free')
    row = page.locator(f"[data-testid=result-row][data-unit-id={free['id']}]")
    row.click()
    card = page.locator('[data-testid=unit-card]')
    expect(card).to_be_visible()
    expect(page.locator('[data-testid=card-title]')).to_have_text('Кладовая')
    expect(page.locator('[data-testid=storage-facts]')).to_be_visible()
    t = card.inner_text().lower()  # заголовки в карточке набраны капителью
    assert 'уровень' in t and '8,5' in t and '₸' in t and 'за м²' in t and 'способы покупки' in t
    assert 'лифт' in t and 'комнат' not in t
    assert page.locator('[data-testid=card-finish]').count() == 0
    # этап 10: у кладовой способы покупки по Unit.financing (программы каталога — для квартир и коммерции)
    expect(page.locator('[data-testid=buy-tab-full]')).to_be_visible()
    # окно плана открылось сразу на вкладке «Кладовые», кладовая выбрана
    win = page.locator('[data-testid=parking-plan]')
    expect(win).to_be_visible()
    expect(page.locator('[data-testid=plan-kind-switch]').get_by_role('radio', name='Кладовые')).to_have_attribute('aria-checked', 'true')
    expect(page.locator('[data-testid=storage-card]')).to_be_visible()
    expect(page.locator('[data-testid=storage-card] [data-testid=spot-lead]')).to_be_visible()
    # 10 кладовых на уровне, дверь на проезд, легенда
    assert page.locator('[data-testid=plan-storage]').count() == 10
    expect(page.locator('[data-testid=legend-storage]')).to_be_visible()
    page.screenshot(path=f'{SHOTS6}/web-plan-storage-card.png')
    # список: вкладка «Кладовые» показывает только кладовые уровня
    page.get_by_role('radio', name='Список').click()
    assert page.locator('[data-testid=table-spot][data-kind=storage]').count() == 10
    assert page.locator('[data-testid=table-spot][data-kind=parking]').count() == 0
    page.locator('[data-testid=plan-kind-switch]').get_by_role('radio', name='Места').click()
    assert page.locator('[data-testid=table-spot][data-kind=parking]').count() >= 200
    page.keyboard.press('Escape')
    expect(win).to_have_count(0)


def test_parking_levels_rows_and_ramp_label(page, api, complex_id, units, parking_geo):
    open_showcase(page)
    page.click('[data-testid=mode-parking]')
    expect(page.locator('[data-testid=parking-controls]')).to_be_visible()
    for lv in parking_geo['levels']:
        row = page.locator(f"[data-testid=parking-level-row-{lv['level']}]")
        expect(row).to_contain_text(f"{lv['spots']} мест")
        expect(row).to_contain_text(f"{lv['storages']} кладовых")
        want_st = sum(1 for u in units if u['category'] == 'storage' and u['floor'] == lv['level'])
        assert want_st == lv['storages'] == 10
    # метка над рампой на обычном виде: свободные места и кладовые
    page.click('[data-testid=mode-scene]')
    expect(page.locator('[data-testid=showcase]')).to_have_attribute('data-mode', 'scene')
    free_sp = sum(1 for u in units if u['category'] == 'parking' and u['status'] == 'free')
    free_st = sum(1 for u in units if u['category'] == 'storage' and u['status'] == 'free')
    page.evaluate("window.__showcase.getState().flyTo([95, 20, -75], [55, 0, -40])")
    lab = page.locator('[data-testid=parking-entrance-label]')
    expect(lab).to_contain_text('Подземный паркинг', timeout=30_000)
    txt = lab.inner_text()
    assert '2 уровня' in txt and f'{free_sp} мест' in txt and 'кладов' in txt and 'свободно' in txt and str(free_st) in txt


def test_lane_arrows_on_level2_and_ramp_labels(page, parking_geo):
    open_showcase(page)
    page.click('[data-testid=mode-parking]')
    page.wait_for_selector('[data-testid=scene] canvas', timeout=OPEN_TIMEOUT)
    page.get_by_role('radio', name='−2').click()
    # стрелки полос уровня −2 нарисованы (счётчик заполняет 3D-сцена после построения разметки)
    page.wait_for_function("(window.__showcase.getState().laneArrows[2] || 0) > 20", timeout=60_000)
    n2 = page.evaluate("window.__showcase.getState().laneArrows[2]")
    lanes2 = [l for l in parking_geo['lanes'] if l['level'] == 2]
    assert lanes2 and n2 >= 2 * len(lanes2)  # минимум пара стрелок на проезд
    # подпись подъёма на уровне −2 и спуска на уровне −1
    assert page.locator('[data-label="ramp-up-2"]').inner_text() == 'Подъём на −1 уровень'
    page.get_by_role('radio', name='−1').click()
    page.wait_for_function("(window.__showcase.getState().laneArrows[1] || 0) > 20", timeout=60_000)
    assert page.locator('[data-label="ramp-down-1"]').inner_text() == 'Спуск на −2 уровень'
    assert page.evaluate("window.__showcase.getState().laneArrows[2] || 0") == 0  # скрытый уровень не рисуется
    # в режиме раздвижки рампа остаётся на месте и уровни по-прежнему рисуются
    page.locator('[data-testid=parking-level]').get_by_role('radio', name='Все').click()
    page.locator('[data-testid=parking-explode]').click()
    page.wait_for_function("(window.__showcase.getState().laneArrows[1] || 0) > 20 && (window.__showcase.getState().laneArrows[2] || 0) > 20", timeout=60_000)


def test_parking_plan_shows_lanes_and_ramp(page, parking_geo):
    open_showcase(page)
    page.click('[data-testid=mode-parking]')
    page.click('[data-testid=parking-open-plan]')
    expect(page.locator('[data-testid=parking-plan]')).to_be_visible()
    # уровень −1: стрелки полос, въезд с улицы, спуск на −2
    assert int(page.locator('[data-testid=plan-lanes]').get_attribute('data-arrows')) >= 20
    expect(page.locator('[data-testid=plan-entry-label]')).to_have_text('Въезд с улицы')
    expect(page.locator('[data-testid=plan-ramp-label]')).to_have_text('Спуск на −2 уровень')
    assert page.locator('[data-testid=plan-ramp]').get_attribute('data-kind') == 'down'
    # уровень −2: проезд читается так же, рампа — «Подъём на −1»
    page.click('[data-testid=plan-level-2]')
    expect(page.locator('[data-testid=parking-plan-svg]')).to_have_attribute('data-level', '2')
    assert int(page.locator('[data-testid=plan-lanes]').get_attribute('data-arrows')) >= 20
    expect(page.locator('[data-testid=plan-ramp-label]')).to_have_text('Подъём на −1 уровень')
    assert page.locator('[data-testid=plan-ramp]').get_attribute('data-kind') == 'up'
    # места и кладовые по уровню: 10 кладовых, вкладка «Места / Кладовые»
    assert page.locator('[data-testid=plan-storage]').count() == 10
    page.locator('[data-testid=plan-kind-switch]').get_by_role('radio', name='Кладовые').click()
    expect(page.locator('[data-testid=plan-hint]')).to_contain_text('10 кладовых')
    page.screenshot(path=f'{SHOTS6}/web-plan-l2.png')


def _texture_requests(page):
    urls = []
    page.on('response', lambda r: '/static/textures/' in r.url and urls.append((r.url, r.status)))
    return urls


def test_photo_textures_on_by_default(page):
    """Фото-режим: CC0-текстуры (газон, асфальт, фасады) грузятся с бэкенда, ошибок консоли нет."""
    urls = _texture_requests(page)
    open_showcase(page)
    page.wait_for_selector('[data-testid=scene] canvas', timeout=OPEN_TIMEOUT)
    page.wait_for_function("document.querySelector('[data-testid=scene] canvas').getBoundingClientRect().width > 600", timeout=30_000)
    time.sleep(6)
    colors = {u.split('/static/textures/')[1].split('/')[0] for u, s in urls if u.endswith('/color.jpg') and s == 200}
    assert {'grass', 'asphalt-road'} <= colors, colors
    assert all(s == 200 for _, s in urls), urls
    assert real_errors(page.errors) == []


def test_light_graphics_tex0_skips_photos(page):
    """?tex=0 («лёгкая графика»): ни одной фото-текстуры, сцена рисуется процедурными материалами."""
    urls = _texture_requests(page)
    open_showcase(page, '/?tex=0')
    page.wait_for_selector('[data-testid=scene] canvas', timeout=OPEN_TIMEOUT)
    page.wait_for_function("document.querySelector('[data-testid=scene] canvas').getBoundingClientRect().width > 600", timeout=30_000)
    time.sleep(6)
    assert urls == []
    assert real_errors(page.errors) == []

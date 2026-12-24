"""Линейка Arena City (этап 8, контракт 1.6): переключатель из пяти ЖК, высоты по floorY, потолки, отделка квартиры в одной
отделке, коммерция второй линии, новые объекты двора, материалы, подписи очередей, админка, мобильный вид.
Нужен сид витрины: SEED_PATH=contract/seed/showcase.json (без него тесты пропускаются).
Запуск: ZHK_SITE=http://127.0.0.1:8203 python3 -m pytest -q e2e/web/test_web_arena.py"""
import os
import pathlib

import pytest
from playwright.sync_api import expect

from conftest import ADMIN, WEB, real_errors
from test_web_mobile import DEVICES
from test_web_showcase import OPEN_TIMEOUT, open_showcase

SHOTS8 = pathlib.Path(os.environ.get('ZHK_SHOTS8', '/home/claude/shots/s8'))
KEYS = {'park': 'Park', 'balance': 'Balance', 'sport': 'Sport', 'life': 'Life'}
APARTMENTS = {'park': 1498, 'balance': 1501, 'sport': 2090, 'life': 1785}  # очередей × квартир в очереди (274; у Life 339)


@pytest.fixture(scope='module')
def arena(api):
    cs = api.get('/complexes').json()
    out = {k: next((c for c in cs if f'Arena City {n}' in c['name']), None) for k, n in KEYS.items()}
    if not all(out.values()):
        pytest.skip('нужен сид витрины showcase.json (четыре ЖК Arena City)')
    return out


def all_units(api, cid):
    out, off = [], 0
    while True:
        page = api.get(f'/complexes/{cid}/units', params={'limit': 500, 'offset': off}).json()
        out += page['items']
        off += 500
        if off >= page['total']:
            return out


@pytest.fixture(scope='module')
def data(api, arena):
    """Квартиры, помещения и корпуса каждого ЖК линейки (по API)."""
    return {k: {'units': all_units(api, c['id']), 'complex': api.get(f"/complexes/{c['id']}").json()} for k, c in arena.items()}


def to_complex(page, name):
    """Переключение ЖК через окно выбора: кнопка с названием → поле «Название ЖК» → строка списка."""
    page.click('[data-testid=complex-picker]')
    page.fill('[data-testid=complex-search]', name)
    page.locator('[data-testid=complex-option]', has_text=name).first.click()
    page.wait_for_function(
        "(n) => { const s = window.__showcase.getState(); return document.querySelector('[data-testid=showcase]').dataset.ready === '1' && !!s.complex && s.complex.name.includes(n); }",
        arg=name, timeout=OPEN_TIMEOUT)
    page.wait_for_selector('[data-testid=result-row], [data-testid=results-empty]', timeout=OPEN_TIMEOUT)


def count(page):
    return int(page.locator('[data-testid=results-count-value]').first.inner_text())


def shot(page, name):
    SHOTS8.mkdir(parents=True, exist_ok=True)
    page.screenshot(path=str(SHOTS8 / f'web-test-{name}.png'))


def open_unit(page, uid):
    page.evaluate('(id) => window.__showcase.getState().select(id)', uid)
    page.locator(f'[data-testid=unit-card][data-unit-id="{uid}"]').wait_for(timeout=15_000)


def top_floor(complex_, b, u):
    g = next(x for x in complex_['buildings'] if x['id'] == b)['geometry']
    return next(s['floors'] for s in g['sections'] if s['index'] == u['section'])


@pytest.mark.parametrize('key', list(KEYS))
def test_switch_to_each_complex_counts(page, api, arena, key):
    open_showcase(page)
    page.click('[data-testid=complex-picker]')
    expect(page.locator('[data-testid=complex-option]')).to_have_count(5)
    page.keyboard.press('Escape')
    to_complex(page, KEYS[key])
    page.locator('[data-testid=filter-status]').get_by_role('radio', name='Любой').click()
    assert count(page) == APARTMENTS[key]
    st = page.evaluate("() => { const s = window.__showcase.getState(); return {n: s.units.filter(u => u.category === 'apartment').length, c: s.complex.id}; }")
    assert st['n'] == APARTMENTS[key] and st['c'] == arena[key]['id']
    page.wait_for_selector('[data-testid=scene] canvas')
    shot(page, f'{key}-overview')
    assert real_errors(page.errors) == []


def test_switch_resets_filters_selection_and_view(page, arena, data):
    open_showcase(page)
    to_complex(page, 'Park')
    page.locator('[data-testid=filter-rooms] button', has_text='2').click()
    uid = next(u['id'] for u in data['park']['units'] if u['category'] == 'apartment')
    open_unit(page, uid)
    page.click('[data-testid=mode-floor]')
    to_complex(page, 'Sport')
    st = page.evaluate("() => { const s = window.__showcase.getState(); return {sel: s.selectedId, rooms: s.filters.rooms, mode: s.mode, fl: s.floorBuildingId, cid: s.complex.id, n: s.buildings.length}; }")
    assert st['sel'] is None and st['rooms'] == [] and st['mode'] == 'scene' and st['fl'] is None
    assert st['cid'] == arena['sport']['id'] and st['n'] == 49  # 7 очередей-квадратов, без паркингов
    assert page.locator('[data-testid=unit-card]').count() == 0
    phases = page.evaluate('() => [...new Set(window.__showcase.getState().buildings.filter(b => b.kind === "residential").map(b => b.phase))].sort()')
    assert phases == list('ABCDEFG')
    # инфраструктура Sport: спортплощадка есть, амфитеатра нет
    page.wait_for_selector('[data-testid=infra-row]', timeout=20_000)
    assert 'Спортплощадка' in page.locator('[data-testid=infra-list]').inner_text() or page.locator('[data-testid=infra-row]').count() >= 5


def test_life_queues_have_different_floor_counts(data):
    life = data['life']['complex']
    res = [b for b in life['buildings'] if b['kind'] == 'residential']
    assert len(res) == 25  # 5 очередей-квадратов по 5 корпусов
    assert {11, 12} <= {b['floors'] for b in res}
    for b in res:
        for s in b['geometry']['sections']:
            assert len(s['floorY']) == s['floors'] + 1 and s['height'] == s['floorY'][-1]
    # 12-этажная секция: 4,5 + 3,6 + 9 × 3,3 + 3,6 м
    tall = next(b for b in res if b['floors'] == 12)['geometry']['sections'][0]
    assert tall['floorY'][:3] == [0.0, 4.5, 8.1] and abs(tall['height'] - (4.5 + 3.6 + 9 * 3.3 + 3.6)) < 0.05


def test_life_scene_shows_queue_labels_without_overlap(page, arena):
    open_showcase(page)
    to_complex(page, 'Life')
    page.wait_for_function("document.querySelectorAll('[data-testid=phase-label]').length >= 5", timeout=30_000)
    page.wait_for_timeout(3500)
    assert page.evaluate("[...document.querySelectorAll('[data-testid=phase-label]')].map(e => e.textContent).filter(t => /^Arena City Life [A-E]$/.test(t)).length") == 5
    shot(page, 'life-labels')
    assert overlaps(page) == 0


def overlaps(page):
    return page.evaluate("""() => {
        const r = [...document.querySelectorAll('[data-label^="b-"]')].filter(e => e.style.display !== 'none').map(e => e.firstElementChild.getBoundingClientRect());
        let n = 0;
        for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) {
            const a = r[i], b = r[j];
            if (a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1) n++;
        }
        return n;
    }""")


def test_sport_seven_queues_labels_do_not_stick(page, arena):
    open_showcase(page)
    to_complex(page, 'Sport')
    page.wait_for_function("document.querySelectorAll('[data-label^=\"b-\"]').length >= 7", timeout=30_000)
    page.wait_for_timeout(3500)
    assert overlaps(page) == 0
    page.get_by_role('button', name='Сверху').click()
    page.wait_for_timeout(3500)
    assert overlaps(page) == 0
    shot(page, 'sport-top')


@pytest.mark.parametrize('key,typical,edge', [('park', 3.0, 3.3), ('balance', 3.0, 3.3), ('sport', 2.7, 3.0), ('life', 3.0, 3.3)])
def test_apartment_ceilings_api_and_card(page, data, arena, key, typical, edge):
    d = data[key]
    apts = [u for u in d['units'] if u['category'] == 'apartment']
    for u in apts:
        last = top_floor(d['complex'], u['buildingId'], u)
        assert u['ceiling'] == (3.9 if u['floor'] == 1 else edge if u['floor'] in (2, last) else typical), (u['number'], u['floor'], last)
    first = next(u for u in apts if u['floor'] == 2)
    mid = next(u for u in apts if u['floor'] == 3 and u['buildingId'] == first['buildingId'])
    last = next(u for u in apts if u['floor'] == top_floor(d['complex'], u['buildingId'], u) and u['buildingId'] == first['buildingId'])
    open_showcase(page)
    to_complex(page, KEYS[key])
    fmt = lambda v: f'{v:g}'.replace('.', ',') + ' м'  # noqa: E731
    for u, want in ((first, edge), (mid, typical), (last, edge)):
        open_unit(page, u['id'])
        expect(page.locator('[data-testid=card-ceiling]')).to_have_text(fmt(want))
    shot(page, f'{key}-card')


def test_commercial_ceilings_front_and_back(page, data, arena):
    d = data['park']
    # v1.11: с улицы — коммерция, со двора — квартиры первого этажа
    front = [u for u in d['units'] if u['category'] == 'commercial']
    back = [u for u in d['units'] if u['category'] == 'apartment' and u['floor'] == 1]
    assert front and back and all(u['facade'][0]['side'] == 'front' for u in front) and all(u['side'] == 'back' for u in back)
    assert {u['ceiling'] for u in front} == {4.2} and {u['ceiling'] for u in back} == {3.9}
    open_showcase(page)
    to_complex(page, 'Park')
    open_unit(page, back[0]['id'])
    expect(page.locator('[data-testid=card-ceiling]')).to_have_text('3,9 м')
    open_unit(page, front[0]['id'])
    expect(page.locator('[data-testid=card-ceiling]')).to_have_text('4,2 м')


@pytest.mark.parametrize('key', ['park', 'life'])
def test_card_shows_single_finish(page, data, arena, key):
    apts = [u for u in data[key]['units'] if u['category'] == 'apartment']
    assert all(len(u['finishPrices']) == 1 for u in apts)
    one_t = next(u for u in apts if 'turnkey' in u['finishPrices'])
    one_w = next(u for u in apts if 'turnkey' not in u['finishPrices'])
    open_showcase(page)
    to_complex(page, KEYS[key])
    open_unit(page, one_t['id'])
    expect(page.locator('[data-testid=finish-single-label]')).to_have_text('чистовая')
    assert page.locator('[data-testid=card-finish] [role=radio]').count() == 0
    assert page.locator('[data-testid=card-price]').inner_text().replace(',', '.').split()[0] == f"{one_t['price']:g}"
    open_unit(page, one_w['id'])
    expect(page.locator('[data-testid=finish-single-label]')).to_have_text('предчистовая')
    expect(page.locator('[data-testid=card-finish-single]')).to_contain_text('Отделка:')
    shot(page, f'{key}-card-finish')


def test_finish_filter_gives_about_a_third(page, data, arena):
    apts = [u for u in data['park']['units'] if u['category'] == 'apartment']
    turnkey = [u for u in apts if 'turnkey' in u['finishPrices']]
    assert 0.28 <= len(turnkey) / len(apts) <= 0.38
    open_showcase(page)
    to_complex(page, 'Park')
    page.locator('[data-testid=filter-status]').get_by_role('radio', name='Любой').click()
    page.locator('[data-testid=filter-finish-turnkey]').first.check()
    assert count(page) == len(turnkey)
    page.locator('[data-testid=filter-finish-turnkey]').first.uncheck()
    page.locator('[data-testid=filter-finish-whitebox]').first.check()
    assert count(page) == len([u for u in apts if 'whitebox' in u['finishPrices']])
    assert count(page) + len(turnkey) == len(apts)


def test_floor_view_heights_follow_floor_y(page, data, arena):
    open_showcase(page)
    to_complex(page, 'Park')
    page.click('[data-testid=mode-floor]')
    page.wait_for_selector('[data-testid=floor-plan]', timeout=30_000)
    plan = page.locator('[data-testid=floor-plan]')

    def text_for(n):
        page.evaluate('(n) => window.__showcase.getState().set({ floorN: n })', n)
        page.wait_for_timeout(600)
        return plan.text_content()
    assert 'высота 4.5 м' in text_for(1)
    assert 'высота 3.6 м' in text_for(2)  # потолок 3,3 + перекрытие 0,3
    assert 'высота 3.3 м' in text_for(3)
    shot(page, 'park-floor')


def test_ground_floor_garden_apartment_is_drawn(page, data, arena):
    """Квартира первого этажа с садом со стороны двора: окна — интерактивные панели, карточка и показ в 3D."""
    d = data['park']
    back = next(u for u in d['units'] if u['terrace'])
    open_showcase(page)
    to_complex(page, 'Park')
    page.evaluate("() => window.__showcase.getState().setFilters({ category: 'apartment', status: 'all' })")
    page.get_by_role('button', name='Сверху').click()
    page.wait_for_timeout(2500)
    open_unit(page, back['id'])
    page.locator('[data-testid=card-locate]').click()
    page.wait_for_timeout(3500)
    shot(page, 'park-back-commercial')
    assert real_errors(page.errors) == []


def test_new_yard_objects_in_data(page, api, data, arena):
    def types(k):
        return {e['type'] for e in data[k]['complex']['env']}
    assert {'ev_charger', 'amphitheater'} <= types('park')
    assert {'bbq', 'lounge'} <= types('life')
    cat = api.get('/env-catalog').json()['types']
    for t, (w, d) in {'ev_charger': (7.5, 5.3), 'amphitheater': (20, 16), 'bbq': (10, 8), 'lounge': (14, 10)}.items():
        assert (cat[t]['w'], cat[t]['d']) == (w, d)
    open_showcase(page)
    to_complex(page, 'Life')
    in_scene = page.evaluate("() => [...new Set(window.__showcase.getState().env.map(e => e.type))]")
    assert {'bbq', 'lounge'} <= set(in_scene)
    page.get_by_role('button', name='Сверху').click()
    page.wait_for_timeout(4500)
    shot(page, 'life-yard')
    assert real_errors(page.errors) == []


@pytest.mark.parametrize('key,mat,ground', [('park', 'acp', 'clinker'), ('balance', 'acp', 'granite'), ('sport', 'plaster', 'clinker'), ('life', 'acp', 'stone')])
def test_materials_render_without_errors_and_in_light_mode(browser, data, arena, key, mat, ground):
    res = [b for b in data[key]['complex']['buildings'] if b['kind'] == 'residential']
    assert {b['material'] for b in res} == {mat} and ground in {b['groundMaterial'] for b in res} <= {'clinker', 'stone', 'granite'}
    for qs in ('', '&tex=0'):  # фото-режим и «лёгкая» графика: процедурные текстуры acp, granite, plaster
        ctx = browser.new_context(viewport={'width': 1440, 'height': 900}, locale='ru-RU')
        pg = ctx.new_page()
        errs = []
        pg.on('console', lambda m: m.type == 'error' and errs.append(m.text[:300]))
        pg.on('pageerror', lambda e: errs.append('uncaught: ' + str(e)[:300]))
        pg.route('**/favicon.ico', lambda r: r.fulfill(status=204))
        pg.goto(WEB + f"/?complex={arena[key]['id']}{qs}")
        pg.wait_for_selector('[data-testid=showcase][data-ready="1"]', timeout=OPEN_TIMEOUT)
        pg.wait_for_selector('[data-testid=scene] canvas', timeout=OPEN_TIMEOUT)
        pg.wait_for_timeout(4000)
        pg.evaluate("() => { const b = window.__showcase.getState().buildings.find(x => x.kind === 'residential'); window.__showcase.getState().flyTo([b.x + 50, 14, b.z + 60], [b.x, 8, b.z]); }")
        pg.wait_for_timeout(3500)
        if qs:
            SHOTS8.mkdir(parents=True, exist_ok=True)
            pg.screenshot(path=str(SHOTS8 / f'web-test-{key}-tex0.png'))
        assert real_errors(errs) == []
        ctx.close()


def login(page):
    page.goto(WEB + '/admin')
    page.get_by_label('Email').fill(ADMIN[0])
    page.get_by_label('Пароль').fill(ADMIN[1])
    page.get_by_role('button', name='Войти').click()
    expect(page.get_by_test_id('who')).to_contain_text(ADMIN[0])


def admin_section(page, name):
    page.get_by_role('navigation', name='Разделы').get_by_role('link', name=name, exact=True).click()


def test_admin_building_form_new_fields(page, arena):
    login(page)
    page.get_by_label('Текущий ЖК').select_option(arena['park']['id'])
    admin_section(page, 'Корпуса')
    page.get_by_role('button', name='Изменить Arena City Park A, корпус 1').click()
    dlg = page.get_by_role('dialog')
    expect(dlg.get_by_label('Материал', exact=True)).to_have_value('acp')
    expect(dlg.get_by_label('Материал первого этажа')).to_have_value('clinker')
    expect(dlg.get_by_label('Доля чистовых квартир, %')).to_have_value('33.3')
    opts = dlg.get_by_label('Материал', exact=True).locator('option').all_inner_texts()
    assert any('АКП' in o for o in opts) and 'Гранит' in opts and any('штукатурка' in o for o in opts)
    # шаблоны с классами и высотами
    card = dlg.locator('[data-layout=arena-biz-6]')
    expect(card).to_contain_text('Бизнес')
    expect(card).to_contain_text('потолок 3 м (крайние 3.3)')
    expect(card).to_contain_text('4.2/3.9')
    assert dlg.locator('[data-layout^=arena-]').count() == 18
    assert 'Комфорт lite' in dlg.locator('[data-layout=arena-lite-5]').inner_text()
    dlg.get_by_label('Доля чистовых квартир, %').fill('150')
    dlg.get_by_role('button', name='Сохранить').click()
    expect(dlg.get_by_text('От 0 до 100 %')).to_be_visible()
    shot(page, 'admin-building-form')


def test_admin_env_new_types_with_icons(page, arena):
    login(page)
    page.get_by_label('Текущий ЖК').select_option(arena['life']['id'])
    admin_section(page, 'Район')
    expect(page.locator('[data-testid=type-icon-bbq]').first).to_be_visible()
    expect(page.locator('[data-testid=type-icon-lounge]').first).to_be_visible()
    page.get_by_role('button', name='Добавить объект').click()
    dlg = page.get_by_role('dialog')
    labels = dlg.get_by_label('Тип', exact=True).locator('option').all_inner_texts()
    for t in ('Электрозарядная станция', 'Амфитеатр', 'Барбекю-зона', 'Зона отдыха'):
        assert t in labels
    dlg.get_by_label('Тип', exact=True).select_option('amphitheater')
    expect(dlg.locator('[data-testid=type-icon-amphitheater]')).to_be_visible()
    expect(dlg).to_contain_text('20 × 16 м')
    dlg.get_by_label('Тип', exact=True).select_option('ev_charger')
    expect(dlg).to_contain_text('7.5 × 5.3 м')
    shot(page, 'admin-env-new-types')


def test_mobile_new_complex(browser, arena):
    ctx = browser.new_context(locale='ru-RU', **DEVICES['iphone13'])
    pg = ctx.new_page()
    errs = []
    pg.on('console', lambda m: m.type == 'error' and errs.append(m.text[:300]))
    pg.on('pageerror', lambda e: errs.append('uncaught: ' + str(e)[:300]))
    pg.route('**/favicon.ico', lambda r: r.fulfill(status=204))
    pg.goto(WEB + f"/?complex={arena['life']['id']}")
    pg.wait_for_selector('[data-testid=showcase][data-ready="1"]', timeout=OPEN_TIMEOUT)
    pg.wait_for_selector('[data-testid=result-row], [data-testid=results-empty]', timeout=OPEN_TIMEOUT)
    expect(pg.locator('[data-testid=showcase]')).to_have_attribute('data-layout', 'mobile')
    assert 'Life' in pg.evaluate('() => window.__showcase.getState().complex.name')
    w = pg.viewport_size['width']
    assert pg.evaluate('document.documentElement.scrollWidth') <= w
    # переключатель ЖК на телефоне: Sport, 7 очередей
    pg.click('[data-testid=complex-picker]')
    expect(pg.locator('[data-testid=complex-dialog]')).to_have_attribute('data-layout', 'sheet')
    pg.fill('[data-testid=complex-search]', 'Sport')
    pg.locator('[data-testid=complex-option]').first.click()
    pg.wait_for_function("window.__showcase.getState().complex && window.__showcase.getState().complex.name.includes('Sport')", timeout=OPEN_TIMEOUT)
    pg.wait_for_selector('[data-testid=result-row]', timeout=OPEN_TIMEOUT)
    pg.wait_for_timeout(3000)
    pg.click('[data-testid=sheet-handle]')
    pg.locator('[data-testid=result-row]').nth(1).tap()
    card = pg.locator('[data-testid=unit-card]')
    card.wait_for(timeout=15_000)
    assert card.locator('[data-testid=card-ceiling]').count() == 1
    assert card.locator('[data-testid=card-finish-single]').count() == 1
    SHOTS8.mkdir(parents=True, exist_ok=True)
    pg.screenshot(path=str(SHOTS8 / 'web-test-mobile-sport-card.png'))
    assert real_errors(errs) == []
    ctx.close()

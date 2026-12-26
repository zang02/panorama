"""Этап 8б (контракт 1.7): район Arena City в витрине. Окно выбора ЖК, очереди-квадраты (метки, фильтр, карточка),
паркинг по очередям, соседние ЖК района контекстом, улицы и аллеи по одному разу, админка (район, очередь, кладовые).
Нужен сид витрины showcase.json. Запуск: ZHK_SITE=http://127.0.0.1:8203 python3 -m pytest -q e2e/web/test_web_district.py"""
import os
import pathlib

import pytest
from playwright.sync_api import expect

from conftest import ADMIN, WEB, real_errors
from test_web_arena import (SHOTS8, all_units, arena, count, data, login, admin_section, open_unit, to_complex)  # noqa: F401
from test_web_mobile import DEVICES
from test_web_showcase import OPEN_TIMEOUT, open_showcase

SHOTS = pathlib.Path(os.environ.get('ZHK_SHOTS8B', '/tmp/zhk-shots/s8b'))


def shot(page, name):
    SHOTS.mkdir(parents=True, exist_ok=True)
    page.screenshot(path=str(SHOTS / f'web-test-{name}.png'), timeout=180_000)


def open_complex(page, name):
    """Открывает витрину и переключается на ЖК с названием name (если открыт другой)."""
    open_showcase(page, '/?q=low')
    if name not in page.locator('[data-testid=complex-name]').first.inner_text():
        to_complex(page, name)


def open_picker(page):
    page.click('[data-testid=complex-picker]')
    page.wait_for_selector('[data-testid=complex-dialog]')


def scene_count(page, name):
    return page.evaluate("(n) => { let c = 0; window.__scene.traverse(o => { if (o.name === n) c++; }); return c; }", name)


# ---------- окно выбора ЖК ----------

def test_picker_opens_with_focus_and_aria(page, arena):
    open_showcase(page, '/?q=low')
    expect(page.locator('[data-testid=complex-select]')).to_have_count(0)  # вместо <select>
    open_picker(page)
    dlg = page.locator('[data-testid=complex-dialog]')
    expect(dlg).to_have_attribute('role', 'dialog')
    expect(dlg).to_have_attribute('aria-modal', 'true')
    expect(dlg).to_have_attribute('data-layout', 'popover')
    assert page.evaluate('document.activeElement.dataset.testid') == 'complex-search'
    expect(page.locator('[data-testid=complex-list]')).to_have_attribute('role', 'listbox')
    assert page.locator('[role=option]').count() == 5
    box = dlg.bounding_box()
    assert 360 <= box['width'] <= 400
    shot(page, 'picker-desktop')


def test_picker_groups_free_counts_and_active_mark(page, arena):
    open_showcase(page, '/?q=low')
    open_picker(page)
    groups = page.locator('[data-testid=complex-group]')
    assert [g.get_attribute('data-group') for g in groups.all()] == ['Arena City', 'Другие ЖК']
    expect(groups.first.locator('[role=option]')).to_have_count(4)
    first = page.locator('[data-testid=complex-option]').first
    assert 'свободно' in first.inner_text() and ' из ' in first.inner_text()
    assert page.locator('[role=option][aria-selected=true]').count() == 1


def test_picker_filter_life_and_empty(page, arena):
    open_showcase(page, '/?q=low')
    open_picker(page)
    page.fill('[data-testid=complex-search]', 'life')
    opts = page.locator('[data-testid=complex-option]')
    expect(opts).to_have_count(1)
    assert 'Life' in opts.first.inner_text()
    page.fill('[data-testid=complex-search]', 'жк «PARK')   # без учёта регистра, слово «ЖК» и кавычки не мешают
    assert 'Park' in page.locator('[data-testid=complex-option]').first.inner_text()
    page.fill('[data-testid=complex-search]', 'zzzz')
    expect(page.locator('[data-testid=complex-empty]')).to_have_text('Ничего не найдено')


def test_picker_keyboard_enter_and_click_switch(page, arena):
    open_showcase(page, '/?q=low')
    to_complex(page, 'Life')                      # клик по строке
    assert 'Life' in page.locator('[data-testid=complex-name]').first.inner_text()
    open_picker(page)
    page.fill('[data-testid=complex-search]', 'arena')
    page.keyboard.press('ArrowDown')
    page.keyboard.press('Enter')                  # ↓ и Enter
    page.wait_for_function("document.querySelector('[data-testid=complex-dialog]') === null")
    page.wait_for_function("(() => { const s = window.__showcase.getState(); return s.complex && s.complex.id !== '" + arena['life']['id'] + "' && s.complexId === s.complex.id; })()", timeout=OPEN_TIMEOUT)
    assert real_errors(page.errors) == []


def test_picker_escape_and_outside_click_close(page, arena):
    open_showcase(page, '/?q=low')
    open_picker(page)
    page.keyboard.press('Escape')
    expect(page.locator('[data-testid=complex-dialog]')).to_have_count(0)
    assert page.evaluate('document.activeElement.dataset.testid') == 'complex-picker'
    open_picker(page)
    page.mouse.click(900, 700)
    expect(page.locator('[data-testid=complex-dialog]')).to_have_count(0)


def test_picker_is_full_height_sheet_on_mobile(browser, arena):
    ctx = browser.new_context(viewport={'width': 390, 'height': 844}, locale='ru-RU', has_touch=True, is_mobile=True)
    pg = ctx.new_page()
    pg.goto(WEB + '/')
    pg.wait_for_selector('[data-testid=showcase][data-ready="1"]', timeout=OPEN_TIMEOUT)
    pg.click('[data-testid=complex-picker]')
    dlg = pg.locator('[data-testid=complex-dialog]')
    expect(dlg).to_have_attribute('data-layout', 'sheet')
    box = dlg.bounding_box()
    assert box['width'] >= 388 and box['height'] >= 800 and box['y'] <= 20
    pg.fill('[data-testid=complex-search]', 'sport')
    expect(pg.locator('[data-testid=complex-option]')).to_have_count(1)
    SHOTS.mkdir(parents=True, exist_ok=True)
    pg.screenshot(path=str(SHOTS / 'web-picker-390.png'))
    pg.locator('[data-testid=complex-option]').first.click()
    pg.wait_for_function("window.__showcase.getState().complex && window.__showcase.getState().complex.name.includes('Sport')", timeout=OPEN_TIMEOUT)
    ctx.close()


# ---------- очереди ----------

def test_park_phase_labels_and_click_filters(page, arena):
    open_complex(page, 'Park')
    page.wait_for_function("document.querySelectorAll('[data-testid=phase-label]').length === 5", timeout=30_000)
    texts = page.evaluate("[...document.querySelectorAll('[data-testid=phase-label]')].map(e => e.textContent).sort()")
    assert texts == [f'Arena City Park {c}' for c in 'ABCDE']
    page.locator('[data-testid=phase-label][data-action="phase:C"]').evaluate('e => e.click()')
    assert page.evaluate('window.__showcase.getState().filters.phases') == ['C']
    expect(page.locator('[data-testid=filter-phase-C]')).to_have_attribute('aria-pressed', 'true')
    cam = page.evaluate('window.__showcase.getState().camera')
    assert cam is not None
    page.locator('[data-testid=phase-label][data-action="phase:C"]').evaluate('e => e.click()')   # повторный клик снимает
    assert page.evaluate('window.__showcase.getState().filters.phases') == []
    shot(page, 'park-phases')


def test_phase_filter_counts(page, data, arena):
    open_complex(page, 'Park')
    page.locator('[data-testid=filter-status]').get_by_role('radio', name='Любой').click()
    base = count(page)
    ph = {b['id']: b.get('phase') for b in data['park']['complex']['buildings']}
    n = lambda *p: sum(u['category'] == 'apartment' and ph[u['buildingId']] in p for u in data['park']['units'])  # noqa: E731
    page.click('[data-testid=filter-phase-B]')
    page.wait_for_timeout(300)
    assert count(page) == n('B') > 250
    page.click('[data-testid=filter-phase-A]')   # несколько очередей сразу
    page.wait_for_timeout(300)
    assert count(page) == n('A', 'B')
    page.click('[data-testid=filter-phase-A]')
    page.click('[data-testid=filter-phase-B]')
    page.wait_for_timeout(300)
    assert count(page) == base


def test_card_shows_phase_building_section_floor_ceiling(page, data, arena):
    d = data['park']
    b1 = next(b for b in d['complex']['buildings'] if b['code'] == 'A1')
    u = next(u for u in d['units'] if u['buildingId'] == b1['id'] and u['category'] == 'apartment' and u['section'] == 2 and u['floor'] == 3)
    open_complex(page, 'Park')
    open_unit(page, u['id'])
    expect(page.locator('[data-testid=card-place]')).to_have_text('Очередь A · корпус A1 · секция 2 · этаж 3 · потолок 3,0 м')
    shot(page, 'card-phase')


def test_building_labels_are_small_codes(page, arena):
    open_complex(page, 'Park')
    page.wait_for_function("document.querySelectorAll('[data-label^=\"b-\"]').length >= 25", timeout=30_000)
    texts = page.evaluate("[...document.querySelectorAll('[data-label^=\"b-\"]')].map(e => e.textContent)")
    assert 'A1' in texts and 'E4' in texts or 'E5' in texts


# ---------- паркинги ----------

def test_parking_phase_picker_counts_and_storages(page, data, arena):
    open_complex(page, 'Park')
    page.click('[data-testid=mode-parking]')
    page.wait_for_selector('[data-testid=parking-sites]')
    assert page.locator('[data-testid=parking-sites] button').all_inner_texts() == ['PA', 'PB', 'PC', 'PD', 'PE']
    units = data['park']['units']
    total = len([u for u in units if u['category'] == 'parking'])
    for code in ('PA', 'PC', 'PE'):
        page.click(f'[data-testid=parking-site-{code}]')
        b = next(b for b in data['park']['complex']['buildings'] if b['code'] == code)
        mine = [u for u in units if u['buildingId'] == b['id']]
        spots = len([u for u in mine if u['category'] == 'parking'])
        stor = len([u for u in mine if u['category'] == 'storage'])
        assert stor >= 12
        expect(page.locator('[data-testid=parking-site-spots]')).to_have_text(str(spots))
        expect(page.locator('[data-testid=parking-site-storages]')).to_have_text(str(stor))
        expect(page.locator('[data-testid=parking-total-spots]')).to_have_text(str(total))
        assert page.evaluate('window.__showcase.getState().parkingBuildingId') == b['id']
    # список мест — выбранного паркинга
    assert count(page) == len([u for u in units if u['buildingId'] == b['id'] and u['category'] == 'parking'])
    page.click('[data-testid=parking-open-plan]')
    expect(page.locator('[data-testid=parking-plan]').first).to_be_visible(timeout=15_000)
    shot(page, 'parking-pe')
    assert real_errors(page.errors) == []


def test_sport_has_no_parking(page, data, arena):
    assert not [b for b in data['sport']['complex']['buildings'] if b['kind'] == 'parking']
    open_complex(page, 'Sport')
    assert page.locator('[data-testid=mode-parking]').count() == 0


# ---------- район в сцене ----------

def test_three_neighbors_and_switch_by_label(page, arena):
    open_complex(page, 'Park')
    page.wait_for_function("window.__showcase.getState().neighbors.length === 3", timeout=OPEN_TIMEOUT)
    labels = page.locator('[data-testid=neighbor-label]')
    page.wait_for_function("document.querySelectorAll('[data-testid=neighbor-label]').length === 3")
    names = sorted(labels.all_text_contents())
    assert names == ['ЖК «Arena City Balance»', 'ЖК «Arena City Life»', 'ЖК «Arena City Sport»']
    assert scene_count(page, 'massing') == 3                      # соседи — упрощённые объёмы, по группе на ЖК
    assert page.evaluate("(() => { const s = window.__showcase.getState(); const ids = new Set(s.buildings.map(b => b.id)); return s.units.every(u => ids.has(u.buildingId)); })()")  # квартир соседей нет
    page.locator('[data-testid=neighbor-label]', has_text='Balance').evaluate('e => e.click()')
    page.wait_for_function("window.__showcase.getState().complex && window.__showcase.getState().complex.name.includes('Balance') && window.__showcase.getState().complexId === window.__showcase.getState().complex.id", timeout=OPEN_TIMEOUT)
    assert page.evaluate('window.__showcase.getState().neighbors.length') == 3
    assert page.evaluate('window.__showcase.getState().filters.phases') == []


def test_lane_and_promenade_drawn_once(page, api, arena):
    keys = {'lane': set(), 'promenade': set()}
    for c in arena.values():
        for e in api.get(f"/complexes/{c['id']}").json()['env']:
            if e['type'] in keys:
                keys[e['type']].add((e['x'], e['z'], e['rot'], e['w'], e['d']))
    open_complex(page, 'Park')
    page.wait_for_function("window.__showcase.getState().neighbors.length === 3", timeout=OPEN_TIMEOUT)
    page.wait_for_timeout(2500)
    assert scene_count(page, 'env-lane') == len(keys['lane'])
    assert scene_count(page, 'env-promenade') == len(keys['promenade'])


def test_infra_list_has_no_yard_objects(page, arena):
    open_complex(page, 'Park')
    page.wait_for_selector('[data-testid=infra-row]', timeout=20_000)
    txt = page.locator('[data-testid=infra-list]').inner_text()
    assert 'Прогулочная аллея' in txt
    for yard in ('Амфитеатр', 'Детская площадка', 'КПП', 'Двор очереди'):
        assert yard not in txt


def test_aurora_unchanged_without_district(page, arena):
    open_showcase(page, '/?q=low')
    to_complex(page, 'Аврора')
    page.wait_for_selector('[data-testid=result-row]', timeout=OPEN_TIMEOUT)
    assert page.evaluate('window.__showcase.getState().neighbors.length') == 0
    assert page.locator('[data-testid=filter-phase]').count() == 0
    assert page.locator('[data-testid=phase-label]').count() == 0
    assert real_errors(page.errors) == []


# ---------- админка ----------

def test_admin_saves_district_phase_and_storage_bays(page, api, admin_h, arena):
    login(page)
    admin_section(page, 'ЖК')
    page.get_by_role('button', name='Создать ЖК').click()
    dlg = page.get_by_role('dialog')
    dlg.get_by_label('Название', exact=True).fill('ЖК «Тест района»')
    dlg.get_by_label('Район').fill('test-district')
    dlg.get_by_role('button', name='Сохранить').click()
    expect(page.get_by_text('ЖК «ЖК «Тест района»» создан')).to_be_visible(timeout=15_000)
    created = next(c for c in api.get('/complexes').json() if 'Тест района' in c['name'])
    try:
        assert created['district'] == 'test-district'
        page.get_by_role('button', name=f"Переименовать {created['name']}").click()
        dlg = page.get_by_role('dialog')
        expect(dlg.get_by_label('Район')).to_have_value('test-district')
        dlg.get_by_label('Район').fill('')
        dlg.get_by_role('button', name='Сохранить').click()
        page.wait_for_timeout(1500)
        assert next(c for c in api.get('/complexes').json() if c['id'] == created['id'])['district'] is None
    finally:
        api.delete(f"/complexes/{created['id']}", headers=admin_h)
    # корпус: очередь и блоки под кладовые у подземного паркинга Park
    page.get_by_label('Текущий ЖК').select_option(arena['park']['id'])
    admin_section(page, 'Корпуса')
    page.get_by_role('button', name='Изменить Arena City Park A, подземный паркинг').click()
    dlg = page.get_by_role('dialog')
    expect(dlg.get_by_label('Очередь')).to_have_value('A')
    expect(dlg.get_by_label('Блоков под кладовые')).to_have_value('18')
    pa = lambda: next(b for b in api.get(f"/complexes/{arena['park']['id']}").json()['buildings'] if b['code'] == 'PA')  # noqa: E731
    try:
        dlg.get_by_label('Блоков под кладовые').fill('16')
        dlg.get_by_role('button', name='Сохранить').click()
        page.wait_for_timeout(3000)
        assert pa()['storageBays'] == 16 and pa()['phase'] == 'A'
    finally:
        r = api.put(f"/buildings/{pa()['id']}", headers=admin_h, json={**{k: pa()[k] for k in ('name', 'code', 'kind', 'frame', 'material', 'color', 'x', 'z', 'rot', 'ptype', 'w', 'd', 'rampSide', 'rampAt', 'layout', 'sections', 'sectionFloors', 'floors', 'perFloor', 'phase')}, 'storageBays': 18, 'finishes': [], 'groundMaterial': None, 'finishMix': None})
        assert r.status_code == 200, r.text
    assert pa()['storageBays'] == 18


def test_admin_env_has_lane_and_promenade(page, arena):
    login(page)
    page.get_by_label('Текущий ЖК').select_option(arena['park']['id'])
    admin_section(page, 'Район')
    page.get_by_role('button', name='Добавить объект').click()
    dlg = page.get_by_role('dialog')
    labels = dlg.get_by_label('Тип', exact=True).locator('option').all_inner_texts()
    assert 'Улица района' in labels and 'Прогулочная аллея' in labels
    dlg.get_by_label('Тип', exact=True).select_option('lane')
    expect(dlg).to_contain_text('200 × 20 м')

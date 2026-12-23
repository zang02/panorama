"""Этап 11 на React-витрине и в админке: реальная нумерация (Unit.label), поиск по номеру, отделка в расчёте, 3D-вид квартиры в разрезе.
Нужен сид витрины showcase.json (Arena City Park и «Аврора» с тремя отделками) и бэкенд 1.10.
Запуск: ZHK_SITE=http://127.0.0.1:8203 python3 -m pytest -q e2e/web/test_web_stage11.py
Скриншоты — /home/claude/shots/s11 (ZHK_SHOTS11)."""
import csv
import io
import os
import pathlib
import re
import sys

import pytest
from playwright.sync_api import expect

from conftest import ADMIN, WEB, real_errors
from test_web_admin import login, section
from test_web_mobile import DEVICES
from test_web_showcase import OPEN_TIMEOUT, open_showcase

ROOT = pathlib.Path(__file__).resolve().parents[2]
SHOTS11 = pathlib.Path(os.environ.get('ZHK_SHOTS11', '/home/claude/shots/s11'))
sys.path.insert(0, str(ROOT / 'contract' / 'tools'))
import numbering as REF  # noqa: E402  эталон нумерации

FINISH_ORDER = ['rough', 'whitebox', 'turnkey']
FINISH_RU = {'rough': 'Черновая', 'whitebox': 'Предчистовая', 'turnkey': 'Чистовая'}


def shot(page, name):
    SHOTS11.mkdir(parents=True, exist_ok=True)
    page.screenshot(path=str(SHOTS11 / f'web-{name}.png'))


def all_units(api, cid, **q):
    out, off = [], 0
    while True:
        page = api.get(f'/complexes/{cid}/units', params={'limit': 500, 'offset': off, **q}).json()
        out += page['items']
        off += 500
        if off >= page['total']:
            return out


@pytest.fixture(scope='module')
def world(api):
    cs = api.get('/complexes').json()
    park = next((c for c in cs if 'Arena City Park' in c['name']), None)
    aurora = next((c for c in cs if 'Аврора' in c['name']), None)
    if not park or not aurora:
        pytest.skip('нужен сид витрины showcase.json')
    out = {}
    for key, c in (('park', park), ('aurora', aurora)):
        d = api.get(f"/complexes/{c['id']}").json()
        out[key] = {'c': d, 'b': {b['id']: b for b in d['buildings']}, 'all': all_units(api, c['id'])}
        out[key]['apts'] = [u for u in out[key]['all'] if u['category'] == 'apartment' and u['status'] == 'free']
    return out


def pick3(w, rooms=2, nauryz=False):
    """Свободная квартира «Авроры» в трёх отделках (Наурыз проходят только студии)."""
    for u in w['aurora']['apts']:
        fp = u.get('finishPrices') or {}
        if len(fp) == 3 and u['rooms'] == rooms and (not nauryz or 'otbasy-nauryz' in u['financing']['programs']):
            return u
    raise AssertionError('нет квартиры в трёх отделках')


def open_card(page, w, key, u, wait_buy=False):
    open_showcase(page, f"/?complex={w[key]['c']['id']}&unit={u['id']}", wait=False)
    page.wait_for_selector('[data-testid=unit-card]', timeout=OPEN_TIMEOUT)
    if wait_buy:
        page.wait_for_selector('[data-testid=buy-tabs]', timeout=30_000)


def to_nauryz(page):
    page.click('[data-testid=buy-tab-mortgage]')
    page.wait_for_selector('[data-testid=buy-panel-mortgage]')
    page.select_option('[data-testid=buy-program]', 'otbasy-nauryz')


# ---------------------------------------------------------------- нумерация

def test_numbering_park_matches_reference_by_phases(api, world):
    """API отдаёт ту же нумерацию, что эталон contract/tools/numbering.py, по очередям Park; у нежилых два номера."""
    w = world['park']
    bs, us = w['c']['buildings'], w['all']
    ref = REF.number_units(bs, us)
    bad = [u['number'] for u in us if (u['no'], u['npNo'], u['label']) != (ref[u['id']]['no'], ref[u['id']]['npNo'], ref[u['id']]['label'])]
    assert bad == []
    phases = {b.get('phase') for b in bs if b['kind'] == 'residential'}
    assert len(phases) >= 2
    for ph in phases:  # в каждой очереди квартиры идут 1…N без пропусков
        ids = {b['id'] for b in bs if b.get('phase') == ph}
        nos = sorted(u['no'] for u in us if u['category'] == 'apartment' and u['buildingId'] in ids)
        assert nos == list(range(1, len(nos) + 1))
    spot = next(u for u in us if u['category'] == 'parking')
    assert re.fullmatch(r'Машино-место № \d+ \(\d+\)', spot['label']) and spot['npNo'] > spot['no']


def test_card_title_shows_label_not_code(page, world):
    w = world['park']
    for ph in sorted({b.get('phase') for b in w['c']['buildings'] if b['kind'] == 'residential'})[:2]:
        u = next(u for u in w['apts'] if w['b'][u['buildingId']].get('phase') == ph)
        open_card(page, world, 'park', u)
        label = page.locator('[data-testid=card-label]').inner_text()
        assert label == u['label'] and re.fullmatch(r'кв\. \d+', label)
        assert u['number'] not in page.locator('[data-testid=unit-card]').first.inner_text().split('Способы покупки')[0]
        assert w['b'][u['buildingId']]['name'] in page.locator('[data-testid=unit-card] header').inner_text()
    assert real_errors(page.errors) == []


def test_hover_tooltip_and_list_show_label(page, world):
    u = world['park']['apts'][0]
    open_showcase(page, f"/?complex={world['park']['c']['id']}")
    row = page.locator(f'[data-testid=result-row][data-unit-id="{u["id"]}"]')
    # строка списка: подпись, а не код A1-201
    page.evaluate("id => window.__showcase.getState().setHover(id, {x: 700, y: 400})", u['id'])
    tip = page.locator('[data-testid=hover-card]')
    expect(tip).to_be_visible()
    assert u['label'] in tip.inner_text() and u['number'] not in tip.inner_text()
    txt = page.locator('[data-testid=result-row]').first.inner_text()
    assert re.search(r'кв\. \d+', txt) and not re.search(r'[A-Z]\d-\d{3}', txt)
    if row.count():
        assert u['label'] in row.inner_text()


def search(page, text):
    page.fill('[data-testid=filter-search]', text)
    page.wait_for_timeout(250)


def test_search_by_number_apartment(page, api, world):
    cid = world['park']['c']['id']
    open_showcase(page, f'/?complex={cid}')
    search(page, 'кв 12')
    want = api.get(f'/complexes/{cid}/units', params={'no': 12, 'category': 'apartment', 'status': 'free', 'limit': 1}).json()['total']
    assert want >= 1
    n = int(page.locator('[data-testid=results-count-value]').first.inner_text())
    assert n == want
    rows = page.locator('[data-testid=result-row]').all_inner_texts()
    assert all('кв. 12 ·' in r for r in rows)
    search(page, '125')
    assert all('кв. 125 ·' in r for r in page.locator('[data-testid=result-row]').all_inner_texts())
    search(page, 'вася')
    expect(page.locator('[data-testid=filter-search-hint]')).to_be_visible()


def test_search_by_number_parking(page, api, world):
    cid = world['park']['c']['id']
    open_showcase(page, f'/?complex={cid}')
    search(page, 'паркинг 3')
    want = api.get(f'/complexes/{cid}/units', params={'no': 3, 'category': 'parking', 'status': 'free', 'limit': 1}).json()['total']
    assert want >= 1
    assert int(page.locator('[data-testid=results-count-value]').first.inner_text()) == want
    rows = page.locator('[data-testid=result-row]').all_inner_texts()
    assert all(re.search(r'Машино-место № 3 \(\d+\)', r) for r in rows)
    # в пределах выбранной очереди
    free3 = [world['park']['b'][u['buildingId']]['phase'] for u in world['park']['all'] if u['category'] == 'parking' and u['no'] == 3 and u['status'] == 'free']
    ph = free3[0]
    page.click(f'[data-testid=filter-phase-{ph}]')
    n = int(page.locator('[data-testid=results-count-value]').first.inner_text())
    assert n == free3.count(ph) >= 1
    assert real_errors(page.errors) == []


def test_parking_plan_and_table_labels(page, world):
    w = world['park']
    open_showcase(page, f"/?complex={w['c']['id']}")
    page.click('[data-testid=mode-parking]')
    page.click('[data-testid=parking-open-plan]')
    expect(page.locator('[data-testid=parking-plan]').first).to_be_visible(timeout=15_000)
    sp = page.locator('[data-testid=plan-spot]').first
    sp.wait_for()
    label = sp.get_attribute('data-label')
    assert re.fullmatch(r'Машино-место № \d+ \(\d+\)', label)
    no = re.search(r'№ (\d+)', label).group(1)
    assert sp.locator('text').first.text_content() == f'№ {no}'
    assert sp.locator('title').text_content() == label
    page.locator('[data-testid=plan-spot][data-status=free]').first.dispatch_event('click')
    expect(page.locator('[data-testid=spot-number]')).to_contain_text('Машино-место №')
    shot(page, 'parking-plan')
    assert real_errors(page.errors) == []


# ---------------------------------------------------------------- админка

def test_admin_units_label_code_and_search(page, api, world):
    cid = world['park']['c']['id']
    login(page)
    section(page, 'Квартиры')
    page.get_by_label('Текущий ЖК').select_option(cid)
    expect(page.get_by_test_id('unit-label').first).to_be_visible(timeout=30_000)
    first = page.locator('[data-testid=unit-label]').first.inner_text()
    code = page.locator('[data-testid=unit-code]').first.inner_text()
    assert re.fullmatch(r'кв\. \d+|.+ № \d+ \(\d+\)', first) and re.fullmatch(r'[A-Z]+\d*-.+', code)
    page.fill('[data-testid=admin-search]', '12')
    want = api.get(f'/complexes/{cid}/units', params={'no': 12, 'limit': 1}).json()['total']
    expect(page.get_by_test_id('range')).to_contain_text(f'из {want}')
    labels = page.locator('[data-testid=unit-label]').all_inner_texts()
    assert labels and all(re.search(r'№ 12 \(|кв\. 12$', t) for t in labels)
    shot(page, 'admin-units')
    assert real_errors(page.errors) == []


def test_lead_shows_label_in_admin_and_csv(page, api, world, admin_h):
    w = world['park']
    u = w['apts'][3]
    r = api.post('/leads', json={'unitId': u['id'], 'name': 'Тест этапа 11', 'phone': '+7 700 000 11 11'})
    assert r.status_code in (200, 201), r.text
    assert r.json()['unitLabel'] == u['label']
    login(page)
    section(page, 'Заявки')
    cell = page.get_by_test_id('lead-unit').filter(has_text=u['label']).first
    expect(cell).to_be_visible(timeout=30_000)
    with page.expect_download() as dl:
        page.get_by_role('button', name='Выгрузить CSV').click()
    text = pathlib.Path(dl.value.path()).read_text(encoding='utf-8-sig')
    rows = list(csv.reader(io.StringIO(text), delimiter=';'))
    assert any(row[2] == u['label'] for row in rows[1:]) and 'u_' not in ''.join(r[2] for r in rows[1:])


def test_lead_form_on_card_labels_in_lead(page, api, world):
    u = world['aurora']['apts'][5]
    open_card(page, world, 'aurora', u)
    page.fill('[data-testid=lead-name]', 'Тест карточки')
    page.fill('[data-testid=lead-phone]', '+7 701 111 22 33')
    page.click('[data-testid=lead-submit]')
    expect(page.locator('[data-testid=lead-success]')).to_be_visible()
    leads = api.get('/leads', headers={'Authorization': 'Bearer ' + api.post('/auth/login', json={'email': ADMIN[0], 'password': ADMIN[1]}).json()['token']}).json()
    mine = [l for l in leads if l['name'] == 'Тест карточки' and l['unitId'] == u['id']]
    assert mine and mine[0]['unitLabel'] == u['label']


# ---------------------------------------------------------------- отделка в расчёте

def test_nauryz_dp_min_depends_on_finish(page, api, world):
    u = pick3(world, rooms=0, nauryz=True)
    open_card(page, world, 'aurora', u, wait_buy=True)
    to_nauryz(page)
    for f, mn in (('whitebox', 0.2), ('rough', 0.2), ('turnkey', 0.1)):
        page.click(f'[data-testid=finish-{f}]')
        hint = page.locator('[data-testid=buy-dp-hint]')
        expect(hint).to_have_attribute('data-min', str(mn))
        assert f'от {int(mn * 100)} %' in hint.inner_text() and 'Наурыз' in hint.inner_text()
        assert float(page.locator('[data-testid=buy-dp]').get_attribute('data-min')) == round(mn * 100)
    # сервер считает так же: чистовая с 15 % проходит, предчистовая — нет
    base = {'programId': 'otbasy-nauryz', 'unitId': u['id'], 'dp': 0.15, 'term': 180}
    assert api.post('/finance/quote', json={**base, 'finish': 'turnkey'}).json()['errors'] == []
    assert api.post('/finance/quote', json={**base, 'finish': 'whitebox'}).json()['errors'] == ['взнос меньше 20 %']
    assert real_errors(page.errors) == []


def test_finish_change_changes_payment_matching_api(page, api, world):
    u = pick3(world)
    open_card(page, world, 'aurora', u, wait_buy=True)
    page.click('[data-testid=buy-tab-mortgage]')
    page.select_option('[data-testid=buy-program]', 'bcc-super')
    got = {}
    for f in FINISH_ORDER:
        page.click(f'[data-testid=finish-{f}]')
        page.wait_for_timeout(150)
        monthly = int(re.sub(r'\D', '', page.locator('[data-testid=buy-monthly]').inner_text()))
        dp = float(page.locator('[data-testid=buy-dp]').input_value().replace(',', '.')) / 100
        term = int(page.locator('[data-testid=buy-term]').input_value())
        q = api.post('/finance/quote', json={'programId': 'bcc-super', 'unitId': u['id'], 'dp': dp, 'term': term, 'finish': f}).json()
        assert q['errors'] == [] and abs(q['monthly'] - monthly) <= 1, (f, q['monthly'], monthly)
        got[f] = monthly
    assert len(set(got.values())) == 3  # цены отделок разные — платёж разный
    assert got['rough'] < got['whitebox'] < got['turnkey']


# ---------------------------------------------------------------- 3D-вид в отделке

def open_interior(page, w, u, key='aurora'):
    open_card(page, w, key, u)
    page.click('[data-testid=card-3d-view]')
    page.wait_for_selector('[data-testid=interior-view]', timeout=60_000)
    page.wait_for_function("+document.querySelector('[data-testid=interior-view]').dataset.walls>0", timeout=60_000)
    page.wait_for_timeout(1200)
    return page.locator('[data-testid=interior-view]')


def test_interior_finishes_and_furniture(page, world):
    u = pick3(world)
    v = open_interior(page, world, u)
    seen = {}
    for f in FINISH_ORDER:
        page.click(f'[data-testid=interior-finish-{f}]')
        expect(v).to_have_attribute('data-finish', f)
        page.wait_for_timeout(1200)
        seen[f] = {k: int(v.get_attribute('data-' + k)) for k in ('walls', 'windows', 'doors', 'fixtures')}
        shot(page, 'interior-' + f)
    assert all(s['windows'] > 0 for s in seen.values())
    assert seen['turnkey']['doors'] > 0 and seen['turnkey']['fixtures'] >= 3
    assert seen['rough']['doors'] == seen['rough']['fixtures'] == seen['whitebox']['doors'] == seen['whitebox']['fixtures'] == 0
    page.check('[data-testid=interior-furniture]')
    page.wait_for_function("+document.querySelector('[data-testid=interior-view]').dataset.furnitureCount>4")
    page.wait_for_timeout(1200)
    shot(page, 'interior-furniture')
    assert page.evaluate("ZHK3D.interiorAssets.textures.laminate.img.complete")
    page.click('[data-testid=interior-close]')
    expect(v).to_have_count(0)
    # выбор отделки остался в карточке
    assert real_errors(page.errors) == []


def test_interior_offers_only_sold_finishes(page, world):
    u = next(u for u in world['park']['apts'] if len(u['finishPrices']) == 1)
    open_interior(page, world, u, 'park')
    expect(page.locator('[data-testid=interior-finish-single]')).to_have_attribute('data-finish', next(iter(u['finishPrices'])))
    assert page.locator('[data-testid=interior-finishes]').count() == 0


def test_interior_dispose_leaves_nothing(page, world):
    open_interior(page, world, pick3(world))
    page.evaluate('window.__v=window.__interior')
    page.click('[data-testid=interior-close]')
    page.wait_for_function('window.__v.disposed')
    assert page.evaluate('window.__v.left') == 0


def test_interior_mobile_fullscreen(page, world):
    page.set_viewport_size({'width': 390, 'height': 844})
    v = open_interior(page, world, pick3(world))
    expect(v).to_have_attribute('data-layout', 'mobile')
    b = v.bounding_box()
    assert b['width'] == 390 and b['height'] == 844
    shot(page, 'interior-mobile')

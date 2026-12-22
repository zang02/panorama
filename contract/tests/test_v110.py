"""Контракт 1.10: реальная нумерация помещений (Unit.no, npNo, label — эталон contract/tools/numbering.py),
фильтр no, Lead.unitLabel, расчёт ипотеки в выбранной отделке (QuoteInput.finish, dpMinByFinish)."""
import json
import re
import sys

import pytest
from conftest import ROOT, schema_ok, units

sys.path.insert(0, str(ROOT / 'tools'))
import numbering as NUM  # noqa: E402
import finance as F  # noqa: E402

SHOW = json.loads((ROOT / 'seed/showcase.json').read_text(encoding='utf8'))
PARK = next(c for c in SHOW['complexes'] if c['id'] == 'cx_arena_park')
CAT = json.loads((ROOT / 'finance-programs.json').read_text(encoding='utf8'))
NP = {'commercial': 'Коммерческое помещение', 'storage': 'Кладовая', 'parking': 'Машино-место'}


def check_numbers(api, cid):
    c = api.get(f'/complexes/{cid}').json()
    us = units(api, cid)
    ref = NUM.number_units(c['buildings'], us)
    for u in us:
        schema_ok('Unit', u)
        assert {k: u.get(k) for k in ('no', 'npNo', 'label')} == ref[u['id']], u['number']
    return c, us


@pytest.fixture()
def park(api, editor_h, admin_h):
    r = api.post('/complexes/import', json={'v': 3, 'complexes': [PARK]}, headers=editor_h)
    assert r.status_code == 201, r.text
    yield r.json()
    api.delete(f"/complexes/{r.json()['id']}", headers=admin_h)


def test_demo_numbering(api, cx):
    _, us = check_numbers(api, cx['id'])
    apts = [u for u in us if u['category'] == 'apartment']
    assert sorted(u['no'] for u in apts) == list(range(1, len(apts) + 1)), 'квартиры сквозь ЖК без очередей'
    assert all(re.fullmatch(r'кв\. \d+', u['label']) for u in apts) and all(u['npNo'] is None for u in apts)
    np = sorted((u for u in us if u['category'] != 'apartment'), key=lambda u: u['npNo'])
    assert [u['npNo'] for u in np] == list(range(1, len(np) + 1))
    order = [u['category'] for u in np]
    assert order == sorted(order, key=('commercial', 'storage', 'parking').index), 'коммерция → кладовые → паркинг'
    for u in np:
        assert u['label'] == f"{NP[u['category']]} № {u['no']} ({u['npNo']})"


def test_park_numbering_by_phase(api, park):
    c, us = check_numbers(api, park['id'])
    phase = {b['id']: b['phase'] for b in c['buildings']}
    for ph in 'ABCDE':
        a = [u for u in us if u['category'] == 'apartment' and phase[u['buildingId']] == ph]
        assert sorted(u['no'] for u in a) == list(range(1, len(a) + 1)), ph
        # по подъездам: внутри корпуса и подъезда номера растут с этажом
        first = min(a, key=lambda u: u['no'])
        assert first['floor'] == min(u['floor'] for u in a if u['buildingId'] == first['buildingId'])
        np = [u for u in us if u['category'] != 'apartment' and phase[u['buildingId']] == ph]
        assert sorted(u['npNo'] for u in np) == list(range(1, len(np) + 1)), ph
    one = units(api, park['id'], category='apartment', no=1)
    assert len(one) == 5 and {phase[u['buildingId']] for u in one} == set('ABCDE')


def test_renumber_after_building_change(api, park, editor_h):
    c = api.get(f"/complexes/{park['id']}").json()
    b = next(b for b in c['buildings'] if b['code'] == 'A2')
    body = {k: v for k, v in b.items() if k not in ('id', 'complexId', 'geometry', 'perFloor')}
    before = {u['number']: u['no'] for u in units(api, park['id'], category='apartment') if u['number'].startswith('A3-')}
    lower = {'floors': b['floors'] - 1}
    if b.get('sectionFloors'):  # контракт 1.2: этажность секций важнее floors
        lower['sectionFloors'] = [f - 1 for f in b['sectionFloors']]
    r = api.put(f"/buildings/{b['id']}", json={**body, **lower}, headers=editor_h)
    assert r.status_code == 200, r.text
    _, us = check_numbers(api, park['id'])
    after = {u['number']: u['no'] for u in us if u['number'].startswith('A3-')}
    assert all(after[k] < before[k] for k in before), 'номера следующего корпуса сдвинулись'


def test_quote_in_finish_and_lead_label(api, cx):
    c = api.get(f"/complexes/{cx['id']}").json()
    bs = {b['id']: b for b in c['buildings']}
    u = next(u for u in units(api, cx['id'], category='apartment') if u['finishPrices'] and len(u['finishPrices']) >= 2)
    fin = list(u['finishPrices'])[-1]
    p = next(p for p in CAT['programs'] if p['id'] == 'halyk-partner')
    q = api.post('/finance/quote', json={'programId': p['id'], 'unitId': u['id'], 'finish': fin, 'dp': 0.3, 'term': 180}).json()
    want = F.quote(p, u['finishPrices'][fin] * 1e6, 0.3, 180, object='ready', finish=fin)
    assert q['priceFull'] == want['priceFull'] and q['monthly'] == want['monthly']
    missing = next((f for f in ('rough', 'whitebox', 'turnkey') if f not in u['finishPrices']), None)
    if missing:
        assert api.post('/finance/quote', json={'programId': p['id'], 'unitId': u['id'], 'finish': missing, 'dp': 0.3, 'term': 180}).status_code == 422
    assert api.post('/finance/quote', json={'programId': p['id'], 'price': 30, 'finish': 'marble', 'dp': 0.3, 'term': 180}).status_code == 422
    r = api.post('/leads', json={'unitId': u['id'], 'name': 'Данияр', 'phone': '+7 701 000 00 01'})
    assert r.status_code == 201 and r.json()['unitLabel'] == u['label']
    assert F.default_finish(u, bs[u['buildingId']]) in u['finishPrices']

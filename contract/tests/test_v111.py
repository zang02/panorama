"""Контракт 1.11: террасы (Building.terraces → Unit.terrace, цена, фильтр) и квартиры первого этажа со двора."""
import json
import sys

import pytest
from conftest import ROOT, schema_ok, units

sys.path.insert(0, str(ROOT / 'tools'))
import layouts as L  # noqa: E402
import terraces as TER  # noqa: E402

SHOW = json.loads((ROOT / 'seed/showcase.json').read_text(encoding='utf8'))
PARK = next(c for c in SHOW['complexes'] if c['id'] == 'cx_arena_park')
LAYS = L.load_layouts()


def body_of(b, **kw):
    return {**{k: v for k, v in b.items() if k not in ('id', 'complexId', 'geometry', 'perFloor')}, **kw}


@pytest.fixture()
def bld(api, editor_h, admin_h):
    """Свой ЖК с одним корпусом: 2 секции по 5 и 7 этажей."""
    c = api.post('/complexes', json={'name': 'Террасы'}, headers=editor_h).json()
    r = api.post(f"/complexes/{c['id']}/buildings", headers=editor_h, json={
        'name': 'Т', 'code': 'T', 'kind': 'residential', 'layout': 'comfort-8', 'sections': 2, 'sectionFloors': [5, 7], 'floors': 7, 'finishes': ['rough', 'turnkey'],
        'terraces': [{'unit': '103', 'kind': 'garden'}, {'unit': '502', 'kind': 'setback'}, {'unit': '701', 'kind': 'roof'}, {'unit': '705', 'kind': 'cantilever'}]})
    assert r.status_code == 201, r.text
    yield c, r.json()
    api.delete(f"/complexes/{c['id']}", headers=admin_h)


def by_no(api, cid):
    return {u['number'].split('-', 1)[1]: u for u in units(api, cid)}


def test_units_match_reference(api, bld):
    c, b = bld
    schema_ok('Building', b)
    ref = {u['number']: u for u in L.generate_units(b, LAYS)}
    got = units(api, c['id'])
    assert {u['number'] for u in got} == set(ref)
    for u in got:
        schema_ok('Unit', u)
        r = ref[u['number']]
        for k in ('category', 'area', 'price', 'plan', 'facade', 'depth', 'ceiling', 'terrace'):
            assert u[k] == r[k], (u['number'], k)


def test_ground_floor_courtyard_apartments(api, cx):
    us = [u for u in units(api, cx['id']) if u['floor'] == 1]
    assert {u['side'] for u in us if u['category'] == 'apartment'} == {'back'}
    assert {u['side'] for u in us if u['category'] == 'commercial'} == {'front'}


def test_kinds(api, bld):
    c, _ = bld
    us = by_no(api, c['id'])
    assert {k: v['terrace']['kind'] for k, v in us.items() if v['terrace']} == {'103': 'garden', '502': 'setback', '701': 'roof', '705': 'cantilever'}
    assert us['103']['terrace']['hedge'] and us['103']['terrace']['plan'][0][1] == -11.7
    s, plain = us['502'], us['402']  # отступ: квартира мельче на 1,5 м, терраса — на месте прежнего фасада
    assert s['depth'] == plain['depth'] - 1.5 and s['area'] < plain['area']
    assert s['terrace']['plan'][2][1] == plain['plan'][2][1]
    assert us['701']['area'] == us['601']['area'], 'кровля и выносная терраса площадь квартиры не меняют'
    # цена: 30 % цены м² за площадь террасы
    r, t = us['701'], us['701']['terrace']
    lay = LAYS['comfort-8']
    assert r['price'] == L._price(lay, r['area'] + TER.COEF[t['kind']] * t['area'], r['rooms'], 7, r['side'], None)


def test_filter(api, bld):
    c, _ = bld
    assert len(units(api, c['id'], terrace='any')) == 4
    assert [u['number'] for u in units(api, c['id'], terrace='garden')] == ['T-103']
    assert {u['number'] for u in units(api, c['id'], terrace='garden,roof')} == {'T-103', 'T-701'}
    for bad in ({'terrace': 'x'}, {'plan': 'x'}, {'finish': 'x'}):
        assert api.get(f"/complexes/{c['id']}/units", params=bad).status_code == 422, bad


def test_multi_filters_plan_and_finish(api, cx):
    us = [u for u in units(api, cx['id']) if u['category'] == 'apartment']
    test = {'through': lambda u: u['side'] == 'through', 'corner': lambda u: u['corner'], 'single': lambda u: u['side'] != 'through' and not u['corner']}
    for q in ('through', 'corner', 'single', 'through,corner'):
        want = {u['id'] for u in us if any(test[k](u) for k in q.split(','))}
        assert want and {u['id'] for u in units(api, cx['id'], plan=q)} == want, q
    for q in ('rough', 'whitebox', 'rough,whitebox'):
        want = {u['id'] for u in us if set(q.split(',')) & set(u['finishPrices'] or {})}
        assert want and len(want) < len(us) and {u['id'] for u in units(api, cx['id'], finish=q)} == want, q
    both = units(api, cx['id'], plan='through', finish='turnkey', terrace='any')
    assert all(u['side'] == 'through' and u['terrace'] for u in both)


def test_through_layout():
    lay = LAYS['comfort-6']
    t = [s for s in lay['slots'] if s['side'] == 'through']
    assert len(t) == 2 and all(s['depth'] == lay['depth'] and s['rooms'] == 3 for s in t)


@pytest.mark.parametrize('t', [{'unit': '202', 'kind': 'garden'}, {'unit': '402', 'kind': 'roof'}, {'unit': '999', 'kind': 'setback'}, {'unit': '103', 'kind': 'roof'}, {'unit': '103', 'kind': 'x'}])
def test_validation(api, bld, editor_h, t):
    _, b = bld
    assert api.put(f"/buildings/{b['id']}", json=body_of(b, terraces=[t]), headers=editor_h).status_code == 422


def test_change_reprices_only_changed(api, bld, editor_h):
    c, b = bld
    us = by_no(api, c['id'])
    for k in ('103', '701'):
        assert api.put(f"/units/{us[k]['id']}", json={'price': 99.9}, headers=editor_h).status_code == 200
    r = api.put(f"/buildings/{b['id']}", json=body_of(b, terraces=[t for t in b['terraces'] if t['unit'] != '701']), headers=editor_h)
    assert r.status_code == 200, r.text
    now = by_no(api, c['id'])
    assert now['103']['price'] == 99.9, 'правка цены сохраняется, пока терраса не менялась'
    assert now['701']['terrace'] is None and now['701']['price'] < us['701']['price']
    assert now['701']['id'] == us['701']['id']


def test_floors_change_drops_unfit(api, bld, editor_h):
    _, b = bld
    r = api.put(f"/buildings/{b['id']}", json=body_of(b, sectionFloors=[5, 6], floors=6), headers=editor_h)
    assert r.status_code == 200, r.text
    assert [t['unit'] for t in r.json()['terraces']] == ['103', '502']
    p = body_of(r.json())
    del p['terraces']
    assert [t['unit'] for t in api.put(f"/buildings/{b['id']}", json=p, headers=editor_h).json()['terraces']] == ['103', '502']


def test_arena_only_ground_and_roundtrip(api, editor_h, admin_h):
    r = api.post('/complexes/import', json={'v': 3, 'complexes': [PARK]}, headers=editor_h)
    assert r.status_code == 201, r.text
    cid = r.json()['id']
    try:
        ts = units(api, cid, terrace='any')
        apts = [u for u in units(api, cid, category='apartment') if u['floor'] == 1]
        assert ts and {u['terrace']['kind'] for u in ts} == {'garden'} and len(ts) < len(apts), 'в Arena — только сады и не у всех'
        want = {u['number']: u['terrace'] for u in PARK['units'] if u.get('terrace')}
        assert {u['number']: u['terrace'] for u in ts} == want
        ex = api.get(f'/complexes/{cid}/export', headers=editor_h).json()['complexes'][0]
        assert sum(len(b['terraces']) for b in ex['buildings']) == len(ts)
    finally:
        api.delete(f'/complexes/{cid}', headers=admin_h)

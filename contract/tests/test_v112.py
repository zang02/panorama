"""Контракт 1.12: линия коммерции (Building.line → Unit.line и цена), кухня-студия, высоколиквидные варианты, сквозные квартиры в Arena City."""
import json
import sys

import pytest
from conftest import ROOT, schema_ok, units

sys.path.insert(0, str(ROOT / 'tools'))
import layouts as L  # noqa: E402

SHOW = json.loads((ROOT / 'seed/showcase.json').read_text(encoding='utf8'))
LAYS = L.load_layouts()
KEYS = ('kitchen', 'line', 'views', 'liquid')


def body_of(b, **kw):
    return {**{k: v for k, v in b.items() if k not in ('id', 'complexId', 'geometry', 'perFloor')}, **kw}


@pytest.fixture()
def bld(api, editor_h, admin_h):
    c = api.post('/complexes', json={'name': 'Линии'}, headers=editor_h).json()
    r = api.post(f"/complexes/{c['id']}/buildings", headers=editor_h, json={
        'name': 'Л', 'code': 'L', 'kind': 'residential', 'layout': 'arena-lite-6t', 'sections': 3, 'sectionFloors': [6, 6, 5], 'floors': 6,
        'finishes': ['whitebox'], 'line': 'first', 'views': [{'side': 'front', 'kind': 'city', 'floorMin': 4}]})
    assert r.status_code == 201, r.text
    yield c, r.json()
    api.delete(f"/complexes/{c['id']}", headers=admin_h)


def test_units_match_reference(api, bld):
    c, b = bld
    schema_ok('Building', b)
    assert b['line'] == 'first'
    ref = {u['number']: u for u in L.generate_units(b, LAYS)}
    got = units(api, c['id'])
    assert {u['number'] for u in got} == set(ref)
    for u in got:
        schema_ok('Unit', u)
        for k in ('price', 'area', 'side', *KEYS):
            assert u[k] == ref[u['number']][k], (u['number'], k)
    assert any(u['kitchen'] == 'studio' for u in got) and any(u['liquid'] and u['category'] == 'apartment' for u in got)


def test_line_changes_commercial_prices(api, bld, editor_h):
    c, b = bld
    lay = LAYS['arena-lite-6t']
    ap = {u['id']: u['price'] for u in units(api, c['id'], category='apartment')}
    com = units(api, c['id'], category='commercial')
    assert api.put(f"/units/{com[0]['id']}", json={'price': 1.0}, headers=editor_h).status_code == 200
    # линия не менялась или не передана — правка цены остаётся
    p = body_of(b); del p['line']
    r = api.put(f"/buildings/{b['id']}", json=p, headers=editor_h)
    assert r.status_code == 200 and r.json()['line'] == 'first'
    assert api.get(f"/units/{com[0]['id']}").json()['price'] == 1.0
    seen = []
    for ln in ('alley', 'inner', 'first'):
        assert api.put(f"/buildings/{b['id']}", json=body_of(b, line=ln), headers=editor_h).json()['line'] == ln
        us = units(api, c['id'], category='commercial')
        assert {u['line'] for u in us} == {ln}
        for u in us:
            assert u['price'] == round(u['area'] * lay['commercialByLine'][ln], 1)
        seen.append(us[0]['price'])
    assert seen[2] > seen[0] > seen[1]
    assert {u['id']: u['price'] for u in units(api, c['id'], category='apartment')} == ap
    assert api.put(f"/buildings/{b['id']}", json=body_of(b, line='x'), headers=editor_h).status_code == 422


def test_filters(api, bld):
    c, _ = bld
    us = units(api, c['id'])
    ids = lambda l: {u['id'] for u in l}  # noqa: E731
    for q, f in (({'kitchen': 'studio'}, lambda u: u['kitchen'] == 'studio'), ({'liquid': 'true'}, lambda u: u['liquid']),
                 ({'liquid': 'true', 'category': 'commercial'}, lambda u: u['liquid'] and u['category'] == 'commercial'),
                 ({'line': 'first,alley'}, lambda u: u['line'] in ('first', 'alley')), ({'plan': 'through', 'floorMin': 3}, lambda u: u['side'] == 'through' and u['floor'] >= 3)):
        want = ids(filter(f, us))
        assert want and ids(units(api, c['id'], **q)) == want, q
    for bad in ({'kitchen': 'x'}, {'line': 'x'}, {'liquid': 'x'}):
        assert api.get(f"/complexes/{c['id']}/units", params=bad).status_code == 422, bad


def test_layouts_have_rule(api):
    j = api.get('/layouts').json()
    assert {'midFrom', 'midDiv', 'living', 'note'} <= set(j['liquidity'])
    for l in j['layouts']:
        p = l.get('commercialByLine')
        assert not p or p['first'] > p['alley'] > p['inner'] > p['yard']


def test_seed_has_through_and_lines_in_every_complex():
    for c in SHOW['complexes']:
        ap = [u for u in c['units'] if u['category'] == 'apartment']
        com = [u for u in c['units'] if u['category'] == 'commercial']
        assert any(u['side'] == 'through' for u in ap), c['name']
        assert any(u['kitchen'] == 'studio' for u in ap) and any(u['liquid'] for u in ap) and any(u['liquid'] for u in com), c['name']
        per = lambda ln: [u['price'] / u['area'] for u in com if u['line'] == ln]  # noqa: E731
        assert min(per('first')) > max(per('alley') + per('inner'))
        if 'Arena' in c['name']:
            assert per('alley') and per('inner')
            ph = {b['id']: b.get('phase') for b in c['buildings']}
            for p in {v for v in ph.values() if v}:
                assert any(u['side'] == 'through' for u in ap if ph[u['buildingId']] == p), (c['name'], p)
                n = sum(1 for u in ap if ph[u['buildingId']] == p and u['floor'] > 1)
                assert n == (339 if 'Life' in c['name'] else 274), (c['name'], p, n)

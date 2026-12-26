"""Контракт 1.13: виды из окон (Building.views → Unit.views), новое правило ликвидности, площади коммерции, горы, парковки у коммерции."""
import json
import sys

import pytest
from conftest import ROOT, schema_ok, units

sys.path.insert(0, str(ROOT / 'tools'))
import layouts as L  # noqa: E402

SHOW = json.loads((ROOT / 'seed/showcase.json').read_text(encoding='utf8'))
LAYS = L.load_layouts()
VIEWS = [{'side': 'front', 'kind': 'mountains', 'floorMin': 5, 'section': None}, {'side': 'back', 'kind': 'park', 'floorMin': 2, 'section': 2},
         {'side': 'end', 'kind': 'city', 'floorMin': 4, 'section': None}]


def body_of(b, **kw):
    return {**{k: v for k, v in b.items() if k not in ('id', 'complexId', 'geometry', 'perFloor')}, **kw}


@pytest.fixture()
def bld(api, editor_h, admin_h):
    c = api.post('/complexes', json={'name': 'Виды', 'geo': {'lat': 43.2, 'lon': 76.8, 'northDeg': 0, 'utcOffset': 5, 'mountainsDeg': 180}}, headers=editor_h).json()
    r = api.post(f"/complexes/{c['id']}/buildings", headers=editor_h, json={
        'name': 'В', 'code': 'V', 'kind': 'residential', 'layout': 'arena-biz-6t', 'sections': 3, 'sectionFloors': [6, 6, 9], 'floors': 9,
        'finishes': ['whitebox'], 'line': 'alley', 'views': VIEWS})
    assert r.status_code == 201, r.text
    yield c, r.json()
    api.delete(f"/complexes/{c['id']}", headers=admin_h)


def test_views_and_liquid_match_reference(api, bld):
    c, b = bld
    schema_ok('Building', b)
    assert b['views'] == VIEWS and api.get(f"/complexes/{c['id']}").json()['geo']['mountainsDeg'] == 180
    ref = {u['number']: u for u in L.generate_units(b, LAYS)}
    got = units(api, c['id'])
    for u in got:
        schema_ok('Unit', u)
        assert (u['views'], u['liquid'], u['area']) == (ref[u['number']]['views'], ref[u['number']]['liquid'], ref[u['number']]['area']), u['number']
    ap = [u for u in got if u['category'] == 'apartment']
    top = {1: 6, 2: 6, 3: 9}
    for u in (u for u in ap if u['liquid']):                                                  # правило 1.15: средний этаж, гостиная на улицу
        assert u['side'] != 'back' and u['rooms'] and max(3, -(-top[u['section']] // 3)) <= u['floor'] < top[u['section']], u['number']
    assert any(u['liquid'] for u in ap) and all(not u['liquid'] for u in ap if not u['views'])


def test_views_kept_and_changed(api, bld, editor_h):
    c, b = bld
    prices = {u['id']: u['price'] for u in units(api, c['id'])}
    p = body_of(b); del p['views']
    assert api.put(f"/buildings/{b['id']}", json=p, headers=editor_h).json()['views'] == VIEWS
    assert api.put(f"/buildings/{b['id']}", json=body_of(b, views=[]), headers=editor_h).json()['views'] == []
    us = units(api, c['id'])
    assert not any(u['views'] or (u['liquid'] and u['category'] == 'apartment') for u in us)
    assert {u['id']: u['price'] for u in us} == prices
    for bad in ([{'side': 'x', 'kind': 'city', 'floorMin': 1}], [{'side': 'front', 'kind': 'sea', 'floorMin': 1}], [{'side': 'front', 'kind': 'city', 'floorMin': 0}]):
        assert api.put(f"/buildings/{b['id']}", json=body_of(b, views=bad), headers=editor_h).status_code == 422, bad


def test_views_filter(api, bld):
    c, _ = bld
    us = units(api, c['id'])
    for q in ('mountains', 'park', 'mountains,park'):
        want = {u['id'] for u in us if set(u['views']) & set(q.split(','))}
        assert want and {u['id'] for u in units(api, c['id'], views=q)} == want
    assert api.get(f"/complexes/{c['id']}/units", params={'views': 'sea'}).status_code == 422


def test_commercial_sizes_and_liquidity(api, bld):
    c, _ = bld
    com = units(api, c['id'], category='commercial')
    assert len({u['area'] for u in com}) >= 3 and not any(u['liquid'] for u in com)            # аллея: разные площади, не первая линия
    for x in SHOW['complexes']:
        k = [u for u in x['units'] if u['category'] == 'commercial']
        assert all(u['liquid'] == (u['line'] == 'first') for u in k)
        for ln in {u['line'] for u in k}:
            assert len({u['area'] for u in k if u['line'] == ln}) >= 3, (x['name'], ln)


def test_arena_mountains_and_shop_parking():
    for c in SHOW['complexes']:
        lots = [e for e in c['env'] if e['type'] == 'guest_parking' and (e['d'] or 99) < 10]
        assert len(lots) >= 2, c['name']
        if 'Arena' not in c['name']:
            continue
        assert c['geo']['mountainsDeg'] == 180
        m = [u for u in c['units'] if 'mountains' in u.get('views', [])]
        assert m and any(u['liquid'] for u in m)


def test_lake_view(api, editor_h, bld):
    """v1.14: объект lake_park и вид lake: с этажа floorMin квартира ликвидна из гостиной на среднем этаже (правило 1.15)."""
    c, b = bld
    r = api.post(f"/complexes/{c['id']}/env", headers=editor_h, json={'type': 'lake_park', 'name': 'Озеро', 'x': 0, 'z': -150, 'rot': 0})
    assert r.status_code == 201, r.text
    assert api.get('/env-catalog').json()['types']['lake_park']['w'] == 146
    r = api.put(f"/buildings/{b['id']}", headers=editor_h, json=body_of(b, views=[{'side': 'front', 'kind': 'lake', 'floorMin': 3, 'section': None}]))
    assert r.status_code == 200, r.text
    us = units(api, c['id'], views='lake')
    top = {1: 6, 2: 6, 3: 9}
    mid = lambda u: max(3, -(-top[u['section']] // 3)) <= u['floor'] < top[u['section']]  # noqa: E731
    front = [u for u in us if u['side'] == 'front']
    assert front and all(u['floor'] >= 3 and u['liquid'] == mid(u) for u in front)
    assert any(u['floor'] == 6 and u['section'] == 1 for u in us)


def test_garden_costs_little(api, bld):
    """v1.14: сад первого этажа — 10 % цены м², остальные террасы — 30 %."""
    import terraces as T
    assert T.COEF == {'garden': 0.1, 'setback': 0.3, 'roof': 0.3, 'cantilever': 0.3}

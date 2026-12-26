"""Контракт 1.15: примыкания корпусов (Building.joints), угловые секции без глухих окон, вид на город с 9-го этажа, правило ликвидности."""
import json
import math
import sys

import pytest
from conftest import ROOT, schema_ok, units

sys.path.insert(0, str(ROOT / 'tools'))
import layouts as L  # noqa: E402
import market as M  # noqa: E402

SHOW = json.loads((ROOT / 'seed/showcase.json').read_text(encoding='utf8'))
LAYS = L.load_layouts()
ARENA = [c for c in SHOW['complexes'] if c.get('district') == 'arena-city']
KEYS = ('number', 'floor', 'idx', 'rooms', 'area', 'section', 'side', 'corner', 'facade', 'plan', 'depth', 'view', 'kitchen', 'views', 'liquid', 'ceiling')


def world(b, x, z):
    a = math.radians(b['rot'] or 0)
    return b['x'] + x * math.cos(a) + z * math.sin(a), b['z'] - x * math.sin(a) + z * math.cos(a)


def test_arena_windows_are_open():
    """У каждой квартиры Arena City все окна открыты: в метре перед фасадом нет соседнего корпуса выше этажа."""
    for c in ARENA:
        res = [b for b in c['buildings'] if b['kind'] == 'residential']
        boxes = []
        for b in res:
            h = b['geometry']['depth'] / 2
            for s in b['geometry']['sections']:
                P = [world(b, x, z) for x in (s['x0'], s['x1']) for z in (-h, h)]
                boxes.append((b['id'], min(p[0] for p in P), max(p[0] for p in P), min(p[1] for p in P), max(p[1] for p in P), s['height']))
        by = {b['id']: b for b in res}
        for u in c['units']:
            if u['category'] != 'apartment':
                continue
            b = by[u['buildingId']]
            g = b['geometry']
            hl, hd = g['length'] / 2 + 1, g['depth'] / 2 + 1
            y = g['sections'][u['section'] - 1]['floorY'][u['floor'] - 1] + 1.5
            for f in u['facade']:
                for k in (0.05, 0.5, 0.95):
                    m = f['from'] + (f['to'] - f['from']) * k
                    x, z = world(b, *{'front': (m, hd), 'back': (m, -hd), 'start': (-hl, m), 'end': (hl, m)}[f['side']])
                    assert not any(q[0] != b['id'] and q[1] < x < q[2] and q[3] < z < q[4] and y < q[5] for q in boxes), (u['id'], f)


def test_liquid_share_and_rule():
    """Высоколиквидных — не больше 20 % в каждом ЖК; город — с 9-го этажа; угловые — только с горами, озером или достопримечательностью."""
    for c in SHOW['complexes']:
        by = {b['id']: b for b in c['buildings']}
        ap = [u for u in c['units'] if u['category'] == 'apartment']
        liq = [u for u in ap if u['liquid']]
        assert 0 < len(liq) <= 0.2 * len(ap), (c['name'], len(liq) / len(ap))
        assert all(u['floor'] >= 9 for u in ap if 'city' in u['views']), c['name']
        for u in liq:
            assert u['side'] != 'back' and u['rooms'] > 0
            if u['corner']:
                assert set(M.views_of(u, by[u['buildingId']], ['front'] if u['side'] == 'through' else [u['side']])) & set(M.LIQUIDITY['corner'])


@pytest.fixture()
def cx(api, editor_h, admin_h):
    c = api.post('/complexes', json={'name': 'Примыкания'}, headers=editor_h).json()
    yield c
    api.delete(f"/complexes/{c['id']}", headers=admin_h)


@pytest.mark.parametrize('layout', ['arena-biz-6', 'arena-plus-5t', 'arena-lite-4'])
@pytest.mark.parametrize('joints', [{'start': 'yard', 'end': 'yard'}, {'start': 'wall', 'end': None}, {'start': None, 'end': 'yard'}, {'start': 'yard', 'end': 'wall'}])
def test_api_matches_reference(api, cx, editor_h, layout, joints):
    r = api.post(f"/complexes/{cx['id']}/buildings", headers=editor_h, json={
        'name': 'Угол', 'code': 'U', 'kind': 'residential', 'layout': layout, 'sections': 2, 'sectionFloors': [7, 10], 'floors': 10, 'joints': joints, 'finishes': ['whitebox'], 'rot': 180,
        'views': [{'side': s, 'kind': 'mountains', 'floorMin': 3, 'section': None} for s in ('front', 'start', 'end')] + [{'side': 'front', 'kind': 'city', 'floorMin': 9, 'section': None}]})
    assert r.status_code == 201, r.text
    b = r.json()
    schema_ok('Building', b)
    assert b['joints'] == joints and b['geometry'] == L.building_geometry(b, LAYS)
    ref = {u['number']: u for u in L.generate_units(b, LAYS)}
    got = [u for u in units(api, cx['id']) if u['buildingId'] == b['id']]
    assert {u['number'] for u in got} == set(ref)
    for u in got:
        schema_ok('Unit', u)
        r_ = ref[u['number']]
        assert {k: u[k] for k in KEYS} == {k: r_[k] for k in KEYS}, u['number']
        assert abs(u['price'] - r_['price']) <= 0.101, u['number']                          # округление половин у серверов разное
    toret = [u for u in got if u['side'] in ('start', 'end')]
    want = {k for k, v in joints.items() if v == 'yard'}
    assert {u['side'] for u in toret} == want
    assert all(len(u['facade']) == 1 and not u['corner'] and u['floor'] > 1 and u['terrace'] is None for u in toret)
    single = {u['id'] for u in units(api, cx['id'], plan='single')}
    assert {u['id'] for u in toret} <= single


def test_put_changes_plan_and_keeps(api, cx, editor_h):
    body = {'name': 'Угол', 'code': 'U', 'kind': 'residential', 'layout': 'arena-biz-6', 'sections': 2, 'floors': 6, 'finishes': ['whitebox']}
    b = api.post(f"/complexes/{cx['id']}/buildings", headers=editor_h, json=body).json()
    assert b['joints'] is None
    n = len(units(api, cx['id']))
    b2 = api.put(f"/buildings/{b['id']}", headers=editor_h, json={**body, 'joints': {'start': 'yard'}}).json()
    assert b2['joints'] == {'start': 'yard', 'end': None}
    ref = {u['number']: u for u in L.generate_units(b2, LAYS)}
    got = {u['number']: u for u in units(api, cx['id'])}
    assert set(got) == set(ref)
    assert all((u['rooms'], u['area']) == (ref[k]['rooms'], ref[k]['area']) and abs(u['price'] - ref[k]['price']) <= 0.101 for k, u in got.items())
    assert len(ref) == n - 2                                                                 # на первом этаже у торца вестибюль и службы вместо двух дворовых квартир
    assert api.put(f"/buildings/{b['id']}", headers=editor_h, json={**body, 'name': 'Имя'}).json()['joints'] == b2['joints']
    assert api.put(f"/buildings/{b['id']}", headers=editor_h, json={**body, 'joints': None}).json()['joints'] is None
    for bad in ({'joints': {'start': 'x'}}, {'joints': {'start': 'yard'}, 'layout': 'comfort-6'},
                {'joints': {'start': 'yard', 'end': 'yard'}, 'sections': 1}, {'joints': {'start': 'wall'}, 'layout': None, 'perFloor': 6}):
        r = api.put(f"/buildings/{b['id']}", headers=editor_h, json={**body, **bad})
        assert r.status_code == 422, (bad, r.text)

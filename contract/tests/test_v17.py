"""Контракт 1.7: район Arena City (Complex.district, общая система координат), замкнутые квадраты очередей,
объекты района lane / promenade, электрозарядные станции снаружи дворов, одноуровневые паркинги с кладовыми
(Building.storageBays: первый и последний ряд), у Arena City Sport паркинга нет."""
import json
import sys

import pytest
from conftest import ROOT, schema_ok, units

sys.path.insert(0, str(ROOT / 'tools'))
import layouts as LAY  # noqa: E402
import parking as PK  # noqa: E402

LAYS = LAY.load_layouts()
SHOW = json.loads((ROOT / 'seed/showcase.json').read_text(encoding='utf8'))
ARENA = {c['id']: c for c in SHOW['complexes'] if c['id'].startswith('cx_arena')}
CAT = json.loads((ROOT / 'env-catalog.json').read_text(encoding='utf8'))['types']


def frect(b):
    g = b['geometry']
    w, d = g['length'], g['depth']
    if int(b['rot']) % 180:
        w, d = d, w
    return (b['x'] - w / 2, b['x'] + w / 2, b['z'] - d / 2, b['z'] + d / 2)


def erect(e):
    w = e['w'] or CAT[e['type']]['w']
    d = e['d'] or CAT[e['type']]['d']
    if int(e['rot']) % 180:
        w, d = d, w
    return (e['x'] - w / 2, e['x'] + w / 2, e['z'] - d / 2, e['z'] + d / 2)


def bbox(rs):
    return (min(r[0] for r in rs), max(r[1] for r in rs), min(r[2] for r in rs), max(r[3] for r in rs))


def ov(a, b, m=0.05):
    return a[0] < b[1] - m and b[0] < a[1] - m and a[2] < b[3] - m and b[2] < a[3] - m


def uncovered(lo, hi, iv):
    """Непокрытые отрезки [lo, hi] интервалами iv."""
    out, cur = [], lo
    for a, b in sorted(iv):
        if a > cur + 0.01:
            out.append((cur, a))
        cur = max(cur, b)
    if cur < hi - 0.01:
        out.append((cur, hi))
    return out


def residential(c):
    return [b for b in c['buildings'] if b['kind'] == 'residential']


def test_district_data():
    assert SHOW['complexes'][0].get('district') is None
    assert {c['district'] for c in ARENA.values()} == {'arena-city'}
    boxes = {cid: bbox([frect(b) for b in residential(c)]) for cid, c in ARENA.items()}
    ids = sorted(boxes)
    for i in range(len(ids)):
        for j in range(i + 1, len(ids)):
            a, b = boxes[ids[i]], boxes[ids[j]]
            gx = max(b[0] - a[1], a[0] - b[1])
            gz = max(b[2] - a[3], a[2] - b[3])
            assert max(gx, gz) >= 19.9, (ids[i], ids[j])  # между ЖК — улица 20 м или аллея 24 м
    shared = None
    for c in ARENA.values():
        s = {(e['type'], e['x'], e['z'], e['rot'], e['w'], e['d']) for e in c['env'] if e['type'] in ('lane', 'promenade')}
        assert {t[0] for t in s} == {'lane', 'promenade'}
        shared = s if shared is None else shared
        assert s == shared  # общие объекты района — одинаковые копии у всех ЖК
    for c in ARENA.values():
        for e in c['env']:
            if e['type'] in ('lane', 'promenade'):
                assert not any(ov(erect(e), frect(b)) for cc in ARENA.values() for b in residential(cc))


def test_phases_form_closed_square_with_gate():
    for cid, c in ARENA.items():
        res = residential(c)
        rs = [frect(b) for b in res]
        x0, x1, z0, z1 = bbox(rs)
        gates = [e for e in c['env'] if e['type'] == 'gate']
        assert len(gates) == 1
        g = gates[0]
        gaps = []
        for name, lo, hi, line, ax in (('N', x0, x1, z0, 'x'), ('S', x0, x1, z1, 'x'), ('W', z0, z1, x0, 'z'), ('E', z0, z1, x1, 'z')):
            if ax == 'x':
                iv = [(r[0], r[1]) for r in rs if abs((r[2] if name == 'N' else r[3]) - line) < 0.05]
            else:
                iv = [(r[2], r[3]) for r in rs if abs((r[0] if name == 'W' else r[1]) - line) < 0.05]
            for a, b in uncovered(lo, hi, iv):
                gaps.append((name, a, b, line))
        assert len(gaps) == 1, (cid, gaps)  # квадрат замкнут, кроме проезда с воротами
        name, a, b, line = gaps[0]
        assert 8.0 <= b - a <= 16.0
        assert name in ('E', 'W') and abs(g['x'] - line) < 0.05 and a < g['z'] < b
        # проезд смотрит на улицу района (к оси x = 0)
        assert abs(line) < abs(x0 if name == 'E' else x1) or abs(line) <= 10.01
        # корпуса не пересекаются
        for i in range(len(rs)):
            for j in range(i + 1, len(rs)):
                assert not ov(rs[i], rs[j]), (cid, res[i]['name'], res[j]['name'])


def test_ev_chargers_outside_courtyards():
    c = ARENA['cx_arena_park']
    box = bbox([frect(b) for b in residential(c)])
    ev = [e for e in c['env'] if e['type'] == 'ev_charger']
    assert len(ev) >= 2
    for e in ev:
        r = erect(e)
        assert not ov(r, box), e['name']  # не во дворе и не в квадрате корпусов
        dist = max(box[0] - r[1], r[0] - box[1], box[2] - r[3], r[2] - box[3])
        assert 0 < dist <= 15.0, e['name']  # у самого ЖК
    for cid, cc in ARENA.items():
        inner = bbox([frect(b) for b in residential(cc)])
        assert not any(e['type'] == 'ev_charger' and ov(erect(e), inner) for e in cc['env']), cid


def test_parking_single_level_with_storages_except_sport():
    for cid, c in ARENA.items():
        parks = [b for b in c['buildings'] if b['kind'] == 'parking']
        if cid == 'cx_arena_sport':
            assert not parks and not [u for u in c['units'] if u['category'] in ('parking', 'storage')]
            continue
        assert len(parks) == 1 and parks[0]['ptype'] == 'underground' and parks[0]['floors'] == 1
        p = parks[0]
        st = [u for u in c['units'] if u['category'] == 'storage']
        assert len(st) >= 20 and {u['floor'] for u in st} == {1}  # уровень −1 (floor = номер уровня)
        geo = PK.parking_geometry(p, residential(c), LAYS)
        assert geo == p['geometry']
        rows = {s['row'] for s in PK._plan(p, residential(c), LAYS)['storages'][1]}
        assert len(rows) == 2  # первый и последний ряд
        assert len(geo['levels']) == 1 and geo['levels'][0]['storages'] == len(st)


def test_storages_two_rows_no_overlap():
    for cid, c in ARENA.items():
        for p in [b for b in c['buildings'] if b['kind'] == 'parking']:
            plan = PK._plan(p, residential(c), LAYS)
            geo = plan['geometry']
            obst = geo['stairs'] + geo['lifts']
            for st in plan['storages'][1]:
                assert not any(PK._hit(st, o, 0.0) for o in obst)
                assert not any(PK._hit(st, sp, 0.0) for sp in plan['spots'][1])


@pytest.fixture(scope='module')
def district_ids(api, editor_h, admin_h):
    ids = {}
    for cid in ('cx_arena_park', 'cx_arena_sport'):
        r = api.post('/complexes/import', json={'v': 3, 'complexes': [ARENA[cid]]}, headers=editor_h)
        assert r.status_code == 201, r.text
        ids[cid] = r.json()['id']
    yield ids
    for v in ids.values():
        api.delete(f'/complexes/{v}', headers=admin_h)


def test_api_district_and_storage_bays(api, editor_h, district_ids):
    lst = {c['id']: c for c in api.get('/complexes').json()}
    for cid, nid in district_ids.items():
        schema_ok('ComplexSummary', lst[nid])
        assert lst[nid]['district'] == 'arena-city'
        full = api.get(f'/complexes/{nid}').json()
        schema_ok('Complex', full)
        assert full['district'] == 'arena-city'
        exp = api.get(f'/complexes/{nid}/export', headers=editor_h).json()
        assert exp['complexes'][0]['district'] == 'arena-city'
        assert {e['type'] for e in full['env']} >= {'lane', 'promenade'}
    full = api.get(f"/complexes/{district_ids['cx_arena_park']}").json()
    p = [b for b in full['buildings'] if b['kind'] == 'parking'][0]
    assert p['storageBays'] == 18 and p['floors'] == 1
    assert p['geometry']['levels'] == ARENA['cx_arena_park']['buildings'][-1]['geometry']['levels']
    st = units(api, district_ids['cx_arena_park'], category='storage')
    assert len(st) == len([u for u in ARENA['cx_arena_park']['units'] if u['category'] == 'storage'])
    assert not units(api, district_ids['cx_arena_sport'], category='parking')


def test_api_complex_district_put_and_validation(api, editor_h, admin_h):
    r = api.post('/complexes', json={'name': 'ЖК «Проба района»', 'district': 'test-district'}, headers=editor_h)
    assert r.status_code == 201, r.text
    cid = r.json()['id']
    try:
        assert r.json()['district'] == 'test-district'
        r = api.put(f'/complexes/{cid}', json={'name': 'ЖК «Проба района»', 'district': None}, headers=editor_h)
        assert r.status_code == 200 and r.json()['district'] is None
        r = api.put(f'/complexes/{cid}', json={'name': 'ЖК «Проба района»', 'district': 'Плохой район'}, headers=editor_h)
        assert r.status_code == 422
        r = api.post(f'/complexes/{cid}/env', json={'type': 'lane', 'name': 'Улица', 'x': 0, 'z': 0, 'rot': 90, 'w': 120, 'd': 20}, headers=editor_h)
        assert r.status_code == 201, r.text
        r = api.post(f'/complexes/{cid}/env', json={'type': 'promenade', 'name': 'Аллея', 'x': 0, 'z': 30, 'rot': 0, 'w': 120, 'd': 24}, headers=editor_h)
        assert r.status_code == 201, r.text
        r = api.post(f'/complexes/{cid}/buildings', json={'name': 'Паркинг', 'code': 'P', 'kind': 'parking', 'floors': 1, 'ptype': 'underground',
                                                          'w': 90, 'd': 90, 'storageBays': 18}, headers=editor_h)
        assert r.status_code == 201, r.text
        b = r.json()
        assert b['storageBays'] == 18
        ref = PK.parking_geometry(b, [], LAYS)
        assert b['geometry']['levels'] == ref['levels'] and ref['levels'][0]['storages'] > 3 * PK.STORAGE_BAYS
        r = api.post(f'/complexes/{cid}/buildings', json={'name': 'Паркинг 2', 'code': 'P2', 'kind': 'parking', 'floors': 1, 'ptype': 'underground',
                                                          'w': 60, 'd': 60, 'storageBays': -1}, headers=editor_h)
        assert r.status_code == 422
    finally:
        api.delete(f'/complexes/{cid}', headers=admin_h)

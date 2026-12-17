"""Контракт 1.7: район Arena City. Очередь (Building.phase) — отдельный замкнутый квадрат корпусов вокруг своего двора
с одним проездом и воротами на сторону улицы; квадраты ЖК стоят сеткой, между ними малые улицы (lane) и прогулочные
аллеи (promenade); четыре ЖК — в одном районе (Complex.district, общая система координат). Подземный паркинг у каждой
очереди (кроме Arena City Sport) — одноуровневый, с кладовыми в первом и последнем ряду (Building.storageBays),
рампа в проезде очереди. Электрозарядные станции — снаружи дворов."""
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


def ramp_rect(p):
    r = p['geometry']['ramp']  # паркинги района без поворота (rot = 0)
    assert p['rot'] == 0
    return (p['x'] + r['x0'], p['x'] + r['x1'], p['z'] + r['z0'], p['z'] + r['z1'])


def bbox(rs):
    return (min(r[0] for r in rs), max(r[1] for r in rs), min(r[2] for r in rs), max(r[3] for r in rs))


def ov(a, b, m=0.05):
    return a[0] < b[1] - m and b[0] < a[1] - m and a[2] < b[3] - m and b[2] < a[3] - m


def inside(a, b, m=0.05):
    return a[0] >= b[0] - m and a[1] <= b[1] + m and a[2] >= b[2] - m and a[3] <= b[3] + m


def uncovered(lo, hi, iv):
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


def phases(c):
    out = {}
    for b in residential(c):
        out.setdefault(b['phase'], []).append(b)
    return out


def squares():
    for cid, c in ARENA.items():
        for ph, bs in phases(c).items():
            yield cid, ph, bs, bbox([frect(b) for b in bs])


def test_district_and_streets():
    assert SHOW['complexes'][0].get('district') is None
    assert {c['district'] for c in ARENA.values()} == {'arena-city'}
    shared = None
    for c in ARENA.values():
        s = {(e['id'], e['type'], e['x'], e['z'], e['rot'], e['w'], e['d']) for e in c['env'] if e['id'] in ('e_lane_main', 'e_blvd')}
        assert len(s) == 2
        shared = s if shared is None else shared
        assert s == shared  # общие объекты района — одинаковые копии у всех ЖК
        assert sum(e['type'] == 'promenade' and e['id'] != 'e_blvd' for e in c['env']) == 1  # своя прогулочная аллея ЖК
    allres = [b for c in ARENA.values() for b in residential(c)]
    for c in ARENA.values():
        for e in c['env']:
            if e['type'] in ('lane', 'promenade'):
                assert not any(ov(erect(e), frect(b)) for b in allres), e['name']


def test_squares_separated_by_streets():
    sq = list(squares())
    for i in range(len(sq)):
        for j in range(i + 1, len(sq)):
            a, b = sq[i][3], sq[j][3]
            gx = max(b[0] - a[1], a[0] - b[1])
            gz = max(b[2] - a[3], a[2] - b[3])
            assert max(gx, gz) >= 19.9, (sq[i][:2], sq[j][:2])  # между очередями — улица 20 м или аллея 24 м


def test_each_phase_is_closed_square_with_gate_to_lane():
    lanes = [erect(e) for c in ARENA.values() for e in c['env'] if e['type'] == 'lane']
    for cid, ph, bs, (x0, x1, z0, z1) in squares():
        c = ARENA[cid]
        rs = [frect(b) for b in bs]
        assert abs((x1 - x0) - (z1 - z0)) <= 16.0, (cid, ph)  # близко к квадрату
        gaps = []
        for name, lo, hi, line in (('N', x0, x1, z0), ('S', x0, x1, z1), ('W', z0, z1, x0), ('E', z0, z1, x1)):
            if name in 'NS':
                iv = [(r[0], r[1]) for r in rs if abs((r[2] if name == 'N' else r[3]) - line) < 0.05]
            else:
                iv = [(r[2], r[3]) for r in rs if abs((r[0] if name == 'W' else r[1]) - line) < 0.05]
            gaps += [(name, a, b, line) for a, b in uncovered(lo, hi, iv)]
        assert len(gaps) == 1, (cid, ph, gaps)  # квадрат замкнут, кроме проезда
        name, a, b, line = gaps[0]
        assert name in ('E', 'W') and 8.0 <= b - a <= 16.0
        gate = [e for e in c['env'] if e['type'] == 'gate' and abs(e['x'] - line) < 0.05 and a < e['z'] < b]
        assert len(gate) == 1, (cid, ph)
        # проезд выходит на улицу: полоса улицы примыкает к линии фасада
        assert any(abs((l[0] if name == 'E' else l[1]) - line) < 0.1 and l[2] <= a and l[3] >= b for l in lanes), (cid, ph)
        for i in range(len(rs)):
            for j in range(i + 1, len(rs)):
                assert not ov(rs[i], rs[j])
        court = [e for e in c['env'] if e['type'] == 'courtyard' and x0 < e['x'] < x1 and z0 < e['z'] < z1]
        assert len(court) == 1


def test_ev_chargers_outside_courtyards():
    boxes = [s[3] for s in squares()]
    ev = [e for e in ARENA['cx_arena_park']['env'] if e['type'] == 'ev_charger']
    assert len(ev) >= 2
    for e in ev:
        r = erect(e)
        assert not any(ov(r, bx) for bx in boxes), e['name']
        dist = min(max(bx[0] - r[1], r[0] - bx[1], bx[2] - r[3], r[2] - bx[3]) for bx in boxes)
        assert 0 < dist <= 15.0, e['name']  # у самого ЖК
    for cid, c in ARENA.items():
        assert not any(e['type'] == 'ev_charger' and any(ov(erect(e), bx) for bx in boxes) for e in c['env']), cid


def test_parking_per_phase_single_level_with_storages_except_sport():
    for cid, c in ARENA.items():
        parks = [b for b in c['buildings'] if b['kind'] == 'parking']
        if cid == 'cx_arena_sport':
            assert not parks and not [u for u in c['units'] if u['category'] in ('parking', 'storage')]
            continue
        assert sorted(p['phase'] for p in parks) == sorted(phases(c))
        byph = phases(c)
        streets = [erect(e) for e in c['env'] if e['type'] in ('lane', 'promenade')]
        for p in parks:
            res = byph[p['phase']]
            assert p['ptype'] == 'underground' and p['floors'] == 1 and p['storageBays'] and p['code'] == f"P{p['phase']}"
            geo = PK.parking_geometry(p, res, LAYS)
            assert geo == p['geometry']
            st = [u for u in c['units'] if u['category'] == 'storage' and u['buildingId'] == p['id']]
            assert len(st) >= 12 and {u['floor'] for u in st} == {1} and len(geo['levels']) == 1
            assert geo['levels'][0]['storages'] == len(st)
            # рампа — внутри квадрата очереди (во дворе и проезде), не на улицах и не под корпусами
            rr = ramp_rect(p)
            sqb = bbox([frect(b) for b in res])
            assert inside(rr, sqb) and not any(ov(rr, s) for s in streets)
            assert not any(ov(rr, frect(b)) for b in res)


def test_storages_two_rows_no_overlap():
    for cid, c in ARENA.items():
        byph = phases(c)
        for p in [b for b in c['buildings'] if b['kind'] == 'parking']:
            plan = PK._plan(p, byph[p['phase']], LAYS)
            geo = plan['geometry']
            stores = plan['storages'][1]
            assert len({s['row'] for s in stores}) == 2  # первый и последний ряд
            obst = geo['stairs'] + geo['lifts']
            for s in stores:
                assert not any(PK._hit(s, o, 0.0) for o in obst)
                assert not any(PK._hit(s, sp, 0.0) for sp in plan['spots'][1])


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


def test_api_district_phase_storage_bays(api, editor_h, district_ids):
    lst = {c['id']: c for c in api.get('/complexes').json()}
    for cid, nid in district_ids.items():
        schema_ok('ComplexSummary', lst[nid])
        assert lst[nid]['district'] == 'arena-city'
        full = api.get(f'/complexes/{nid}').json()
        schema_ok('Complex', full)
        assert full['district'] == 'arena-city'
        assert {b['phase'] for b in full['buildings']} == {b['phase'] for b in ARENA[cid]['buildings']}
        exp = api.get(f'/complexes/{nid}/export', headers=editor_h).json()
        assert exp['complexes'][0]['district'] == 'arena-city'
        assert {b['phase'] for b in exp['complexes'][0]['buildings']} == {b['phase'] for b in ARENA[cid]['buildings']}
        assert {e['type'] for e in full['env']} >= {'lane', 'promenade'}
    full = api.get(f"/complexes/{district_ids['cx_arena_park']}").json()
    ref = {b['code']: b for b in ARENA['cx_arena_park']['buildings']}
    for p in [b for b in full['buildings'] if b['kind'] == 'parking']:
        assert p['storageBays'] == ref[p['code']]['storageBays'] and p['floors'] == 1
        assert p['geometry']['levels'] == ref[p['code']]['geometry']['levels']
    st = units(api, district_ids['cx_arena_park'], category='storage')
    assert len(st) == len([u for u in ARENA['cx_arena_park']['units'] if u['category'] == 'storage'])
    assert not units(api, district_ids['cx_arena_sport'], category='parking')


def test_api_complex_district_phase_validation(api, editor_h, admin_h):
    r = api.post('/complexes', json={'name': 'ЖК «Проба района»', 'district': 'test-district'}, headers=editor_h)
    assert r.status_code == 201, r.text
    cid = r.json()['id']
    try:
        assert r.json()['district'] == 'test-district'
        r = api.put(f'/complexes/{cid}', json={'name': 'ЖК «Проба района»', 'district': None}, headers=editor_h)
        assert r.status_code == 200 and r.json()['district'] is None
        r = api.put(f'/complexes/{cid}', json={'name': 'ЖК «Проба района»', 'district': 'Плохой район'}, headers=editor_h)
        assert r.status_code == 422
        for t, z, d in (('lane', 0, 20), ('promenade', 30, 24)):
            r = api.post(f'/complexes/{cid}/env', json={'type': t, 'name': t, 'x': 0, 'z': z, 'rot': 0, 'w': 120, 'd': d}, headers=editor_h)
            assert r.status_code == 201, r.text
        r = api.post(f'/complexes/{cid}/buildings', json={'name': 'Корпус A1', 'code': 'A1', 'phase': 'A', 'kind': 'residential', 'floors': 6,
                                                          'layout': 'arena-biz-5', 'sections': 2}, headers=editor_h)
        assert r.status_code == 201, r.text
        assert r.json()['phase'] == 'A'
        r = api.post(f'/complexes/{cid}/buildings', json={'name': 'Корпус Б', 'code': 'B1', 'phase': 'очередь Б', 'kind': 'residential',
                                                          'floors': 6, 'layout': 'arena-biz-5'}, headers=editor_h)
        assert r.status_code == 422
        r = api.post(f'/complexes/{cid}/buildings', json={'name': 'Паркинг', 'code': 'PA', 'phase': 'A', 'kind': 'parking', 'floors': 1,
                                                          'ptype': 'underground', 'w': 90, 'd': 90, 'storageBays': 18}, headers=editor_h)
        assert r.status_code == 201, r.text
        b = r.json()
        assert b['storageBays'] == 18 and b['phase'] == 'A'
        res = [x for x in api.get(f'/complexes/{cid}').json()['buildings'] if x['kind'] == 'residential']
        ref = PK.parking_geometry(b, res, LAYS)
        assert b['geometry']['levels'] == ref['levels'] and ref['levels'][0]['storages'] > 3 * PK.STORAGE_BAYS
        r = api.post(f'/complexes/{cid}/buildings', json={'name': 'Паркинг 2', 'code': 'P2', 'kind': 'parking', 'floors': 1, 'ptype': 'underground',
                                                          'w': 60, 'd': 60, 'storageBays': -1}, headers=editor_h)
        assert r.status_code == 422
    finally:
        api.delete(f'/complexes/{cid}', headers=admin_h)

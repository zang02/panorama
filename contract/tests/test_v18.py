"""Контракт 1.8: Complex.geo (солнце), эталон солнца contract/tools/sun.py и контрольные значения contract/sun-fixtures.json,
гостевые стоянки (EnvType guest_parking), паркинги Arena City по соотношению мест к квартирам очереди."""
import json
import sys
from datetime import date, datetime

from conftest import ROOT, schema_ok

sys.path.insert(0, str(ROOT / 'tools'))
import sun  # noqa: E402

SHOW = json.loads((ROOT / 'seed/showcase.json').read_text(encoding='utf8'))
ARENA = {c['id']: c for c in SHOW['complexes'] if c['id'].startswith('cx_arena')}
FIX = json.loads((ROOT / 'sun-fixtures.json').read_text(encoding='utf8'))
RATIO = {'cx_arena_park': (0.5, 0.7), 'cx_arena_balance': (0.3, 0.5), 'cx_arena_life': (0.5, 0.7)}  # мест на квартиру очереди


def test_parking_ratio_per_phase():
    for cid, c in ARENA.items():
        res = {b['id']: b for b in c['buildings'] if b['kind'] == 'residential'}
        parks = [b for b in c['buildings'] if b['kind'] == 'parking']
        assert all(p['floors'] == 1 for p in parks)
        if cid == 'cx_arena_sport':
            assert not parks
            continue
        apts, spots = {}, {}
        for u in c['units']:
            if u['category'] == 'apartment':
                ph = res[u['buildingId']]['phase']
                apts[ph] = apts.get(ph, 0) + 1
        for u in c['units']:
            if u['category'] == 'parking':
                ph = next(p['phase'] for p in parks if p['id'] == u['buildingId'])
                spots[ph] = spots.get(ph, 0) + 1
        lo, hi = RATIO[cid]
        for ph, n in apts.items():
            assert lo <= spots.get(ph, 0) / n <= hi, (cid, ph, spots.get(ph, 0), n)


def test_guest_parking_everywhere():
    cat = json.loads((ROOT / 'env-catalog.json').read_text(encoding='utf8'))['types']
    assert 'guest_parking' in cat
    for cid, c in ARENA.items():
        g = [e for e in c['env'] if e['type'] == 'guest_parking']
        assert g, cid
        assert sum(int((e['w'] or cat['guest_parking']['w']) // 2.5) for e in g) >= 25
    assert len([e for e in ARENA['cx_arena_sport']['env'] if e['type'] == 'guest_parking']) >= 2


def test_sun_reference_matches_fixtures():
    g = FIX['geo']
    for p in FIX['positions']:
        az, alt = sun.position(g['lat'], g['lon'], datetime.fromisoformat(p['local']), g['utcOffset'])
        assert abs(az - p['azimuth']) < 0.05 and abs(alt - p['altitude']) < 0.05
    for t in FIX['times']:
        r, s = sun.sun_times(g['lat'], g['lon'], date.fromisoformat(t['date']), g['utcOffset'])
        assert r.strftime('%H:%M') == t['sunrise'] and s.strftime('%H:%M') == t['sunset']
    # день летом длиннее зимнего; в полдень солнце на юге
    day = {t['date']: t for t in FIX['times']}
    assert day['2026-06-21']['sunrise'] < day['2026-12-21']['sunrise'] and day['2026-06-21']['sunset'] > day['2026-12-21']['sunset']
    az, alt = sun.position(g['lat'], g['lon'], datetime(2026, 3, 21, 12, 0), g['utcOffset'])
    assert abs(az - 180) < 3 and 40 < alt < 52


def test_insolation_reference_matches_fixtures():
    allb = [b for c in ARENA.values() for b in c['buildings']]
    boxes = sun.building_boxes(allb)
    units = {u['id']: (u, c) for c in ARENA.values() for u in c['units']}
    byid = {b['id']: b for b in allb}
    for f in FIX['insolation'][:12]:
        u, c = units[f['unitId']]
        h = sun.insolation(u, byid[u['buildingId']], boxes, c['geo'], date.fromisoformat(f['date']))
        assert abs(h - f['hours']) < 0.01 and sun.klass(h) == f['class']
    # южный фасад снаружи квадрата — солнечный, северный — теневой (21 марта)
    park = ARENA['cx_arena_park']
    pb = {b['id']: b for b in park['buildings']}
    south = [u for u in park['units'] if u['category'] == 'apartment' and pb[u['buildingId']]['rot'] == 0 and u['side'] == 'front' and not u['corner']][:3]
    north = [u for u in park['units'] if u['category'] == 'apartment' and pb[u['buildingId']]['rot'] == 180 and u['side'] == 'front' and not u['corner']][:3]
    for u in south:
        assert sun.klass(sun.insolation(u, pb[u['buildingId']], boxes, park['geo'], date(2026, 3, 21))) == 'sunny'
    for u in north:
        assert sun.klass(sun.insolation(u, pb[u['buildingId']], boxes, park['geo'], date(2026, 3, 21))) == 'shade'


def test_api_geo_and_guest_parking(api, editor_h, admin_h):
    geo = {'lat': 43.22, 'lon': 76.85, 'northDeg': 15.0, 'utcOffset': 5.0}
    r = api.post('/complexes', json={'name': 'ЖК «Проба солнца»', 'geo': geo}, headers=editor_h)
    assert r.status_code == 201, r.text
    cid = r.json()['id']
    try:
        full = api.get(f'/complexes/{cid}').json()
        schema_ok('Complex', full)
        assert full['geo'] == geo
        r = api.put(f'/complexes/{cid}', json={'name': 'ЖК «Проба солнца»', 'geo': None}, headers=editor_h)
        assert r.status_code == 200 and r.json()['geo'] is None
        for bad in ({**geo, 'lat': 91}, {**geo, 'northDeg': 360}, {**geo, 'utcOffset': 15}, {'lat': 43.2, 'lon': 76.8}):
            r = api.put(f'/complexes/{cid}', json={'name': 'ЖК «Проба солнца»', 'geo': bad}, headers=editor_h)
            assert r.status_code == 422, bad
        r = api.post(f'/complexes/{cid}/env', json={'type': 'guest_parking', 'name': 'Гостевой паркинг', 'x': 0, 'z': 0, 'rot': 90,
                                                    'w': 60, 'd': 11.3}, headers=editor_h)
        assert r.status_code == 201, r.text
        exp = api.get(f'/complexes/{cid}/export', headers=editor_h).json()
        assert exp['complexes'][0]['geo'] is None
    finally:
        api.delete(f'/complexes/{cid}', headers=admin_h)


def test_api_import_keeps_geo(api, editor_h, admin_h):
    src = ARENA['cx_arena_sport']
    r = api.post('/complexes/import', json={'v': 3, 'complexes': [src]}, headers=editor_h)
    assert r.status_code == 201, r.text
    cid = r.json()['id']
    try:
        full = api.get(f'/complexes/{cid}').json()
        assert full['geo'] == src['geo'] and full['district'] == 'arena-city'
        assert {e['type'] for e in full['env']} >= {'guest_parking'}
        exp = api.get(f'/complexes/{cid}/export', headers=editor_h).json()
        assert exp['complexes'][0]['geo'] == src['geo']
    finally:
        api.delete(f'/complexes/{cid}', headers=admin_h)

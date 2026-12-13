"""Контракт 1.3: подземный паркинг по нормам, отделки и цены по отделкам, объекты района с габаритами, тенге.

Эталоны — contract/tools/parking.py (места и геометрия паркинга) и contract/tools/finishes.py (цены и ипотека по
отделкам). Сервер должен давать те же значения (координаты и цены — с допуском 0,011).
"""
import json
import pathlib
import sys

import pytest
from conftest import DEMO, RULES, schema_ok, units
from test_layouts import LAYS, close

TOOLS = pathlib.Path(__file__).resolve().parent.parent / 'tools'
sys.path.insert(0, str(TOOLS))
import finishes as FIN  # noqa: E402
import parking as PK  # noqa: E402

PK_KEYS = ['category', 'number', 'floor', 'idx', 'rooms', 'area', 'price', 'side', 'plan', 'spotType', 'nearLift']


def _pk(**kw):
    return {'name': 'Паркинг 2', 'code': 'Q', 'kind': 'parking', 'frame': 'slab', 'material': 'concrete', 'floors': 1,
            'x': 0, 'z': 2, 'rot': 0, 'ptype': 'underground', 'w': 60, 'd': 50.4, 'rampSide': 'start', 'rampAt': 10, **kw}


def _full(api, cid):
    return api.get(f'/complexes/{cid}').json()


def _res(full):
    return [b for b in full['buildings'] if b['kind'] == 'residential']


def _bunits(api, cid, bid):
    return sorted([u for u in units(api, cid) if u['buildingId'] == bid], key=lambda u: (u['floor'], u['idx']))


def test_catalogs_public(api):
    f = api.get('/finishes')
    assert f.status_code == 200
    schema_ok('FinishCatalog', f.json())
    assert f.json()['finishes'] == json.loads((TOOLS.parent / 'finishes.json').read_text(encoding='utf-8'))['finishes']
    e = api.get('/env-catalog')
    assert e.status_code == 200
    schema_ok('EnvCatalog', e.json())
    assert e.json()['types'] == json.loads((TOOLS.parent / 'env-catalog.json').read_text(encoding='utf-8'))['types']
    progs = api.get('/mortgage/programs').json()
    assert [(p['id'], p.get('note')) for p in progs] == [(p['id'], p.get('note')) for p in RULES['programs']]


def test_seed_parking_matches_reference(api, cx):
    full = _full(api, cx['id'])
    p = next(b for b in full['buildings'] if b['kind'] == 'parking')
    schema_ok('Building', p)
    res = _res(full)
    close(p['geometry'], PK.parking_geometry(p, res, LAYS), path='geometry')
    assert p['perFloor'] == PK.per_floor(p, res, LAYS)
    got = _bunits(api, cx['id'], p['id'])
    ref = PK.generate_parking_units(p, res, LAYS)
    assert len(got) == len(ref) > 400, 'двухуровневый паркинг под двором и корпусами'
    for g, w in zip(got, ref):
        close({k: g[k] for k in PK_KEYS if k != 'price'}, {k: w[k] for k in PK_KEYS if k != 'price'}, path=g['number'])
    seed = {u['number']: u for u in DEMO['complexes'][0]['units']}
    assert all(g['status'] == seed[g['number']]['status'] and g['price'] == seed[g['number']]['price'] for g in got), 'импорт берёт статусы и цены мест из файла'
    assert {g['spotType'] for g in got if g['category'] == 'parking'} == {'standard', 'wide', 'accessible'}
    assert {(l['code'], l['section']) for l in p['geometry']['lifts']} >= {('A', 1), ('C', 3)}


def test_parking_create_matches_reference(api, cx, editor_h):
    r = api.post(f"/complexes/{cx['id']}/buildings", json=_pk(floors=2), headers=editor_h)
    assert r.status_code == 201, r.text
    b = r.json()
    schema_ok('Building', b)
    res = _res(_full(api, cx['id']))
    close(b['geometry'], PK.parking_geometry(b, res, LAYS), path='geometry')
    assert b['finishes'] == [] and b['perFloor'] == b['geometry']['levels'][0]['spots']
    got = _bunits(api, cx['id'], b['id'])
    ref = PK.generate_parking_units(b, res, LAYS)
    assert [g['number'] for g in got] == [w['number'] for w in ref] and got[0]['number'] == 'Q1-001'
    for g, w in zip(got, ref):
        schema_ok('Unit', g)
        close({k: g[k] for k in PK_KEYS}, {k: w[k] for k in PK_KEYS}, path=g['number'])
        assert g['finishPrices'] is None and g['mortgageByFinish'] is None
    assert len(b['geometry']['innerRamps']) == 1 and b['geometry']['ramp']['side'] == 'start'


@pytest.mark.parametrize('bad', [
    {'floors': 4}, {'w': 10}, {'d': 400}, {'w': 60, 'd': None}, {'rampSide': 'front'}, {'finishes': ['turnkey']},
    {'kind': 'residential', 'layout': 'comfort-8', 'w': 60},
])
def test_parking_validation(api, cx, editor_h, bad):
    assert api.post(f"/complexes/{cx['id']}/buildings", json=_pk(**bad), headers=editor_h).status_code == 422


def test_parking_regenerate_keeps_edits(api, cx, editor_h):
    b = api.post(f"/complexes/{cx['id']}/buildings", json=_pk(), headers=editor_h).json()
    u = next(x for x in _bunits(api, cx['id'], b['id']) if x['number'] == 'Q1-005')
    assert api.put(f"/units/{u['id']}", json={'status': 'sold', 'price': 6.6}, headers=editor_h).status_code == 200
    h0 = _full(api, cx['id'])['geometryHash']
    r = api.put(f"/buildings/{b['id']}", json=_pk(w=76.2, rampSide='end'), headers=editor_h)
    assert r.status_code == 200, r.text
    assert _full(api, cx['id'])['geometryHash'] != h0
    got = _bunits(api, cx['id'], b['id'])
    ref = PK.generate_parking_units(r.json(), _res(_full(api, cx['id'])), LAYS)
    assert [g['number'] for g in got] == [w['number'] for w in ref]
    kept = next(x for x in got if x['number'] == 'Q1-005')
    assert kept['status'] == 'sold' and kept['price'] == 6.6, 'правки места сохраняются по номеру'


def test_legacy_parking_grid_still_works(api, cx, editor_h):
    body = {**_pk(w=None, d=None, floors=2), 'perFloor': 4}
    r = api.post(f"/complexes/{cx['id']}/buildings", json=body, headers=editor_h)
    assert r.status_code == 201, r.text
    assert r.json()['geometry'] is None
    us = _bunits(api, cx['id'], r.json()['id'])
    assert len(us) == 8 and all(u['spotType'] is None and u['plan'] is None for u in us)


def test_finish_prices_and_mortgage(api, cx, editor_h):
    full = _full(api, cx['id'])
    by = {b['id']: b for b in full['buildings']}
    allu = units(api, cx['id'])
    for u in allu:
        want = FIN.annotate(dict(u), by[u['buildingId']], RULES)
        close(u['finishPrices'], want['finishPrices'], path=u['number'])
        assert u['mortgageByFinish'] == want['mortgageByFinish'], u['number']
    d = next(b for b in full['buildings'] if b['code'] == 'D')
    assert d['finishes'] == ['turnkey']
    du = next(u for u in allu if u['buildingId'] == d['id'] and u['category'] == 'apartment')
    assert list(du['finishPrices']) == ['turnkey'] and du['finishPrices']['turnkey'] == du['price']
    a = next(u for u in allu if u['number'] == 'A-305')
    assert list(a['finishPrices']) == ['rough', 'whitebox', 'turnkey'] and a['finishPrices']['rough'] == a['price']
    j = api.put(f"/units/{a['id']}", json={'price': 35.0}, headers=editor_h).json()
    schema_ok('Unit', j)
    assert j['finishPrices']['rough'] == 35.0 and j['finishPrices']['turnkey'] > 36
    assert 'nauryz' in j['mortgageByFinish']['rough'] and 'nauryz' not in j['mortgageByFinish']['turnkey']


def test_building_finishes_default_and_validation(api, cx, editor_h):
    body = {'name': 'Секционный', 'code': 'S', 'kind': 'residential', 'frame': 'slab', 'material': 'stone',
            'floors': 4, 'x': 200, 'z': 0, 'rot': 0, 'layout': 'comfort-4', 'sections': 1}
    b = api.post(f"/complexes/{cx['id']}/buildings", json=body, headers=editor_h).json()
    assert b['finishes'] == ['rough', 'whitebox', 'turnkey']
    assert api.post(f"/complexes/{cx['id']}/buildings", json={**body, 'code': 'T', 'finishes': ['marble']}, headers=editor_h).status_code == 422
    assert api.post(f"/complexes/{cx['id']}/buildings", json={**body, 'code': 'T', 'finishes': ['rough', 'rough']}, headers=editor_h).status_code == 422
    r = api.put(f"/buildings/{b['id']}", json={**body, 'finishes': ['whitebox', 'turnkey']}, headers=editor_h)
    assert r.status_code == 200 and r.json()['finishes'] == ['whitebox', 'turnkey']
    u = next(x for x in _bunits(api, cx['id'], b['id']) if x['category'] == 'apartment')
    assert list(u['finishPrices']) == ['whitebox', 'turnkey'] and u['finishPrices']['whitebox'] == u['price']


def test_env_dimensions_and_new_types(api, cx, editor_h):
    h0 = _full(api, cx['id'])['geometryHash']
    r = api.post(f"/complexes/{cx['id']}/env", json={'type': 'alley', 'name': 'Аллея', 'x': 0, 'z': -90, 'w': 150, 'd': 10}, headers=editor_h)
    assert r.status_code == 201, r.text
    e = r.json()
    schema_ok('EnvObject', e)
    assert (e['w'], e['d'], e['floors']) == (150, 10, None)
    h1 = _full(api, cx['id'])['geometryHash']
    assert h1 != h0
    r = api.put(f"/env/{e['id']}", json={'type': 'clinic', 'name': 'Поликлиника', 'x': 0, 'z': -90, 'floors': 4}, headers=editor_h)
    assert r.status_code == 200 and r.json()['floors'] == 4 and r.json()['w'] is None
    assert _full(api, cx['id'])['geometryHash'] != h1
    for t in ('kindergarten', 'sports'):
        assert api.post(f"/complexes/{cx['id']}/env", json={'type': t, 'name': t, 'x': 300, 'z': 0}, headers=editor_h).status_code == 201
    assert api.post(f"/complexes/{cx['id']}/env", json={'type': 'park', 'name': 'x', 'x': 0, 'z': 0, 'w': 0}, headers=editor_h).status_code == 422
    assert api.post(f"/complexes/{cx['id']}/env", json={'type': 'park', 'name': 'x', 'x': 0, 'z': 0, 'floors': 0}, headers=editor_h).status_code == 422
    seed_env = {x['name']: x for x in _full(api, cx['id'])['env']}
    assert seed_env['Аллея Достык']['type'] == 'alley' and seed_env['Поликлиника № 12']['w'] is None


def test_lead_with_finish(api, cx):
    uid = next(u for u in units(api, cx['id']) if u['category'] == 'apartment')['id']
    r = api.post('/leads', json={'unitId': uid, 'name': 'Айгерим', 'phone': '+7 701 000 00 00', 'finish': 'turnkey'})
    assert r.status_code == 201 and r.json()['finish'] == 'turnkey'
    schema_ok('Lead', r.json())
    assert api.post('/leads', json={'unitId': uid, 'name': 'Айгерим', 'phone': '+7 701 000 00 00', 'finish': 'gold'}).status_code == 422


def test_parking_filter(api, cx):
    pu = units(api, cx['id'], category='parking')
    assert pu and all(u['category'] == 'parking' for u in pu)
    assert all(u['nearLift'] is None or u['nearLift']['distance'] >= 0 for u in pu)
    cheap = units(api, cx['id'], category='parking', priceMax=4.5)
    assert cheap and all(u['price'] <= 4.5 for u in cheap) and {u['floor'] for u in cheap} == {2}

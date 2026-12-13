"""Контракт 1.5: кладовые паркинга (category=storage), полосы движения паркинга по уровням (lanes),
ограждение двора в демо — только вдоль осей (rot кратен 90°)."""
import re
import sys
import pathlib

import pytest
from conftest import DEMO, schema_ok, units

TOOLS = pathlib.Path(__file__).resolve().parent.parent / 'tools'
sys.path.insert(0, str(TOOLS))
import layouts as LAY  # noqa: E402
import parking as PK  # noqa: E402

LAYS = LAY.load_layouts()


def _parking(api, cid):
    full = api.get(f'/complexes/{cid}').json()
    return next(b for b in full['buildings'] if b['kind'] == 'parking')


def test_storages_in_demo(api, cx):
    st = units(api, cx['id'], category='storage')
    assert len(st) == 20, 'по 10 кладовых на двух уровнях'
    for u in st:
        schema_ok('Unit', u)
        assert re.fullmatch(r'P[12]-К\d{2}', u['number']) and u['area'] == 8.5 and u['price'] > 0
        assert u['spotType'] is None and u['finishPrices'] is None and u['rooms'] == 0
        assert set(u['mortgage']) == {'bank', 'install'}, 'кладовая: ипотека банка и рассрочка, без льготных программ'
        assert u['side'] == 'front' and len(u['plan']) == 4
    assert {u['floor'] for u in st} == {1, 2}
    parking = units(api, cx['id'], category='parking')
    assert len(parking) == 534 and not {u['number'] for u in st} & {u['number'] for u in parking}
    pid = _parking(api, cx['id'])['id']
    mine = [u for u in units(api, cx['id']) if u['buildingId'] == pid]
    for lv in (1, 2):
        lvl = [u for u in mine if u['floor'] == lv]
        assert len({u['idx'] for u in lvl}) == len(lvl), 'idx уникален на уровне'


def test_storages_do_not_overlap_spots_and_equipment(api, cx):
    p = _parking(api, cx['id'])
    geo = p['geometry']
    allu = [u for u in units(api, cx['id']) if u['buildingId'] == p['id']]
    for lv in (1, 2):
        cells = [u for u in allu if u['floor'] == lv]
        rects = []
        for u in cells:
            xs, zs = [q[0] for q in u['plan']], [q[1] for q in u['plan']]
            rects.append((u['number'], min(xs), max(xs), min(zs), max(zs)))
        for i, a in enumerate(rects):
            for b in rects[i + 1:]:
                assert not (a[1] < b[2] - 1e-6 and b[1] < a[2] - 1e-6 and a[3] < b[4] - 1e-6 and b[3] < a[4] - 1e-6), f'{a[0]} пересекает {b[0]}'
            for obj in geo['stairs'] + geo['lifts']:
                assert not (a[1] < obj['x1'] and obj['x0'] < a[2] and a[3] < obj['z1'] and obj['z0'] < a[4]), f"{a[0]} задевает лестницу или лифт"
    assert sum(l['storages'] for l in geo['levels']) == 20


def test_lanes_cover_every_level(api, cx):
    p = _parking(api, cx['id'])
    geo = p['geometry']
    schema_ok('Building', p)
    lanes = geo['lanes']
    for lv in (1, 2):
        aisle = [l for l in lanes if l['level'] == lv and l['kind'] == 'aisle']
        assert len(aisle) >= 3, f'уровень {lv}: проезды по модулям и торцам'
    entry = [l for l in lanes if l['kind'] == 'entry']
    assert len(entry) == 1 and entry[0]['level'] == 1
    link = [l for l in lanes if l['kind'] == 'link']
    assert len(link) == 1 and (link[0]['level'], link[0]['to']) == (1, 2), 'проезд на −2 уровень'
    ir = geo['innerRamps'][0]
    cx_ = (ir['x0'] + ir['x1']) / 2
    pts = link[0]['points']
    assert abs(pts[-1][0] - cx_) < 0.01 and ir['z0'] - 0.01 <= pts[-1][1] <= ir['z1'] + 0.01, 'звено идёт по оси внутренней рампы'
    for l in lanes:
        for x, z in l['points']:
            assert abs(x) <= geo['width'] / 2 + 0.01 and abs(z) <= geo['depth'] / 2 + 0.01


def test_lanes_match_reference(api, cx):
    p = _parking(api, cx['id'])
    full = api.get(f"/complexes/{cx['id']}").json()
    res = [b for b in full['buildings'] if b['kind'] == 'residential']
    ref = PK.parking_geometry(p, res, LAYS)
    assert p['geometry']['lanes'] == ref['lanes']
    assert [l.get('storages') for l in p['geometry']['levels']] == [l['storages'] for l in ref['levels']]


def test_demo_fence_is_orthogonal():
    env = DEMO['complexes'][0]['env']
    walls = [e for e in env if e['type'] in ('fence', 'gate', 'driveway')]
    assert len(walls) >= 12
    bad = [e['id'] for e in walls if (e['rot'] or 0) % 90 != 0]
    assert not bad, f'ограждение, ворота и проезды — только вдоль осей: {bad}'


def test_storage_validation_category_filter(api, cx):
    assert units(api, cx['id'], category='storage')
    assert all(u['category'] == 'storage' for u in units(api, cx['id'], category='storage', status='free'))

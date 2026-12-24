"""Контракт 1.2: секционные шаблоны корпусов, реальные планировки и геометрия квартир.

Эталон — contract/tools/layouts.py: сервер генерирует квартиры по тем же правилам, тесты сравнивают ответ API
с эталоном поле в поле (координаты с допуском 0,01 м).
"""
import json
import pathlib
import sys

import pytest
from conftest import schema_ok, units

TOOLS = pathlib.Path(__file__).resolve().parent.parent / 'tools'
sys.path.insert(0, str(TOOLS))
import layouts as LAY  # noqa: E402

LAYS = LAY.load_layouts()
GEO_KEYS = ['category', 'number', 'floor', 'idx', 'rooms', 'area', 'section', 'side', 'corner', 'facade', 'plan', 'depth']


def close(a, b, tol=0.011, path='') -> None:
    """Рекурсивное сравнение с допуском для чисел (сервер может округлять иначе в последнем знаке)."""
    if isinstance(a, bool) or isinstance(b, bool) or a is None or b is None or isinstance(a, str) or isinstance(b, str):
        assert a == b, f'{path}: {a!r} != {b!r}'
    elif isinstance(a, (int, float)) and isinstance(b, (int, float)):
        assert abs(a - b) <= tol, f'{path}: {a} != {b}'
    elif isinstance(a, list) and isinstance(b, list):
        assert len(a) == len(b), f'{path}: длина {len(a)} != {len(b)}'
        for i, (x, y) in enumerate(zip(a, b)):
            close(x, y, tol, f'{path}[{i}]')
    elif isinstance(a, dict) and isinstance(b, dict):
        assert set(a) == set(b), f'{path}: ключи {sorted(a)} != {sorted(b)}'
        for k in a:
            close(a[k], b[k], tol, f'{path}.{k}')
    else:
        raise AssertionError(f'{path}: {a!r} != {b!r}')


def _lb(**kw):
    return {'name': 'Секционный', 'code': 'S', 'kind': 'residential', 'frame': 'slab', 'material': 'stone',
            'floors': 5, 'x': 0, 'z': 0, 'rot': 0, 'layout': 'comfort-8', 'sections': 1, **kw}


def _bunits(api, cx_id, bid):
    return sorted([u for u in units(api, cx_id) if u['buildingId'] == bid], key=lambda u: (u['floor'], u['idx'], u['number']))


def _ref_units(b):
    ref = LAY.generate_units(b, LAYS)
    return sorted(ref, key=lambda u: (u['floor'], u['idx'], u['number']))


def test_layouts_catalog_public(api):
    r = api.get('/layouts')
    assert r.status_code == 200
    got = r.json()['layouts']
    for l in got:
        schema_ok('Layout', l)
    want = json.loads((TOOLS.parent / 'layouts.json').read_text(encoding='utf-8'))['layouts']
    assert [(l['id'], l['perFloor']) for l in got] == [(l['id'], l['perFloor']) for l in want]


def test_layout_building_matches_reference(api, cx, editor_h):
    r = api.post(f"/complexes/{cx['id']}/buildings", json=_lb(sections=2, sectionFloors=[5, 7]), headers=editor_h)
    assert r.status_code == 201, r.text
    b = r.json()
    schema_ok('Building', b)
    assert b['floors'] == 7 and b['perFloor'] == 16 and b['layout'] == 'comfort-8' and b['sections'] == 2
    close(b['geometry'], LAY.building_geometry(b, LAYS), path='geometry')
    got = _bunits(api, cx['id'], b['id'])
    ref = _ref_units(b)
    assert len(got) == len(ref)
    assert sum(u["category"] == "apartment" and u["floor"] > 1 for u in got) == (4 + 6) * 8
    for g, w in zip(got, ref):
        schema_ok('Unit', g)
        close({k: g[k] for k in GEO_KEYS}, {k: w[k] for k in GEO_KEYS}, path=g['number'])
    apts = [u for u in got if u['category'] == 'apartment']
    assert all(u['side'] in ('front', 'back') for u in apts), 'в комфорт-классе нет сквозных квартир'
    assert all(not ({'front', 'back'} <= {s['side'] for s in u['facade']}) for u in apts)
    assert sum(u['corner'] for u in apts if u['floor'] == 5) == 4, 'угловые квартиры — по две на каждом торце'
    assert {u['category'] for u in got if u['floor'] == 1} == {'commercial', 'apartment'}


def test_premium_through_units(api, cx, editor_h):
    b = api.post(f"/complexes/{cx['id']}/buildings", json=_lb(code='V', layout='premium-2', floors=3), headers=editor_h).json()
    got = _bunits(api, cx['id'], b['id'])
    assert len(got) == 6 and all(u['category'] == 'apartment' and u['side'] == 'through' for u in got)
    assert all({'front', 'back'} <= {s['side'] for s in u['facade']} for u in got)
    assert {u['floor'] for u in got} == {1, 2, 3}, 'в премиальном доме первый этаж жилой'


@pytest.mark.parametrize('bad', [
    {'layout': 'nope'},
    {'kind': 'parking', 'ptype': 'underground', 'perFloor': 4},
    {'sections': 0}, {'sections': 13},
    {'sections': 2, 'sectionFloors': [5]},
    {'sectionFloors': [0]},
])
def test_layout_validation(api, cx, editor_h, bad):
    body = _lb(**bad)
    assert api.post(f"/complexes/{cx['id']}/buildings", json=body, headers=editor_h).status_code == 422


def test_legacy_requires_perfloor(api, cx, editor_h):
    body = _lb(layout=None)
    assert api.post(f"/complexes/{cx['id']}/buildings", json=body, headers=editor_h).status_code == 422
    ok = api.post(f"/complexes/{cx['id']}/buildings", json=_lb(layout=None, perFloor=3), headers=editor_h)
    assert ok.status_code == 201 and ok.json().get('geometry') is None
    us = _bunits(api, cx['id'], ok.json()['id'])
    assert len(us) == 15 and all(u.get('facade') is None and u.get('section') is None for u in us)


def test_layout_resize_keeps_edits(api, cx, editor_h):
    b = api.post(f"/complexes/{cx['id']}/buildings", json=_lb(code='R', sections=2, sectionFloors=[5, 5]), headers=editor_h).json()
    h0 = api.get(f"/complexes/{cx['id']}").json()['geometryHash']
    u = next(x for x in _bunits(api, cx['id'], b['id']) if x['number'] == 'R-305')
    assert api.put(f"/units/{u['id']}", json={'status': 'sold', 'price': 77.7}, headers=editor_h).status_code == 200
    r = api.put(f"/buildings/{b['id']}", json={**_lb(code='R', sections=2, sectionFloors=[6, 4])}, headers=editor_h)
    assert r.status_code == 200, r.text
    assert r.json()['floors'] == 6
    assert api.get(f"/complexes/{cx['id']}").json()['geometryHash'] != h0
    got = _bunits(api, cx['id'], b['id'])
    ref = _ref_units({**r.json()})
    assert [g['number'] for g in got] == [w['number'] for w in ref]
    kept = next(x for x in got if x['number'] == 'R-305')
    assert kept['status'] == 'sold' and kept['price'] == 77.7, 'правки квартиры сохраняются по номеру'
    close({k: kept[k] for k in GEO_KEYS}, {k: next(w for w in ref if w['number'] == 'R-305')[k] for k in GEO_KEYS})


def test_seed_import_has_geometry(api, cx):
    full = api.get(f"/complexes/{cx['id']}").json()
    lay_b = [b for b in full['buildings'] if b.get('layout')]
    assert lay_b, 'демо-ЖК 1.2 строится по шаблонам'
    for b in lay_b:
        close(b['geometry'], LAY.building_geometry(b, LAYS), path=b['code'])
    by = {}
    for u in units(api, cx['id']):
        by.setdefault(u['buildingId'], []).append(u)
    for b in lay_b:
        got = sorted(by[b['id']], key=lambda u: (u['floor'], u['idx'], u['number']))
        for g, w in zip(got, _ref_units(b)):
            close({k: g[k] for k in GEO_KEYS}, {k: w[k] for k in GEO_KEYS}, path=g['number'])

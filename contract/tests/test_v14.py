"""Контракт 1.4: ограждения и въезды двора, внутридворовые проезды, входные группы с пандусами (каталог),
4-комнатные квартиры в шаблоне comfort-4, фильтр rooms отбирает только квартиры."""
import json
import pathlib

import pytest
from conftest import schema_ok, units

CATALOG = json.loads((pathlib.Path(__file__).resolve().parent.parent / 'env-catalog.json').read_text(encoding='utf-8'))


def test_catalog_porch_and_new_types(api):
    e = api.get('/env-catalog').json()
    schema_ok('EnvCatalog', e)
    assert e['porch'] == CATALOG['porch'] and e['porch']['rampSlope'] <= 0.05 and e['porch']['rampWidth'] >= 1.2
    assert {'fence', 'gate', 'driveway'} <= set(e['types'])


def test_rooms_filter_only_apartments(api, cx):
    studios = units(api, cx['id'], rooms='0')
    assert studios and all(u['category'] == 'apartment' and u['rooms'] == 0 for u in studios)
    four = units(api, cx['id'], rooms='4')
    assert four and all(u['category'] == 'apartment' and u['rooms'] == 4 for u in four)
    assert {u['area'] for u in four} == {109.6, 86.8}  # 86,8 — с отступом фасада (v1.11)
    mixed = units(api, cx['id'], rooms='0,4', category='commercial')
    assert mixed == []


@pytest.mark.parametrize('t, w, d', [('fence', 25.0, 0.4), ('gate', 14.0, 0.6), ('driveway', 60.0, 4.2)])
def test_new_env_types(api, cx, editor_h, t, w, d):
    r = api.post(f"/complexes/{cx['id']}/env", json={'type': t, 'name': t, 'x': 0, 'z': 0, 'rot': 30, 'w': w, 'd': d}, headers=editor_h)
    assert r.status_code == 201, r.text
    schema_ok('EnvObject', r.json())
    assert (r.json()['type'], r.json()['w'], r.json()['d']) == (t, w, d)


def test_seed_courtyard_enclosure(api, cx):
    env = api.get(f"/complexes/{cx['id']}").json()['env']
    kinds = [e['type'] for e in env]
    assert kinds.count('driveway') >= 4 and kinds.count('gate') >= 2 and 'fence' in kinds and 'guard' in kinds
    drv = [e for e in env if e['type'] == 'driveway']
    assert all(e['d'] >= 3.5 for e in drv), 'пожарный проезд не уже 3,5 м'

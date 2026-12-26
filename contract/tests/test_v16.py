"""Контракт 1.6: линейка Arena City (contract/seed/showcase.json) — шаблоны секций на 4–6 квартир, потолки по этажам,
коммерция второй линии, чистовые 1/3 квартир (finishMix), материалы acp/granite/plaster + groundMaterial, объекты двора."""
import json
import pathlib
import sys

import pytest
from conftest import ROOT, schema_ok, units

sys.path.insert(0, str(ROOT / 'tools'))
import layouts as LAY  # noqa: E402
import finishes as FIN  # noqa: E402

LAYS = LAY.load_layouts()
SHOW = json.loads((ROOT / 'seed/showcase.json').read_text(encoding='utf8'))
ARENA = {c['id']: c for c in SHOW['complexes'] if c['id'].startswith('cx_arena')}
EXPECT = {  # id: (квартир, очередей, класс шаблона, потолок типового, крайнего); v1.7: очередь — квадрат на 274 (Life — 339) квартиры
    'cx_arena_park': (1471, 5, 'biz', 3.0, 3.3), 'cx_arena_balance': (1473, 5, 'plus', 3.0, 3.3),
    'cx_arena_sport': (2055, 7, 'lite', 2.7, 3.0), 'cx_arena_life': (1770, 5, 'biz', 3.0, 3.3),
}
PER_PHASE = {'cx_arena_park': 274, 'cx_arena_balance': 274, 'cx_arena_sport': 274, 'cx_arena_life': 339}  # по заданию, этажи 2+; дворовые квартиры первого этажа — сверх
AMEN = {'cx_arena_park': {'ev_charger', 'amphitheater', 'promenade'}, 'cx_arena_balance': {'playground', 'installation'},
        'cx_arena_sport': {'sports', 'playground'}, 'cx_arena_life': {'bbq', 'lounge', 'promenade'}}


def _import(api, editor_h, cid):
    r = api.post('/complexes/import', json={'v': 3, 'complexes': [ARENA[cid]]}, headers=editor_h)
    assert r.status_code == 201, r.text
    return r.json()


@pytest.fixture(params=sorted(ARENA))
def arena(request, api, editor_h, admin_h):
    c = _import(api, editor_h, request.param)
    yield request.param, c
    api.delete(f"/complexes/{c['id']}", headers=admin_h)


def test_showcase_data_counts_and_features():
    assert [c['id'] for c in SHOW['complexes']][0] == 'cx_aurora' and set(ARENA) == set(EXPECT)
    for cid, c in ARENA.items():
        n_apt, n_phase, cls, ceil, edge = EXPECT[cid]
        res = [b for b in c['buildings'] if b['kind'] == 'residential']
        apts = [u for u in c['units'] if u['category'] == 'apartment']
        phases = sorted({b['phase'] for b in res})
        assert len(apts) == n_apt and phases == [chr(65 + i) for i in range(n_phase)]
        short = c['name'][4:-1]  # v1.7: корпус — «<ЖК> A, корпус 1», код «A1»
        byid = {b['id']: b for b in res}
        for ph in phases:
            bs = [b for b in res if b['phase'] == ph]
            assert [b['code'] for b in bs] == [f'{ph}{i + 1}' for i in range(len(bs))]
            assert [b['name'] for b in bs] == [f'{short} {ph}, корпус {i + 1}' for i in range(len(bs))]
            assert sum(1 for u in apts if byid[u['buildingId']]['phase'] == ph and u['floor'] > 1) == PER_PHASE[cid]
        assert all(b['layout'].startswith(f'arena-{cls}-') and b['finishMix'] and b['groundMaterial'] for b in res)
        assert {u['ceiling'] for u in apts} == {ceil, edge, 3.9}  # 3,9 — дворовые квартиры первого этажа (v1.11)
        com = [u for u in c['units'] if u['category'] == 'commercial']
        assert {(u['side'], u['ceiling']) for u in com} == {('front', 4.2)}
        turnkey = sum(1 for u in apts if list(u['finishPrices']) == ['turnkey'])
        assert 0.30 <= turnkey / n_apt <= 0.37 and all(len(u['finishPrices']) == 1 for u in apts)
        assert AMEN[cid] <= {e['type'] for e in c['env']}
        assert sum(e['type'] == 'gate' for e in c['env']) == n_phase  # v1.7: ворота у каждой очереди
        assert {e['rot'] % 90 for e in c['env'] if e['type'] in ('fence', 'gate', 'driveway')} == {0.0}


def test_showcase_heights_follow_templates():
    for c in ARENA.values():
        for b in c['buildings']:
            if b['kind'] != 'residential':
                continue
            lay = LAYS[b['layout']]
            for s in b['geometry']['sections']:
                fy = s['floorY']
                assert len(fy) == s['floors'] + 1 and fy[-1] == s['height'] and fy[0] == 0
                hs = [round(fy[i + 1] - fy[i], 2) for i in range(s['floors'])]
                assert hs[0] == 4.5 and hs[1] == lay['edgeFloorHeight'] and hs[-1] == lay['edgeFloorHeight']
                assert all(h == lay['floorHeight'] for h in hs[2:-1])


def test_import_and_api_match_reference(api, arena):
    cid, c = arena
    n_apt = EXPECT[cid][0]
    full = api.get(f"/complexes/{c['id']}").json()
    for b in full['buildings']:
        if b['kind'] == 'residential':
            assert b['material'] == 'acp' or b['material'] == 'plaster'
            assert b['groundMaterial'] in ('clinker', 'granite', 'stone') and abs(b['finishMix'] - 1 / 3) < 1e-3
            ref = LAY.building_geometry(b, LAYS)
            assert b['geometry']['sections'] == ref['sections']
    allu = units(api, c['id'])
    apts = [u for u in allu if u['category'] == 'apartment']
    assert len(apts) == n_apt
    byb = {b['id']: b for b in full['buildings']}
    for u in apts[:: max(1, n_apt // 60)]:
        schema_ok('Unit', u)
        b = byb[u['buildingId']]
        lay = LAYS[b['layout']]
        sf = LAY.section_floors(b)[u['section'] - 1]
        assert u['ceiling'] == LAY.unit_ceiling(lay, 'apartment', u['floor'], sf, u['side'])
        uf = FIN.unit_finish(b, u['floor'], u['idx'])
        assert list(u['finishPrices']) == [uf] and u['finishPrices'][uf] == u['price']
    com = [u for u in allu if u['category'] == 'commercial']
    assert {(u['side'], u['ceiling']) for u in com} == {('front', 4.2)}
    assert not any(u['ceiling'] for u in allu if u['category'] in ('parking', 'storage'))
    assert len(com) == len([u for u in ARENA[cid]['units'] if u['category'] == 'commercial'])

"""Arena City (контракт 1.6): экспорт сцены без Blender (материалы acp/clinker, floorY, объекты двора) и материалы Blender.

Комплекс — урезанный «Arena City Park» из contract/seed/showcase.json: первая очередь + четыре объекта двора."""
from __future__ import annotations

import json
import struct
import sys
import tempfile
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
SHOWCASE = ROOT.parents[1] / 'contract' / 'seed' / 'showcase.json'

from export_scene import export_scene  # noqa: E402


@pytest.fixture(scope='module')
def arena_complex() -> dict:
    data = json.loads(SHOWCASE.read_text(encoding='utf8'))
    cx = next(c for c in data['complexes'] if c['id'] == 'cx_arena_park')
    b = next(b for b in cx['buildings'] if b['code'] == 'A1')
    keep = {'ev_charger', 'amphitheater', 'lane', 'promenade'}
    env = [{**e, 'id': f'e{i}'} for i, e in enumerate(e for e in cx['env'] if e['type'] in keep)]
    # барбекю и зона отдыха — в свободном месте двора
    env += [{'id': 'e-bbq', 'type': 'bbq', 'name': 'Барбекю-зона', 'x': 0, 'z': 12, 'rot': 0, 'w': None, 'd': None, 'floors': None, 'model': None},
            {'id': 'e-lounge', 'type': 'lounge', 'name': 'Зона отдыха', 'x': 14, 'z': 12, 'rot': 0, 'w': None, 'd': None, 'floors': None, 'model': None}]
    return {'id': 'srv-arena', 'name': cx['name'], 'buildings': [b], 'units': [u for u in cx['units'] if u['buildingId'] == b['id']], 'env': env}


@pytest.fixture(scope='module')
def exported(arena_complex, tmp_path_factory):
    out = tmp_path_factory.mktemp('arena')
    return arena_complex, export_scene(arena_complex, 'frames', 'preview', out), out


def _glb_json(path: Path) -> dict:
    raw = path.read_bytes()
    ln, kind = struct.unpack_from('<II', raw, 12)
    assert kind == 0x4E4F534A
    return json.loads(raw[20:20 + ln])


def test_scene_exports_without_errors(exported):
    cx, res, _ = exported
    assert 'pageErrors' not in res['info']
    spans = sum(len(u['facade']) for u in cx['units'])
    assert res['info']['hitboxes'] == spans


def test_floor_y_and_materials_in_scene(exported):
    _, res, _ = exported
    st = list(res['info']['buildStats'].values())[0]
    assert st['material'] == 'acp' and st['groundMaterial'] == 'clinker'
    assert st['floorY'][0][0] == 0 and st['floorY'][0][-1] == st['heights'][0] and len(st['heights']) == 3
    assert st['wallName'] == 'wall_acp' and st['groundName'] == 'wall_clinker'


def test_courtyard_objects_exported(exported):
    _, res, out = exported
    assert {'ev_charger', 'amphitheater', 'bbq', 'lounge', 'lane', 'promenade'} <= set(res['info']['envTypes'])
    g = _glb_json(out / 'scene.glb')
    names = {m.get('name') for m in g['materials']}
    assert {'wall_acp', 'wall_clinker', 'wall-ev', 'wall-brick'} <= names  # ключи замены в Blender


def test_blender_materials_for_arena(tmp_path):
    bpy = pytest.importorskip('bpy')
    import blender_materials as bm
    for key in ('acp', 'granite', 'plaster', 'clinker'):
        m = bm.wall(key, (0.5, 0.5, 0.55), tmp_path)
        types = {n.bl_idname for n in m.node_tree.nodes}
        assert 'ShaderNodeTexImage' in types and 'ShaderNodeBsdfPrincipled' in types, key
    acp = bm.wall('acp', (0.5, 0.5, 0.55), tmp_path)
    bsdf = next(n for n in acp.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    assert bsdf.inputs['Metallic'].default_value > 0.3  # лёгкий металлический блик АКП
    mapping = next(n for n in acp.node_tree.nodes if n.type == 'MAPPING')
    sc = mapping.inputs['Scale'].default_value
    assert abs(sc[0] - 1 / 1.2) < 1e-6 and abs(sc[2] - 1 / 3.0) < 1e-6  # кассета 1,2 × 3 м, вертикаль — ось Z Blender


def test_district_streets_and_neighbors_massing(tmp_path):
    """v1.7: lane/promenade попадают в сцену; соседние ЖК (complex.neighbors) — объёмами, а не полными корпусами."""
    data = json.loads(SHOWCASE.read_text(encoding='utf8'))
    cx = next(c for c in data['complexes'] if c['id'] == 'cx_arena_park')
    nb = next(c for c in data['complexes'] if c['id'] == 'cx_arena_balance')
    b = next(b for b in cx['buildings'] if b['code'] == 'A1')
    env = [e for e in cx['env'] if e['type'] in ('lane', 'promenade')]
    mini = {'id': 'srv-d', 'name': cx['name'], 'buildings': [b], 'units': [u for u in cx['units'] if u['buildingId'] == b['id']], 'env': env,
            'neighbors': [{'id': nb['id'], 'name': nb['name'], 'district': nb['district'], 'buildings': nb['buildings'], 'env': nb['env']}]}
    res = export_scene(mini, 'frames', 'preview', tmp_path)
    assert 'pageErrors' not in res['info']
    assert res['info']['neighbors'] == 1 and res['info']['massing'] == 1
    assert {'lane', 'promenade'} <= set(res['info']['envTypes'])
    names = {m.get('name') for m in _glb_json(tmp_path / 'scene.glb')['materials']}
    assert {'wall-massing', 'roof-massing'} <= names

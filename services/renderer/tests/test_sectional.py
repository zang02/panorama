"""Секционные корпуса (контракт 1.2): экспорт сцены движком прототипа без Blender — полигоны на окнах, угловые, перекрытия.

Квартиры берутся у эталонного генератора contract/tools/layouts.py, как их отдаёт бэкенд.
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import pytest
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT.parents[1] / 'contract' / 'tools'))

import layouts as L  # noqa: E402
from export_scene import export_scene  # noqa: E402


def sectional_complex() -> dict:
    """Два корпуса: ступенчатый comfort-4 (3 и 5 этажей, 2 секции) и compact-11 в одну секцию, повёрнутый на 90°."""
    lays = L.load_layouts()
    bs = [
        {'id': 'b1', 'name': 'Корпус 1', 'code': 'A', 'kind': 'residential', 'frame': 'slab', 'material': 'clinker', 'color': None,
         'layout': 'comfort-4', 'sections': 2, 'sectionFloors': [3, 5], 'floors': 5, 'perFloor': 8, 'x': 0, 'z': 0, 'rot': 0, 'ptype': None},
        {'id': 'b2', 'name': 'Корпус 2', 'code': 'B', 'kind': 'residential', 'frame': 'slab', 'material': 'stone', 'color': None,
         'layout': 'compact-11', 'sections': 1, 'sectionFloors': None, 'floors': 4, 'perFloor': 11, 'x': 45, 'z': 0, 'rot': 90, 'ptype': None},
    ]
    units = []
    for b in bs:
        for i, u in enumerate(L.generate_units(b, lays)):
            units.append({**u, 'id': f"srv-{b['code']}-{i}", 'buildingId': b['id'], 'status': ['free', 'reserved', 'sold'][i % 3]})
    return {'id': 'srv-sec', 'name': 'ЖК «Секции»', 'buildings': bs, 'units': units, 'env': []}


@pytest.fixture(scope='module')
def exported(tmp_path_factory):
    cx = sectional_complex()
    res = export_scene(cx, 'frames', 'preview', tmp_path_factory.mktemp('sec'))
    return cx, res


def test_scene_has_hitbox_per_facade_span(exported):
    cx, res = exported
    spans = sum(len(u['facade']) for u in cx['units'])
    assert res['info']['hitboxes'] == spans  # одна поверхность наведения на каждый фасадный участок
    assert 'pageErrors' not in res['info']


def test_polygons_on_windows(exported):
    cx, res = exported
    ids = {u['id'] for u in cx['units']}
    corners = {u['id'] for u in cx['units'] if u['corner']}
    seen, seen_corner = set(), set()
    for f in res['raw']['list']:
        for uid, poly in f['units'].items():
            assert uid in ids and len(poly) >= 3
            assert all(0 <= x <= 640 and 0 <= y <= 360 for x, y in poly)
            seen.add(uid)
            if uid in corners:
                seen_corner.add(uid)
    assert len(seen) >= 0.8 * len(ids)
    assert seen_corner  # угловые квартиры видны с торцов


def test_polygons_do_not_overlap(exported):
    """Полигоны разных квартир на одном кадре почти не перекрываются (угловая — один общий контур)."""
    _, res = exported
    worst = 0.0
    for f in res['raw']['list']:
        masks = []
        for poly in f['units'].values():
            im = Image.new('L', (640, 360), 0)
            ImageDraw.Draw(im).polygon([tuple(p) for p in poly], fill=1)
            masks.append(np.array(im, dtype=bool))
        for i in range(len(masks)):
            for j in range(i + 1, len(masks)):
                inter = np.logical_and(masks[i], masks[j]).sum()
                if inter:
                    worst = max(worst, inter / min(masks[i].sum(), masks[j].sum()))
    assert worst < 0.35, worst


def test_no_through_units_polygons_per_facade(exported):
    """Квартира не «сквозная»: у каждой квартиры не больше одного фасада front/back."""
    cx, _ = exported
    for u in cx['units']:
        assert len([s for s in u['facade'] if s['side'] in ('front', 'back')]) <= 1

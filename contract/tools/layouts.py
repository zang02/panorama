#!/usr/bin/env python3
"""Секционные шаблоны корпусов и эталонная генерация квартир (контракт 1.2).

Этот файл — спецификация для бэкендов: они генерируют квартиры по тем же правилам, а контрактные тесты
сравнивают ответ сервера с результатом `generate_units` отсюда.

Размеры — по открытым данным, а не «на глаз»:
- высота потолка 2,7 м в комфорт-классе и 3,3 м в премиальном малоэтажном доме (объявления BI Group, Астана);
  высота этажа = потолок + перекрытие ≈ 3,0 и 3,6 м;
- площади: студия 25–32 м², 1-комнатная 38–45, 2-комнатная 48–72, 3-комнатная 75–90, 4-комнатная 150+ м²;
- межквартирный коридор не уже 1,8 м (нормы жилых зданий); секция — квартиры одной лестничной клетки;
- глубина корпуса 16,2 м: коридор 1,8 м посередине и квартиры по 7,2 м к каждому фасаду (шаг монолитного каркаса).
Квартира выходит на один фасад; угловые квартиры крайних секций — на два; сквозные — только в премиальном
малоэтажном шаблоне с двумя квартирами на этаже.

Система координат корпуса (метры, как у прототипа и three.js — Y вверх):
  x — вдоль корпуса, от −length/2 до +length/2; z — поперёк, от −depth/2 до +depth/2;
  фасад front — плоскость z = +depth/2, back — z = −depth/2, торцы start — x = −length/2, end — x = +length/2.
  Пролёт фасада {side, from, to}: для front/back — координаты x, для start/end — координаты z.
  План квартиры — многоугольник [[x, z], ...] против часовой стрелки.
Цена квартиры — в первой отделке корпуса (Building.finishes[0], по умолчанию черновая): цена по формуле _price
плюс доплата этой отделки × площадь (finishes.py). Цены — млн ₸.
Этаж 1 высотой groundFloorHeight, остальные — floorHeight: низ этажа n (n ≥ 2) = groundFloorHeight + (n − 2)·floorHeight.

    python3 contract/tools/layouts.py --write   # пересобрать contract/layouts.json из описаний ниже
"""
from __future__ import annotations

import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import finishes as FIN  # noqa: E402
import terraces as TER  # noqa: E402
import market as MKT  # noqa: E402
import sections as SEC  # noqa: E402

HERE = pathlib.Path(__file__).resolve().parent
LAYOUTS_PATH = HERE.parent / 'layouts.json'
NET = 0.94  # доля полезной площади от площади в осях (стены, перегородки)

# v1.9 (этап 10): цены по классу и комнатности, млн ₸ за м² в черновой отделке (ключ — число комнат, 0 — студия),
# и коммерция на первом этаже (млн ₸ за м², фасад на улицу; во двор — × 0,85).
# Источник — цены застройщика «от» на kn.kz (декабрь 2026) по реальным ЖК Arena City, приведённые к черновой
# (минус доплата отделки из finishes.json: предчистовая 0,035, чистовая 0,085 млн ₸/м²):
#   бизнес — среднее Park (18.12) и Life (17.11), предчистовая; комфорт+ — Balance B (18.12), чистовая;
#   комфорт — Sport (1 и 3 комн. — 18.12, 2 и 4 комн. — 14.07, предчистовая); студия — как 1-комнатная × 1,05.
#   Премиум — ориентир 1,6 млн ₸/м² (1st by BI, krisha.kz) минус чистовая. Коммерция: бизнес — Life (1,2–1,35),
#   комфорт — Sport (0,6–1,15); комфорт+ — оценка между ними.
PRICE_BY_ROOMS = {
    'business': {'0': 0.815, '1': 0.776, '2': 0.751, '3': 0.697, '4': 0.628},
    'comfort-plus': {'0': 0.806, '1': 0.768, '2': 0.663, '3': 0.589, '4': 0.524},
    'comfort-lite': {'0': 0.800, '1': 0.762, '2': 0.674, '3': 0.556, '4': 0.447},
    'comfort': {'0': 0.800, '1': 0.762, '2': 0.674, '3': 0.556, '4': 0.447},
    'premium': {'0': 1.515, '1': 1.515, '2': 1.515, '3': 1.515, '4': 1.515},
}
COMMERCIAL_PER_M2 = {'business': 1.25, 'comfort-plus': 1.0, 'comfort-lite': 0.85, 'comfort': 0.85}

# v1.12: коммерция дороже на первой линии, млн ₸ за м² по линиям (Building.line; двор — yard). Границы — по открытым ценам:
# бизнес — Life (1,2–1,35), комфорт lite — Sport (0,6–1,15); комфорт+ и доли между линиями — оценка.
COMMERCIAL_BY_LINE = {
    'business': {'first': 1.35, 'alley': 1.25, 'inner': 1.2, 'yard': 1.06},
    'comfort-plus': {'first': 1.2, 'alley': 1.05, 'inner': 0.95, 'yard': 0.8},
    'comfort-lite': {'first': 1.15, 'alley': 0.95, 'inner': 0.8, 'yard': 0.65},
    'comfort': {'first': 1.15, 'alley': 0.95, 'inner': 0.8, 'yard': 0.65},
}

# Компактное описание шаблонов: пролёты по фасадам в координатах секции (x от 0 до sectionLength).
# Слот: (x0, x1, комнаты, угол) — угол 's' — у первой секции корпуса есть окна и на торце start, 'e' — на торце end.
SPECS = [
    {
        'id': 'comfort-8', 'title': 'Комфорт: 8 квартир на этаже', 'class': 'comfort',
        'sectionLength': 30.0, 'depth': 16.2, 'corridor': 1.8, 'floorHeight': 3.0, 'groundFloorHeight': 4.5, 'ceiling': 2.7,
        'groundCommercial': True, 'pricePerM2': 0.52,
        'front': [(0.0, 6.6, 1, 's'), (6.6, 15.0, 2, ''), (15.0, 19.2, 0, ''), (19.2, 30.0, 3, 'e')],
        'back': [(0.0, 8.4, 2, 's'), (14.4, 18.6, 0, ''), (18.6, 23.4, 1, ''), (23.4, 30.0, 2, 'e')],
        'core': (8.4, 14.4),
        'ground': [(0.0, 15.0), (15.0, 30.0)],
    },
    {
        'id': 'comfort-4', 'title': 'Комфорт: 4 квартиры на этаже, большие планировки и 4-комнатные', 'class': 'comfort',
        'sectionLength': 21.6, 'depth': 16.2, 'corridor': 1.8, 'floorHeight': 3.0, 'groundFloorHeight': 4.5, 'ceiling': 2.7,
        'groundCommercial': True, 'pricePerM2': 0.54,
        'front': [(0.0, 5.4, 1, 's'), (5.4, 21.6, 4, 'e')],
        'back': [(0.0, 7.8, 2, 's'), (13.8, 21.6, 2, 'e')],
        'core': (7.8, 13.8),
        'ground': [(0.0, 21.6)],
    },
    {
        'id': 'compact-11', 'title': 'Комфорт: 11 квартир на этаже, студии и евро-однушки', 'class': 'comfort',
        'sectionLength': 33.6, 'depth': 16.2, 'corridor': 1.8, 'floorHeight': 3.0, 'groundFloorHeight': 4.5, 'ceiling': 2.7,
        'groundCommercial': True, 'pricePerM2': 0.50,
        'front': [(0.0, 6.0, 1, 's'), (6.0, 10.2, 0, ''), (10.2, 16.2, 1, ''), (16.2, 24.6, 2, ''), (24.6, 28.8, 0, ''), (28.8, 33.6, 1, 'e')],
        'back': [(0.0, 8.4, 2, 's'), (8.4, 12.6, 0, ''), (18.6, 22.8, 0, ''), (22.8, 27.6, 1, ''), (27.6, 33.6, 1, 'e')],
        'core': (12.6, 18.6),
        'ground': [(0.0, 16.8), (16.8, 33.6)],
    },
    {   # v1.11: распашонки — сквозные трёхкомнатные по краям секции (окна на улицу и во двор), коридор кончается у их входов
        'id': 'comfort-6', 'title': 'Комфорт: 6 квартир на этаже, две сквозные распашонки', 'class': 'comfort',
        'sectionLength': 30.0, 'depth': 16.2, 'corridor': 1.8, 'floorHeight': 3.0, 'groundFloorHeight': 4.5, 'ceiling': 2.7,
        'groundCommercial': True, 'pricePerM2': 0.52,
        'front': [(6.6, 15.0, 2, ''), (15.0, 23.4, 2, '')],
        'back': [(12.6, 16.8, 0, ''), (16.8, 23.4, 2, '')],
        'through': [(0.0, 6.6, 3, 's'), (23.4, 30.0, 3, 'e')],
        'core': (6.6, 12.6),
        'ground': [(0.0, 15.0), (15.0, 30.0)],
    },
    {
        'id': 'premium-2', 'title': 'Премиум: 2 сквозные квартиры на этаже, малоэтажный дом', 'class': 'premium',
        'sectionLength': 26.4, 'depth': 15.0, 'corridor': 0.0, 'floorHeight': 3.6, 'groundFloorHeight': 3.6, 'ceiling': 3.3,
        'groundCommercial': False, 'pricePerM2': 1.0,
        'through': [(0.0, 10.8, 4, 's'), (15.6, 26.4, 4, 'e')],
        'core': (10.8, 15.6),
        'ground': [],
    },
]


# --- Arena City (контракт 1.6): секции на 4, 5 и 6 квартир на этаже в трёх классах ---------------------------------------
# Высота потолка: типовые этажи 3,0 м (бизнес, комфорт+) или 2,7 м (комфорт lite), первый жилой и последний этажи — на 0,3 м выше;
# перекрытие 0,3 м; коммерция первого этажа: первая линия (фасад front) 4,2 м, вторая линия (двор) 3,9 м. Этаж 1 высотой 4,5 м.
_ARENA_SLOTS = {
    4: dict(sectionLength=21.6, core=(7.8, 13.8),
            front=[(0.0, 8.4, 2, 's'), (8.4, 21.6, 3, 'e')], back=[(0.0, 7.8, 2, 's'), (13.8, 21.6, 2, 'e')],
            ground=[(0.0, 10.8), (10.8, 21.6)]),
    5: dict(sectionLength=26.4, core=(9.6, 15.6),
            front=[(0.0, 6.6, 1, 's'), (6.6, 15.0, 2, ''), (15.0, 26.4, 3, 'e')], back=[(0.0, 9.6, 2, 's'), (15.6, 26.4, 2, 'e')],
            ground=[(0.0, 13.2), (13.2, 26.4)]),
    6: dict(sectionLength=30.0, core=(8.4, 14.4),
            front=[(0.0, 8.4, 2, 's'), (8.4, 19.2, 3, ''), (19.2, 30.0, 3, 'e')],
            back=[(0.0, 8.4, 2, 's'), (14.4, 21.6, 1, ''), (21.6, 30.0, 2, 'e')],
            ground=[(0.0, 15.0), (15.0, 30.0)]),
    # v1.12: те же 4, 5 и 6 квартир на этаже, первая — сквозная трёхкомнатная (окна на улицу и во двор)
    '4t': dict(sectionLength=21.6, core=(6.6, 12.6), through=[(0.0, 6.6, 3, 's')],
               front=[(6.6, 13.8, 2, ''), (13.8, 21.6, 2, 'e')], back=[(12.6, 21.6, 2, 'e')],
               ground=[(0.0, 10.8), (10.8, 21.6)]),
    '5t': dict(sectionLength=26.4, core=(6.6, 12.6), through=[(0.0, 6.6, 3, 's')],
               front=[(6.6, 15.0, 2, ''), (15.0, 26.4, 3, 'e')], back=[(12.6, 18.6, 1, ''), (18.6, 26.4, 2, 'e')],
               ground=[(0.0, 13.2), (13.2, 26.4)]),
    '6t': dict(sectionLength=30.0, core=(6.6, 12.6), through=[(0.0, 6.6, 3, 's')],
               front=[(6.6, 13.2, 1, ''), (13.2, 21.6, 2, ''), (21.6, 30.0, 2, 'e')],
               back=[(12.6, 18.6, 1, ''), (18.6, 30.0, 3, 'e')],
               ground=[(0.0, 15.0), (15.0, 30.0)]),
}
# v1.15: угловая секция квартала — к дворовому фасаду у начала секции примыкает соседний корпус глубиной 16,2 м. Слот стороны start — квартира у торца:
# (x1, комнаты) по глубине 7,2 м от торца; back — от 16,2 м, где двор открыт; ground — квартиры первого этажа, lobby — вестибюль со входом со двора
_CORNER_CORE = (10.2, 16.2)
_ARENA_CORNER = {
    4: dict(toret=(8.4, 2), back=[(16.2, 21.6, 1, 'e')], ground=[], lobby=(16.2, 21.6)),
    5: dict(toret=(8.4, 2), back=[(16.2, 26.4, 2, 'e')], ground=[(20.4, 26.4, 1, 'e')], lobby=(16.2, 20.4)),
    6: dict(toret=(8.4, 2), back=[(16.2, 22.2, 1, ''), (22.2, 30.0, 2, 'e')], ground=[(22.2, 30.0, 2, 'e')], lobby=(16.2, 22.2)),
}
_ARENA_CLASSES = {
    'biz': dict(cls='business', title='Бизнес', price=0.70, ceiling=3.0, edge=3.3),
    'plus': dict(cls='comfort-plus', title='Комфорт+', price=0.58, ceiling=3.0, edge=3.3),
    'lite': dict(cls='comfort-lite', title='Комфорт lite', price=0.47, ceiling=2.7, edge=3.0),
}
for _k, _slots in _ARENA_SLOTS.items():
    for _c, _cl in _ARENA_CLASSES.items():
        SPECS.append({
            'id': f'arena-{_c}-{_k}', 'title': f"{_cl['title']}: {str(_k)[0]} квартир на этаже{', одна сквозная' if str(_k).endswith('t') else ''}, потолки {_cl['ceiling']:g} м (крайние этажи {_cl['edge']:g} м)",
            'class': _cl['cls'], 'depth': 16.2, 'corridor': 1.8,
            'floorHeight': round(_cl['ceiling'] + 0.3, 2), 'groundFloorHeight': 4.5, 'ceiling': _cl['ceiling'],
            'edgeFloorHeight': round(_cl['edge'] + 0.3, 2), 'edgeCeiling': _cl['edge'], 'groundCeilings': {'front': 4.2, 'back': 3.9},
            'groundCommercial': True, 'pricePerM2': _cl['price'], 'cornerOf': int(str(_k)[0]), **_slots,
        })


def _r(v: float) -> float:
    return round(v + 0.0, 2)


def ground_variants(length: float) -> list[list[tuple[float, float]]]:
    """v1.13: разные площади коммерции на любой линии: пополам, треть и две трети, три небольших, одно на всю секцию."""
    t = _r(length / 3)
    return [[(0.0, _r(length / 2)), (_r(length / 2), length)], [(0.0, t), (t, length)],
            [(0.0, t), (t, _r(2 * t)), (_r(2 * t), length)], [(0.0, length)]]


def ground_of(lay: dict, code: str, si: int) -> list[dict]:
    """Помещения первого этажа секции si (с 0): вариант выбирается по коду корпуса и номеру секции."""
    gv = lay.get('groundVariants')
    return gv[(sum(ord(c) for c in code) + si) % len(gv)] if gv else lay['ground']


def corner_section(s: dict, slot) -> dict | None:
    """Layout.cornerSection: состав угловой секции (sections.py). Квартиры на фасад front — как у обычной секции на столько же квартир."""
    if 'cornerOf' not in s:
        return None
    k = s['cornerOf']
    c, half, inner = _ARENA_CORNER[k], s['depth'] / 2, s['corridor'] / 2
    front = [slot('front', x0, x1, rooms, cr) for x0, x1, rooms, cr in _ARENA_SLOTS[k]['front']]
    x1, rooms = c['toret']
    fw = half - inner  # окна на торец: ширина фасада квартиры — глубина слота
    toret = {'side': 'start', 'x0': 0.0, 'x1': x1, 'z0': _r(-half), 'z1': _r(-inner), 'rooms': rooms, 'corner': None, 'width': _r(fw), 'depth': x1,
             'area': round(x1 * fw * NET, 1), 'kitchen': MKT.slot_kitchen(rooms, 'start', fw)}
    back = lambda l: [slot('back', a, b, rm, cr) for a, b, rm, cr in l]  # noqa: E731
    out = {'slots': front + [toret] + back(c['back']), 'ground': back(c['ground']), 'lobby': {'x0': c['lobby'][0], 'x1': c['lobby'][1]},
           'core': {'x0': _CORNER_CORE[0], 'x1': _CORNER_CORE[1], 'z0': _r(-half), 'z1': _r(inner)}}
    assert len(out['slots']) == k, s['id']
    return out


def build_catalog() -> dict:
    """Нормализованный каталог: слоты с планом и площадью в координатах секции (x от 0, z от −depth/2)."""
    out = []
    for s in SPECS:
        d, c = s['depth'], s['corridor']
        half, inner = d / 2, c / 2

        def slot(side, x0, x1, rooms, corner):
            z0, z1 = {'front': (inner, half), 'back': (-half, -inner), 'through': (-half, half)}[side]
            w, dep = x1 - x0, z1 - z0
            return {'side': side, 'x0': x0, 'x1': x1, 'z0': _r(z0), 'z1': _r(z1), 'rooms': rooms,
                    'corner': {'s': 'start', 'e': 'end'}.get(corner), 'width': _r(w), 'depth': _r(dep),
                    'area': round(w * dep * NET, 1), 'kitchen': MKT.slot_kitchen(rooms, side, w)}
        slots = [slot(side, *q) for side in ('front', 'back', 'through') for q in s.get(side, [])]
        corner = corner_section(s, slot)
        gr = lambda spans: [{'side': 'front', 'x0': a, 'x1': b, 'z0': _r(inner), 'z1': _r(half),  # noqa: E731
                             'area': round((b - a) * (half - inner) * NET, 1)} for a, b in spans]
        ground = gr(s['ground'])
        mix: dict[str, int] = {}
        for sl in slots:
            mix[str(sl['rooms'])] = mix.get(str(sl['rooms']), 0) + 1
        out.append({
            'id': s['id'], 'title': s['title'], 'class': s['class'],
            'sectionLength': s['sectionLength'], 'depth': d, 'corridor': c,
            'floorHeight': s['floorHeight'], 'groundFloorHeight': s['groundFloorHeight'], 'ceiling': s['ceiling'],
            'groundCommercial': s['groundCommercial'], 'groundApartments': bool(s['groundCommercial']),
            'pricePerM2': PRICE_BY_ROOMS[s['class']]['2'] if s['class'] in PRICE_BY_ROOMS else s['pricePerM2'],
            **({'pricePerM2ByRooms': PRICE_BY_ROOMS[s['class']]} if s['class'] in PRICE_BY_ROOMS else {}),
            **({'commercialPerM2': COMMERCIAL_PER_M2[s['class']]} if s['class'] in COMMERCIAL_PER_M2 and s['groundCommercial'] else {}),
            **({'commercialByLine': COMMERCIAL_BY_LINE[s['class']]} if s['class'] in COMMERCIAL_BY_LINE and s['groundCommercial'] else {}),
            **({'edgeFloorHeight': s['edgeFloorHeight'], 'edgeCeiling': s['edgeCeiling'], 'groundCeilings': s['groundCeilings']}
               if 'edgeFloorHeight' in s else {}),
            'perFloor': len(slots), 'mix': mix,
            'core': {'x0': s['core'][0], 'x1': s['core'][1], 'z0': _r(-half), 'z1': _r(inner if c else half)},
            'slots': slots, 'ground': ground,
            **({'cornerSection': corner} if corner else {}),
            **({'groundVariants': [gr(v) for v in ground_variants(s['sectionLength'])]} if s['groundCommercial'] else {}),
        })
    return {
        'v': 1,
        'description': 'Секционные шаблоны корпусов (контракт 1.2). Координаты слотов — в системе секции: x от 0 до sectionLength, z от −depth/2 до +depth/2, фасад front при z = +depth/2.',
        'sources': [
            'Высота потолков и площади квартир: объявления новостроек BI Group (Астана), krisha.kz и kn.kz, 2026',
            'Цены м² по классу и комнатности (v1.9): цены застройщика «от» на kn.kz по ЖК Arena City Park, Life, Balance B, Sport, декабрь 2026, приведённые к черновой отделке',
            'Ширина межквартирного коридора не менее 1,8 м и понятие секции: нормы проектирования жилых зданий',
        ],
        'liquidity': MKT.LIQUIDITY,
        'layouts': out,
    }


def load_layouts(path: pathlib.Path = LAYOUTS_PATH) -> dict[str, dict]:
    return {l['id']: l for l in json.loads(path.read_text(encoding='utf-8'))['layouts']}


def section_floors(b: dict) -> list[int]:
    n = int(b.get('sections') or 1)
    sf = b.get('sectionFloors')
    return [int(x) for x in sf] if sf else [int(b['floors'])] * n


def floor_heights(lay: dict, f: int) -> list[float]:
    """Высоты этажей секции из f этажей (контракт 1.6): этаж 1 — groundFloorHeight; первый жилой (2) и последний этаж —
    edgeFloorHeight, если шаблон его задаёт; остальные — floorHeight."""
    h, g, e = lay['floorHeight'], lay['groundFloorHeight'], lay.get('edgeFloorHeight')
    hs = [g]
    for n in range(2, f + 1):
        hs.append(e if (e is not None and (n == 2 or n == f)) else h)
    return hs[:f]


def floor_y(lay: dict, f: int) -> list[float]:
    """Отметки низа этажей секции от земли, длина f + 1: последний элемент — верх секции."""
    ys, y = [0.0], 0.0
    for hh in floor_heights(lay, f):
        y += hh
        ys.append(_r(y))
    return ys


def unit_ceiling(lay: dict, category: str, floor: int, section_floors: int, side: str = 'front') -> float | None:
    """Высота потолка помещения, м (Unit.ceiling): квартира — потолок типового или крайнего этажа, коммерция — по линии."""
    if category == 'apartment':
        if floor == 1 and lay['groundCommercial']:  # v1.11: квартира первого этажа со стороны двора
            return (lay.get('groundCeilings') or {}).get('back') or _r(lay['groundFloorHeight'] - 0.6)
        e = lay.get('edgeCeiling')
        return e if (e is not None and (floor == 2 or floor == section_floors)) else lay['ceiling']
    if category == 'commercial':
        gc = lay.get('groundCeilings')
        return gc['back' if side == 'back' else 'front'] if gc else None
    return None


def building_geometry(b: dict, layouts: dict[str, dict]) -> dict | None:
    """Геометрия корпуса для клиентов (поле Building.geometry). None — корпус без шаблона (сетка прототипа)."""
    lay = layouts.get(b.get('layout') or '')
    if b.get('kind') != 'residential' or not lay:
        return None
    floors = section_floors(b)
    L = lay['sectionLength'] * len(floors)
    h, g = lay['floorHeight'], lay['groundFloorHeight']
    secs, cores, entrances = [], [], []
    for i, f in enumerate(floors):
        x0 = -L / 2 + i * lay['sectionLength']
        fy = floor_y(lay, f)
        secs.append({'index': i + 1, 'x0': _r(x0), 'x1': _r(x0 + lay['sectionLength']), 'floors': f, 'height': fy[-1], 'floorY': fy})
        sp = SEC.section_plan(lay, b, i, len(floors))  # v1.15: у угловой секции своя лестница и вход из вестибюля
        c, en = sp['core'], sp['entrance']
        cores.append({'section': i + 1, 'x0': _r(x0 + c['x0']), 'x1': _r(x0 + c['x1']), 'z0': c['z0'], 'z1': c['z1']})
        entrances.append({'section': i + 1, 'side': 'back', 'from': _r(x0 + en['x0']), 'to': _r(x0 + en['x1'])})
    return {
        'layout': lay['id'], 'length': _r(L), 'depth': lay['depth'], 'floorHeight': h, 'groundFloorHeight': g,
        'ceiling': lay['ceiling'], 'groundCommercial': lay['groundCommercial'], 'corridor': lay['corridor'],
        **({'edgeFloorHeight': lay['edgeFloorHeight'], 'edgeCeiling': lay['edgeCeiling']} if lay.get('edgeFloorHeight') is not None else {}),
        'sections': secs, 'cores': cores, 'entrances': entrances,
    }


def _view(side: str, corner: str | None) -> str:
    base = {'front': 'на город', 'back': 'во двор', 'through': 'на две стороны', 'start': 'на боковую улицу', 'end': 'на боковую улицу'}[side]
    return f'угловая, {base}' if corner else base


def _price(lay: dict, area: float, rooms: int, floor: int, side: str, corner: str | None, terrace: float = 0.0) -> float:
    """Цена по умолчанию, млн ₸ (в первой отделке корпуса, обычно черновой): цена м² класса, надбавки за этаж, двор, угол; студии дороже за метр."""
    k = 1 + 0.004 * max(0, floor - 2)
    k *= 1.02 if side in ('back', 'through') else 1.0
    k *= 1.03 if corner else 1.0
    area = area + terrace  # v1.11: терраса — доля цены м² по виду (terraces.COEF)
    by = lay.get('pricePerM2ByRooms')
    if by:  # v1.9: цена м² по комнатности; без таблицы — pricePerM2 и надбавка студии 8 %
        return round(area * by.get(str(min(rooms, 4)), lay['pricePerM2']) * k, 1)
    k *= 1.08 if rooms == 0 else 1.0
    return round(area * lay['pricePerM2'] * k, 1)


def _commercial_price(lay: dict, area: float, back: bool, line: str | None = None) -> float:
    """v1.12: линия корпуса задана — цена м² из commercialByLine. Иначе как в v1.9. Цена коммерческого помещения первого этажа, млн ₸: commercialPerM2 (фасад 1,0, двор 0,85) или по-старому от pricePerM2."""
    by = lay.get('commercialByLine')
    if by and line:
        return round(area * by['yard' if back else line], 1)
    cp = lay.get('commercialPerM2')
    if cp:
        return round(area * cp * (0.85 if back else 1.0), 1)
    return round(area * lay['pricePerM2'] * (0.75 if back else 0.9), 1)


def generate_units(b: dict, layouts: dict[str, dict]) -> list[dict]:
    """Квартиры и помещения корпуса с шаблоном, в порядке номеров. Поля — как у Unit контракта (без id и статусов).

    Номера: коммерция первого этажа — {code}-К{n} (n по всем секциям слева направо, с 1; с v1.11 — только с улицы, со двора квартиры {code}-1{n:02});
    квартиры — {code}-{этаж}{n:02}, n — сквозной номер на этаже по секциям слева направо (front, затем back
    внутри секции, по x), idx = n − 1. Состав крайних секций с учётом примыканий (v1.15) — sections.py. Секция с меньшей этажностью просто не даёт квартир на верхних этажах.
    """
    lay = layouts[b['layout']]
    geo = building_geometry(b, layouts)
    floors = section_floors(b)
    ns = len(floors)
    plans = [SEC.section_plan(lay, b, i, ns) for i in range(ns)]
    out: list[dict] = []
    code = b['code']

    def shift(sec_i: int) -> float:
        return geo['sections'][sec_i]['x0']

    if lay['groundCommercial']:
        n = 0
        for si in range(len(floors)):
            for gsl in ground_of(lay, code, si):
                n += 1
                x0, x1 = shift(si) + gsl['x0'], shift(si) + gsl['x1']
                back = gsl['side'] == 'back'
                out.append({
                    'category': 'commercial', 'number': f'{code}-К{n}', 'floor': 1, 'idx': n - 1, 'rooms': 0,
                    'area': gsl['area'], 'section': si + 1, 'side': gsl['side'], 'corner': False,
                    'facade': [{'side': gsl['side'], 'from': _r(x0), 'to': _r(x1)}],
                    'plan': [[_r(x0), gsl['z0']], [_r(x1), gsl['z0']], [_r(x1), gsl['z1']], [_r(x0), gsl['z1']]],
                    'depth': _r(gsl['z1'] - gsl['z0']), 'view': 'во двор' if back else 'на город', 'purpose': None,
                    'price': _commercial_price(lay, gsl['area'], back, b.get('line')),
                    'ceiling': unit_ceiling(lay, 'commercial', 1, floors[si], gsl['side']), 'terrace': None,
                })
    top = max(floors)
    ground_apts = bool(lay.get('groundApartments'))  # v1.11: на первом этаже со двора — квартиры, с улицы — коммерция
    start_floor = 1 if ground_apts or not lay['groundCommercial'] else 2
    kinds = TER.kinds_of(b)
    for floor in range(start_floor, top + 1):
        n = 0
        for si, f in enumerate(floors):
            if floor > f:
                continue
            for sl in SEC.order(plans[si]['ground' if floor == 1 and ground_apts else 'slots']):
                n += 1
                x0, x1 = shift(si) + sl['x0'], shift(si) + sl['x1']
                corner = SEC.corner_of(sl, b, si, ns)
                spans = []
                if sl['side'] in ('front', 'through'):
                    spans.append({'side': 'front', 'from': _r(x0), 'to': _r(x1)})
                if sl['side'] in ('back', 'through'):
                    spans.append({'side': 'back', 'from': _r(x0), 'to': _r(x1)})
                z0, z1, area, depth = sl['z0'], sl['z1'], sl['area'], sl['depth']
                if sl['side'] in ('start', 'end'):  # v1.15: квартира угловой секции, окна только на торец
                    spans.append({'side': sl['side'], 'from': z0, 'to': z1})
                kind = kinds.get(f'{floor}{n:02d}')
                if kind and sl['side'] in ('start', 'end'):
                    kind = None
                ter = TER.terrace_for(kind, sl['side'], x0, x1, lay['depth']) if kind else None
                if kind == 'setback':  # наружная стена отступает: квартира мельче на глубину террасы
                    z0, z1 = (_r(z0 + ter['depth']), z1) if sl['side'] == 'back' else (z0, _r(z1 - ter['depth']))
                    depth = _r(z1 - z0)
                    area = round((x1 - x0) * depth * NET, 1)
                if corner:
                    spans.append({'side': corner, 'from': z0, 'to': z1})
                out.append({
                    'category': 'apartment', 'number': f'{code}-{floor}{n:02d}', 'floor': floor, 'idx': n - 1,
                    'rooms': sl['rooms'], 'area': area, 'section': si + 1, 'side': sl['side'], 'corner': bool(corner),
                    'facade': spans, 'plan': [[_r(x0), z0], [_r(x1), z0], [_r(x1), z1], [_r(x0), z1]],
                    'depth': depth, 'view': _view(sl['side'], corner), 'purpose': None,
                    'price': FIN.first_price(b, _price(lay, area, sl['rooms'], floor, sl['side'], corner, TER.COEF[ter['kind']] * ter['area'] if ter else 0.0), area, floor, n - 1),
                    'ceiling': unit_ceiling(lay, 'apartment', floor, f, sl['side']), 'terrace': ter,
                })
    for u in out:  # v1.12: кухня-студия, линия коммерции, ликвидность
        u.update(MKT.fields(u, b, lay, geo, floors))
    return out


def normalize_terraces(b: dict, layouts: dict[str, dict], strict: bool = True) -> list[dict]:
    """Building.terraces после проверки: квартира есть, вид подходит этажу. Корпус без шаблона — всегда []."""
    if not b.get('terraces') or b.get('kind') != 'residential' or not b.get('layout'):
        if b.get('terraces') and strict:
            raise ValueError('terraces допустимы только у жилого корпуса с layout')
        return []
    return TER.clean(b, generate_units({**b, 'terraces': None}, layouts), section_floors(b), strict)


def per_floor(b: dict, layouts: dict[str, dict]) -> int:
    """perFloor корпуса с шаблоном: квартир на типовом этаже = секций × слотов шаблона."""
    return len(section_floors(b)) * layouts[b['layout']]['perFloor']


if __name__ == '__main__':
    if '--write' in sys.argv:
        LAYOUTS_PATH.write_text(json.dumps(build_catalog(), ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
        print('written', LAYOUTS_PATH)
    lays = load_layouts() if LAYOUTS_PATH.exists() else {l['id']: l for l in build_catalog()['layouts']}
    for l in lays.values():
        print(f"{l['id']:12s} {l['perFloor']:2d} кв/этаж, секция {l['sectionLength']}×{l['depth']} м, "
              f"площади {sorted({s['area'] for s in l['slots']})}")

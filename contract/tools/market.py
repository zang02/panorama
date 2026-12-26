"""Линия коммерции, кухня-студия и высокая ликвидность (контракт 1.12). Эталон для серверов, сидов и фронтов.

Решения заказчика (24.12.2026): фильтры сквозных квартир, квартир с кухней-студией и высоколиквидных вариантов — для квартир
и для коммерции; коммерция на первой линии дороже за м², чем с видом на аллею, внутреннюю улицу и двор.

Building.line — вход: куда смотрит фасад front корпуса (first | alley | inner | null).
Unit.line     — только чтение: у коммерции линия корпуса, у помещений со двора — yard; у остальных null.
Unit.kitchen  — только чтение: studio (кухня-гостиная) | separate; слот шаблона (Layout.slots[].kitchen); студии и не квартиры — null.
Unit.views    — только чтение (1.13): что видно из окон — из Building.views по сторонам, секции и этажу квартиры.
Unit.liquid   — только чтение: высоколиквидный вариант (contract/layouts.json → liquidity).

Ликвидность (решение заказчика 26.12.2026: город — с 9-го этажа, доля в ЖК — до 20 %, угловые без хорошего вида не считаются): квартира с гостиной
на улицу, на среднем этаже, с видом из гостиной; у угловой вид — только горы, парк с озером или достопримечательность. До 1.15 хватало вида из любого окна,
а при виде из гостиной — и любого этажа. Коммерция — первая линия, площадь значения не имеет.
"""
from __future__ import annotations

import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import sections as SEC  # noqa: E402

LINES = ('first', 'alley', 'inner')
LINE_NAMES = {'first': 'Первая линия', 'alley': 'На аллею', 'inner': 'Внутренняя улица', 'yard': 'Во двор'}

VIEWS = ('mountains', 'lake', 'landmark', 'city', 'park')
VIEW_NAMES = {'mountains': 'Горы', 'lake': 'Парк с озером', 'landmark': 'Достопримечательность', 'city': 'Город', 'park': 'Парк'}

LIQUIDITY = {
    'note': 'Квартиры: средний этаж (с midFrom и не ниже 1/midDiv высоты секции, кроме последнего), гостиная выходит не во двор и из неё открывается вид '
            'из living, у угловой — из corner. Студии не считаются: отдельной гостиной нет. Коммерция: первая линия, любая площадь.',
    'midFrom': 3, 'midDiv': 3, 'living': ['mountains', 'lake', 'landmark', 'city', 'park'], 'corner': ['mountains', 'lake', 'landmark'],
}


def slot_kitchen(rooms: int, side: str, width: float) -> str | None:
    """Кухня слота: в узких 1- и 2-комнатных кухня объединена с гостиной. У студии отдельной кухни нет — null."""
    if rooms == 0:
        return None
    return 'studio' if side != 'through' and ((rooms == 1 and width <= 6.6) or (rooms == 2 and width <= 7.8)) else 'separate'


def kitchen_of(u: dict, slots: list[dict], section_x0: float) -> str | None:
    """Unit.kitchen: слот этажа (sections.section_plan) с той же стороной и началом."""
    if u.get('category') != 'apartment' or not u.get('plan'):
        return None
    x = min(p[0] for p in u['plan']) - section_x0
    for s in slots:
        if s['side'] == u['side'] and abs(s['x0'] - x) < 0.05:
            return s.get('kitchen')
    return None


def line_of(u: dict, b: dict) -> str | None:
    if u.get('category') != 'commercial' or not u.get('side'):
        return None
    return 'yard' if u['side'] == 'back' else b.get('line')


def views_of(u: dict, b: dict, sides: list[str] | None = None) -> list[str]:
    """Unit.views: виды из окон квартиры; sides — только эти стороны."""
    if u.get('category') != 'apartment' or not u.get('facade'):
        return []
    mine = {s['side'] for s in u['facade']} if sides is None else set(sides)
    got = {v['kind'] for v in b.get('views') or [] if v['side'] in mine and u['floor'] >= v['floorMin'] and v.get('section') in (None, u.get('section') or 1)}
    return [k for k in VIEWS if k in got]


def liquid_of(u: dict, b: dict, line: str | None, section_floors: int, rule: dict) -> bool:
    if u.get('category') == 'commercial':
        return line == 'first'
    if u.get('category') != 'apartment' or not u.get('rooms') or u.get('side') in (None, 'back'):
        return False
    if not max(rule['midFrom'], -(-section_floors // rule['midDiv'])) <= u['floor'] < section_floors:
        return False
    main = ['front'] if u['side'] == 'through' else [u['side']]     # гостиная: у сквозной — на улицу
    good = rule['corner'] if u.get('corner') else rule['living']
    return any(v in good for v in views_of(u, b, main))


def fields(u: dict, b: dict, lay: dict, geo: dict, floors: list[int], rule: dict = LIQUIDITY) -> dict:
    """{kitchen, line, views, liquid} помещения корпуса с шаблоном."""
    if u.get('category') not in ('apartment', 'commercial') or not u.get('plan') or not geo:
        return {'kitchen': None, 'line': None, 'views': [], 'liquid': False}
    si = (u.get('section') or 1) - 1
    sp = SEC.section_plan(lay, b, si, len(floors))
    k, ln = kitchen_of(u, sp['ground' if u['floor'] == 1 and lay.get('groundApartments') else 'slots'], geo['sections'][si]['x0']), line_of(u, b)
    return {'kitchen': k, 'line': ln, 'views': views_of(u, b), 'liquid': liquid_of(u, b, ln, floors[si], rule)}

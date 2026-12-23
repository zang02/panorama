"""Линия коммерции, кухня-студия и высокая ликвидность (контракт 1.12). Эталон для серверов, сидов и фронтов.

Решения заказчика (24.12.2026): фильтры сквозных квартир, квартир с кухней-студией и высоколиквидных вариантов — для квартир
и для коммерции; коммерция на первой линии дороже за м², чем с видом на аллею, внутреннюю улицу и двор.

Building.line — вход: куда смотрит фасад front корпуса (first | alley | inner | null).
Unit.line     — только чтение: у коммерции линия корпуса, у помещений со двора — yard; у остальных null.
Unit.kitchen  — только чтение: studio (кухня-гостиная) | separate; слот шаблона (Layout.slots[].kitchen); студии и не квартиры — null.
Unit.liquid   — только чтение: высоколиквидный вариант по правилу LIQUIDITY (contract/layouts.json → liquidity).

Правило ликвидности — рабочее допущение проекта, а не норма рынка: меняется в одном месте, здесь.
"""
from __future__ import annotations

LINES = ('first', 'alley', 'inner')
LINE_NAMES = {'first': 'Первая линия', 'alley': 'На аллею', 'inner': 'Внутренняя улица', 'yard': 'Во двор'}

LIQUIDITY = {
    'note': 'Рабочее допущение проекта. Квартиры — средние этажи, с floorMin по floorMax и не последний этаж секции: студии и 1-комнатные до area1 м², '
            '2-комнатные до area2 м² с кухней-студией. Коммерция — первая линия и площадь до commercialArea м² либо торец корпуса.',
    'floorMin': 3, 'floorMax': 9, 'area1': 45, 'area2': 60, 'commercialArea': 90,
}


def slot_kitchen(rooms: int, side: str, width: float) -> str | None:
    """Кухня слота: в узких 1- и 2-комнатных кухня объединена с гостиной. У студии отдельной кухни нет — null."""
    if rooms == 0:
        return None
    return 'studio' if side != 'through' and ((rooms == 1 and width <= 6.6) or (rooms == 2 and width <= 7.8)) else 'separate'


def kitchen_of(u: dict, lay: dict, section_x0: float) -> str | None:
    """Unit.kitchen: слот шаблона с той же стороной и началом."""
    if u.get('category') != 'apartment' or not u.get('plan'):
        return None
    x = min(p[0] for p in u['plan']) - section_x0
    for s in lay['slots']:
        if s['side'] == u['side'] and abs(s['x0'] - x) < 0.05:
            return s.get('kitchen')
    return None


def line_of(u: dict, b: dict) -> str | None:
    if u.get('category') != 'commercial' or not u.get('side'):
        return None
    return 'yard' if u['side'] == 'back' else b.get('line')


def liquid_of(u: dict, kitchen: str | None, line: str | None, section_floors: int, length: float, rule: dict) -> bool:
    if u.get('category') == 'apartment' and u.get('plan'):
        if not (rule['floorMin'] <= u['floor'] <= rule['floorMax'] and u['floor'] < section_floors):
            return False
        return (u['rooms'] <= 1 and u['area'] <= rule['area1']) or (u['rooms'] == 2 and u['area'] <= rule['area2'] and kitchen == 'studio')
    if u.get('category') == 'commercial' and line == 'first':
        xs = [p[0] for p in u['plan']]
        return u['area'] <= rule['commercialArea'] or min(xs) <= -length / 2 + 0.05 or max(xs) >= length / 2 - 0.05
    return False


def fields(u: dict, b: dict, lay: dict, geo: dict, floors: list[int], rule: dict = LIQUIDITY) -> dict:
    """{kitchen, line, liquid} помещения корпуса с шаблоном."""
    if u.get('category') not in ('apartment', 'commercial') or not u.get('plan') or not geo:
        return {'kitchen': None, 'line': None, 'liquid': False}
    si = (u.get('section') or 1) - 1
    k, ln = kitchen_of(u, lay, geo['sections'][si]['x0']), line_of(u, b)
    return {'kitchen': k, 'line': ln, 'liquid': bool(liquid_of(u, k, ln, floors[si], geo['length'], rule))}

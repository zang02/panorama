"""Реальная нумерация помещений (контракт 1.10). Эталон для серверов и фронтов.

Решения заказчика (20.12.2026):
- жилые и нежилые помещения нумеруются отдельно, в пределах очереди (Building.phase; у ЖК без очередей — весь ЖК);
- квартиры — сквозная нумерация по очереди, по подъездам: корпуса по коду, внутри — подъезд (section) 1 снизу вверх,
  затем подъезд 2 и т. д.; на этаже — по idx;
- у нежилых два номера: первый — внутри своего типа (коммерция, кладовые, паркинг), второй (в скобках) — сквозной
  по всем нежилым очереди в порядке «коммерция → кладовые → паркинг».

Unit.no — номер (квартиры или внутри типа), Unit.npNo — сквозной номер нежилого (у квартир null),
Unit.label — подпись для людей: «кв. 125», «Коммерческое помещение № 3 (3)», «Кладовая № 7 (17)», «Машино-место № 15 (215)».
Unit.number (код вида A1-306) остаётся внутренним ключом: по нему сохраняются правки при перегенерации.
Номера вычисляются заново при каждом изменении состава помещений (генерация корпуса, импорт, удаление корпуса).
"""
from __future__ import annotations

import re

NP_ORDER = ('commercial', 'storage', 'parking')
NAMES = {'commercial': 'Коммерческое помещение', 'storage': 'Кладовая', 'parking': 'Машино-место'}


def natural(code: str):
    """Естественная сортировка кодов: A2 < A10."""
    return [int(t) if t.isdigit() else t for t in re.split(r'(\d+)', code or '')]


def label(category: str, no: int, np_no: int | None) -> str:
    if category == 'apartment':
        return f'кв. {no}'
    return f'{NAMES[category]} № {no} ({np_no})'


def number_units(buildings: list[dict], units: list[dict]) -> dict[str, dict]:
    """→ {unit id: {'no', 'npNo', 'label'}} для всех помещений ЖК."""
    border = {b['id']: i for i, b in enumerate(sorted(buildings, key=lambda b: natural(b.get('code') or '')))}
    phase = {b['id']: b.get('phase') or '' for b in buildings}
    groups: dict[str, list[dict]] = {}
    for u in units:
        groups.setdefault(phase.get(u['buildingId'], ''), []).append(u)
    out: dict[str, dict] = {}
    for us in groups.values():
        apts = sorted((u for u in us if u['category'] == 'apartment'),
                      key=lambda u: (border[u['buildingId']], u.get('section') or 0, u['floor'], u['idx'], u['number']))
        for i, u in enumerate(apts, 1):
            out[u['id']] = {'no': i, 'npNo': None, 'label': label('apartment', i, None)}
        np = 0
        for cat in NP_ORDER:
            xs = sorted((u for u in us if u['category'] == cat),
                        key=lambda u: (border[u['buildingId']], abs(u['floor']), u.get('section') or 0, u['idx'], u['number']))
            for i, u in enumerate(xs, 1):
                np += 1
                out[u['id']] = {'no': i, 'npNo': np, 'label': label(cat, i, np)}
    return out

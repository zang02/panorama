"""Квартиры с террасами (контракт 1.11). Эталон для серверов, сидов и фронтов.

Решения заказчика (23.12.2026):
- террасы — у части квартир первого этажа (сад со живой изгородью) и у части квартир последнего этажа;
- на последнем этаже три варианта: отступ фасада, терраса на кровле, выносная терраса; в Arena City — только первый этаж;
- со двора на первом этаже — квартиры вместо коммерции (Layout.groundApartments), с улицы коммерция остаётся;
- в цену квартиры площадь террасы входит с коэффициентом 0,3, сад первого этажа — 0,1 (24.12.2026: «немного дороже остальных»).

Building.terraces — вход: [{unit, kind}], unit — номер внутри корпуса без кода («103» у «A1-103»).
Unit.terrace — только чтение: {kind, area, depth, plan, hedge}; plan — в системе корпуса, как Unit.plan.
Unit.area террасу не включает.

  garden      первый этаж: участок у фасада глубиной 3,6 м, живая изгородь по трём сторонам;
  setback     последний этаж секции: наружная стена отступает на 1,5 м, полоса становится открытой террасой, квартира меньше;
  roof        последний этаж: терраса 4,5 м на кровле над квартирой, выход по винтовой лестнице;
  cantilever  последний этаж: терраса выступает за фасад на 1,5 м.
"""
from __future__ import annotations

import math

KINDS = ('garden', 'setback', 'roof', 'cantilever')
# Доля цены м², по которой площадь террасы входит в цену квартиры. Сад первого этажа (v1.14) — 10 %: вид во внутренний двор, квартира лишь немного дороже соседних
COEF = {'garden': 0.1, 'setback': 0.3, 'roof': 0.3, 'cantilever': 0.3}
DEPTH = {'garden': 3.6, 'setback': 1.5, 'roof': 4.5, 'cantilever': 1.5}
SIDE_GAP = {'garden': 0.0, 'setback': 0.0, 'roof': 0.3, 'cantilever': 0.3}  # отступ от границ квартиры вдоль фасада
ROOF_EDGE = 0.4  # парапет


def _r2(v):
    return round(v + 0.0, 2)


def _r1(v):
    return math.floor(v * 10 + 0.5 + 1e-9) / 10


def key_of(number: str) -> str:
    """«A1-103» → «103»."""
    return number.split('-', 1)[1] if '-' in number else number


def kinds_of(b: dict) -> dict[str, str]:
    return {t['unit']: t['kind'] for t in (b.get('terraces') or [])}


def terrace_for(kind: str, side: str, x0: float, x1: float, depth: float) -> dict:
    """Unit.terrace по виду, стороне фасада (back — двор, иначе front), границам квартиры по x и глубине корпуса."""
    s = -1 if side == 'back' else 1
    h, dp, g = depth / 2, DEPTH[kind], SIDE_GAP[kind]
    if kind in ('garden', 'cantilever'):
        a, c = h, h + dp
    elif kind == 'setback':
        a, c = h - dp, h
    else:
        a, c = h - ROOF_EDGE - dp, h - ROOF_EDGE
    z0, z1 = (a, c) if s > 0 else (-c, -a)
    x0, x1 = x0 + g, x1 - g
    return {'kind': kind, 'area': _r1((x1 - x0) * dp), 'depth': dp,
            'plan': [[_r2(x0), _r2(z0)], [_r2(x1), _r2(z0)], [_r2(x1), _r2(z1)], [_r2(x0), _r2(z1)]],
            'hedge': kind == 'garden'}


def of_unit(b: dict, u: dict, building_depth: float) -> dict | None:
    """Unit.terrace готовой квартиры (plan уже с отступом фасада — границы по x он не меняет)."""
    kind = kinds_of(b).get(key_of(u['number'])) if u.get('category') == 'apartment' and u.get('plan') and u.get('side') not in ('start', 'end') else None
    if not kind:
        return None
    xs = [p[0] for p in u['plan']]
    return terrace_for(kind, u.get('side') or 'front', min(xs), max(xs), building_depth)


def allowed(kind: str, u: dict, section_floors: int) -> bool:
    """garden — квартира первого этажа, остальные — последнего этажа своей секции."""
    if u['category'] != 'apartment' or u.get('side') in ('start', 'end'):   # v1.15: у квартир на торец террас нет
        return False
    return u['floor'] == 1 if kind == 'garden' else u['floor'] == section_floors and u['floor'] > 1


def clean(b: dict, units: list[dict], sections: list[int], strict: bool) -> list[dict]:
    """Проверка Building.terraces по составу квартир. strict — ValueError, иначе неподходящие отбрасываются
    (сменился шаблон или этажность, а террасы в запросе не переданы)."""
    by = {key_of(u['number']): u for u in units}
    out, seen = [], set()
    for t in b.get('terraces') or []:
        u = by.get(t['unit'])
        ok = t['kind'] in KINDS and u is not None and t['unit'] not in seen and allowed(t['kind'], u, sections[(u.get('section') or 1) - 1])
        if not ok:
            if strict:
                raise ValueError(f"terraces: {t['unit']} — нет такой квартиры, повтор или вид «{t['kind']}» не подходит этажу")
            continue
        seen.add(t['unit'])
        out.append({'unit': t['unit'], 'kind': t['kind']})
    return out


# ---------------------------------------------------------------------------------------------------------------
# Расстановка в сидах: какие квартиры получают террасу. Серверам не нужна — они берут Building.terraces.
# ---------------------------------------------------------------------------------------------------------------

def ramp_dir(ent: dict, sec: dict) -> int:
    """Куда вдоль корпуса уходит пандус входа: −1 к началу, +1 к концу (так же в обеих витринах)."""
    return -1 if (ent['from'] + ent['to']) / 2 < (sec['x0'] + sec['x1']) / 2 else 1


PORCH = 10.2  # от оси входа до конца пандуса, м
STEP_SIDE = 1.9  # от оси входа в другую сторону


def world_rect(b: dict, x0, x1, z0, z1):
    a = math.radians(b['rot'])
    c, s = math.cos(a), math.sin(a)
    ps = [(b['x'] + x * c + z * s, b['z'] - x * s + z * c) for x in (x0, x1) for z in (z0, z1)]
    return min(p[0] for p in ps), max(p[0] for p in ps), min(p[1] for p in ps), max(p[1] for p in ps)


def hit(p, q, gap=0.0):
    return p[0] < q[1] + gap and p[1] > q[0] - gap and p[2] < q[3] + gap and p[3] > q[2] - gap


SKIP_ENV = {'courtyard', 'gate', 'fence', 'alley', 'lane', 'promenade'}


def garden_candidates(buildings: list[dict], env: list[dict], units_of, catalog: dict) -> dict[str, list[str]]:
    """Квартиры первого этажа, где сад помещается: не пересекает пандус входа, соседние корпуса и объекты двора."""
    solid = [(b['id'], world_rect(b, -b['geometry']['length'] / 2, b['geometry']['length'] / 2, -b['geometry']['depth'] / 2, b['geometry']['depth'] / 2))
             for b in buildings if b['kind'] == 'residential']
    objs = []
    for e in env:
        if e['type'] in SKIP_ENV:
            continue
        cat = catalog.get(e['type'], {})
        w, d = e.get('w') or cat.get('w') or 4, e.get('d') or cat.get('d') or 4
        objs.append(world_rect({'x': e['x'], 'z': e['z'], 'rot': e['rot']}, -w / 2, w / 2, -d / 2, d / 2))
    taken, out = [], {}
    for b in buildings:
        if b['kind'] != 'residential' or not b.get('geometry'):
            continue
        geo, res = b['geometry'], []
        for u in units_of(b):
            if u['category'] != 'apartment' or u['floor'] != 1:
                continue
            xs = [p[0] for p in u['plan']]
            t = terrace_for('garden', u['side'], min(xs), max(xs), geo['depth'])
            x0, x1, z0, z1 = t['plan'][0][0], t['plan'][1][0], t['plan'][0][1], t['plan'][2][1]
            blocked = False
            for en in geo['entrances']:
                if en['side'] != u['side']:
                    continue
                c, r = (en['from'] + en['to']) / 2, ramp_dir(en, geo['sections'][en['section'] - 1])
                lo, hi = (c - PORCH, c + STEP_SIDE) if r < 0 else (c - STEP_SIDE, c + PORCH)
                blocked = blocked or (x0 < hi and x1 > lo)
            rect = world_rect(b, x0, x1, z0, z1)
            if blocked or any(i != b['id'] and hit(rect, s, 0.3) for i, s in solid) or any(hit(rect, o, 0.4) for o in objs) or any(hit(rect, o, -0.05) for o in taken):
                continue
            taken.append(rect)
            res.append(key_of(u['number']))
        out[b['id']] = res
    return out


def pick_gardens(cands: dict[str, list[str]], every: int = 3) -> dict[str, list[dict]]:
    """«Не все квартиры»: из подходящих пропускаем каждую every-ю."""
    out, n = {}, 0
    for bid, keys in cands.items():
        out[bid] = []
        for k in keys:
            n += 1
            if n % every:
                out[bid].append({'unit': k, 'kind': 'garden'})
    return out

"""Примыкания корпусов и угловые секции (контракт 1.15). Эталон для серверов, сидов и фронтов.

В замкнутом квартале корпуса стоят вплотную. Building.joints = {start, end} говорит, что стоит у торцов корпуса:
  null  торец свободен;
  wall  к торцу вплотную примыкает соседний корпус: торец глухой, угловых квартир у него нет;
  yard  у этого конца к дворовому фасаду под прямым углом примыкает соседний корпус глубиной depth: дворовые окна там
        закрыты, поэтому крайняя секция собирается по Layout.cornerSection.
Угловая секция (cornerSection описана для примыкания у начала корпуса, у конца — зеркально):
  у закрытой части дворового фасада стоят холл и лестнично-лифтовой узел, квартира у торца смотрит только на торец
  (Unit.side = start | end), квартиры во двор начинаются там, где двор открыт. На первом этаже рядом с лестницей —
  вестибюль со входом со двора, у торца — колясочная и служебные помещения. Число квартир на этаже то же, что у обычной секции.
"""
from __future__ import annotations

JOINTS = (None, 'wall', 'yard')
FLIP = {'start': 'end', 'end': 'start'}


def _r(v: float) -> float:
    return round(v + 0.0, 2)


def joints_of(b: dict) -> tuple[str | None, str | None]:
    j = b.get('joints') or {}
    return j.get('start'), j.get('end')


def check(b: dict, lay: dict | None, n: int) -> None:
    """Проверка Building.joints; ValueError — ответ 422."""
    s, e = joints_of(b)
    if s is None and e is None:
        return
    if s not in JOINTS or e not in JOINTS:
        raise ValueError('joints: допустимо null, wall или yard')
    if b.get('kind') != 'residential' or not lay:
        raise ValueError('joints допустимы только у жилого корпуса с layout')
    if 'yard' in (s, e) and not lay.get('cornerSection'):
        raise ValueError(f"joints: у шаблона {lay['id']} нет угловой секции")
    if s == 'yard' and e == 'yard' and n < 2:
        raise ValueError('joints: примыкание во дворе с обеих сторон — нужно не меньше двух секций')


def mirror(s: dict, length: float) -> dict:
    """Слот, вестибюль или ядро зеркально: для примыкания у конца корпуса."""
    out = {**s, 'x0': _r(length - s['x1']), 'x1': _r(length - s['x0'])}
    if s.get('side') in FLIP:
        out['side'] = FLIP[s['side']]
    if s.get('corner'):
        out['corner'] = FLIP[s['corner']]
    return out


def section_plan(lay: dict, b: dict, si: int, n: int) -> dict:
    """Состав секции si (с 0) из n: slots — квартиры типового этажа, ground — квартиры первого этажа, core, entrance (x0, x1) — в координатах секции;
    yard — 'start' | 'end' | None: с какой стороны закрыт двор."""
    s, e = joints_of(b)
    yard = 'start' if si == 0 and s == 'yard' else 'end' if si == n - 1 and e == 'yard' else None
    if not yard or not lay.get('cornerSection'):
        return {'slots': lay['slots'], 'ground': [x for x in lay['slots'] if x['side'] == 'back'], 'core': lay['core'],
                'entrance': {'x0': lay['core']['x0'], 'x1': lay['core']['x1']}, 'yard': None}
    c, L = lay['cornerSection'], lay['sectionLength']
    f = (lambda x: x) if yard == 'start' else (lambda x: mirror(x, L))
    return {'slots': [f(x) for x in c['slots']], 'ground': [f(x) for x in c['ground']], 'core': f(c['core']),
            'entrance': f(c['lobby']), 'yard': yard}


def order(slots: list[dict]) -> list[dict]:
    """Порядок номеров на этаже секции: сначала квартиры на фасад front, затем остальные; внутри — по x."""
    return sorted(slots, key=lambda s: (0 if s['side'] in ('front', 'through') else 1, s['x0']))


def corner_of(sl: dict, b: dict, si: int, n: int) -> str | None:
    """Угловая ли квартира: слот у торца крайней секции, и торец не закрыт соседним корпусом."""
    s, e = joints_of(b)
    if sl['corner'] == 'start' and si == 0 and s != 'wall':
        return 'start'
    if sl['corner'] == 'end' and si == n - 1 and e != 'wall':
        return 'end'
    return None


def detect(buildings: list[dict]) -> dict[str, dict]:
    """joints по расстановке корпусов (для генераторов сидов): что стоит в метре от торца и от дворового фасада у торца."""
    import math

    def rect(b):
        g, a = b['geometry'], math.radians(b['rot'] or 0)
        hw, hd = g['length'] / 2, g['depth'] / 2
        if round(abs(math.sin(a))) == 1:
            hw, hd = hd, hw
        return b['x'] - hw, b['x'] + hw, b['z'] - hd, b['z'] + hd
    R = {b['id']: rect(b) for b in buildings if b['kind'] == 'residential' and b.get('geometry')}
    out = {}
    for b in buildings:
        if b['id'] not in R:
            continue
        g, a = b['geometry'], math.radians(b['rot'] or 0)
        c, s = math.cos(a), math.sin(a)

        def busy(lx, lz):
            x, z = b['x'] + lx * c + lz * s, b['z'] - lx * s + lz * c
            return any(k != b['id'] and r[0] < x < r[1] and r[2] < z < r[3] for k, r in R.items())
        j = {}
        for end, sg in (('start', -1), ('end', 1)):
            hl, hd = g['length'] / 2, g['depth'] / 2
            j[end] = 'wall' if busy(sg * (hl + 0.8), 0.0) else 'yard' if busy(sg * (hl - 3.0), -hd - 0.8) else None
        out[b['id']] = j if any(j.values()) else None
    return out

#!/usr/bin/env python3
"""Подземный паркинг под ЖК: эталонная раскладка уровней и машино-мест (контракт 1.3).

Спецификация для бэкендов: сервер строит места по тем же правилам, контрактные тесты сравнивают ответ API
с `parking_geometry` и `generate_parking_units` отсюда (координаты с допуском 0,01 м).

Паркинг с генерацией — корпус kind=parking, ptype=underground с заданными w и d (габарит в плане, м).
Без w/d — старая сетка прототипа (floors × perFloor), как до 1.3.

Нормы и источники (открытые):
- машино-место 2,5 × 5,3 м — массовый размер мест в подземных стоянках жилых домов (СП 113.13330, приказ № 792);
- место для МГН шире — 3,6 м (зона пересадки в кресло включена), ставим у лифтов;
- проезд с двусторонним движением 6,0 м; прямая закрытая рампа — уклон не круче 18 %, две полосы по 3,5 м;
- высота уровня в чистоте не меньше 2,2 м: этаж 3,3 м = 2,5 м в чистоте + плита 0,3 + сети 0,5;
- колонны 0,6 × 0,6 м с шагом 8,1 м: между колоннами три места по 2,5 м;
- над паркингом под двором — грунт и плита 1,2 м (газоны и деревья двора).

Система координат паркинга — как у корпусов (метры, Y вверх): x вдоль, от −w/2 до +w/2; z поперёк, от −d/2 до +d/2;
сторона front — z = +d/2, back — z = −d/2, start — x = −w/2, end — x = +w/2. Центр — (x, z) корпуса, поворот rot в градусах:
мировые = (x·cos r + z·sin r + X, −x·sin r + z·cos r + Z) — то же правило, что у three.js rotation.y.

Раскладка уровня:
- вдоль торцов start и end — сквозные проезды 6 м; между ними — ряды мест вдоль x;
- поперёк (по z) — модули 16,6 м: ряд 5,3 + проезд 6,0 + ряд 5,3; соседние модули стоят ряд к ряду (спиной);
  остаток по z делится поровну на технические полосы у стен;
- в ряду: колонна 0,6, три места, колонна, … ; остаток после последней колонны — места по 2,5 м,
  из них сколько поместится расширяем до 3,0 м («семейные» у стены);
- лестницы (эвакуация): в первом и последнем ряду у обоих торцов, и посередине при длине рядов больше 70 м;
- лифты — лестнично-лифтовые узлы секций жилых корпусов, попадающие в контур (снимок на момент генерации:
  после переноса корпусов паркинг пересобирается сохранением паркинга);
- рампа на сторону rampSide (start или end) в точке rampAt (координата z): наружная часть — за стеной, от уровня −1
  до земли; между уровнями — внутренняя рампа в ряду мест у того же торца;
- кладовые (v1.5): в первом ряду у стены back на каждом уровне первые storageBays блоков (Building.storageBays, v1.7;
  по умолчанию STORAGE_BAYS = 4) вместо мест; если storageBays больше числа блоков в ряду, остаток — в последнем ряду
  у противоположной стены (front) с тем же правилом (v1.7) — ячейки шириной 2,5 м
  (по шагу колонн), глубиной 3,4 м от проезда (8,5 м²); за ячейками остаётся технический проход 1,9 м (в `tech`);
  дверь — на проезд (side=front); лестницы и лифты задевают ячейки так же, как места;
- полосы движения (v1.5, `lanes`): осевые линии проездов уровня (торцевые и по модулям), въезд с рампы на −1 (`entry`)
  и звено между уровнями (`link`: от верха внутренней рампы вниз, с поворотом с торцевого проезда) — для стрелок и подписей
  «проезд на −N уровень»; направление движения двустороннее, link указан сверху вниз;
- места, задетые лестницами, лифтами и внутренними рампами (с зазором 0,2 м), убираются;
- у каждого лифта ближайший целый блок из трёх мест между колоннами заменяется двумя местами для МГН 3,6 м.
Нумерация на уровне: ряды по z снизу вверх, в ряду по x; номер «{code}{уровень}-{nnn}», например P1-001.
Округление площадей и цен — до 0,1 «половина вверх» (floor(v·10 + 0.5) / 10).

    python3 contract/tools/parking.py   # сводка по демо-паркингу
"""
from __future__ import annotations

import math

WALL = 0.3
COVER = 1.2
LEVEL_H = 3.3
CLEAR = 2.5
AISLE = 6.0
ROW = 5.3
MODULE = ROW + AISLE + ROW  # 16,6
COL = 0.6
SPOT_W = 2.5
WIDE_W = 3.0
ACC_W = 3.6
BAY = 3 * SPOT_W + COL  # 8,1
STAIR_W = 3.0
RAMP_W = 7.0
RAMP_SLOPE = 0.18
RAMP_EASE = 3.6  # переходные участки сверху и снизу (половинный уклон)
GAP = 0.2
PRICE = {1: 5.0, 2: 4.3, 3: 3.8}  # млн ₸ за стандартное место по уровням
STORAGE_BAYS = 4  # блоков по три места в первом ряду, отданных под кладовые
STORAGE_DEPTH = 3.4  # глубина ячейки кладовой от проезда, м
STORAGE_PRICE = {1: 0.2, 2: 0.18, 3: 0.16}  # млн ₸ за м² кладовой по уровням (v1.9: kn.kz, Arena City — 0,1–0,2 млн ₸/м²; правится в админке)
KIND_K = {'standard': 1.0, 'wide': 1.2, 'accessible': 1.0}


def _r(v: float) -> float:
    return round(v + 0.0, 3)


def _r1(v: float) -> float:
    return math.floor(v * 10 + 0.5) / 10


def _rect(x0, x1, z0, z1) -> dict:
    return {'x0': _r(x0), 'x1': _r(x1), 'z0': _r(z0), 'z1': _r(z1)}


def _hit(a: dict, b: dict, gap: float = GAP) -> bool:
    return a['x0'] < b['x1'] + gap and b['x0'] < a['x1'] + gap and a['z0'] < b['z1'] + gap and b['z0'] < a['z1'] + gap


def _rot(x: float, z: float, deg: float) -> tuple[float, float]:
    r = math.radians(deg or 0.0)
    c, s = math.cos(r), math.sin(r)
    return x * c + z * s, -x * s + z * c


def is_generated(b: dict) -> bool:
    return b.get('kind') == 'parking' and b.get('ptype') == 'underground' and bool(b.get('w')) and bool(b.get('d'))


def _lifts(b: dict, residential: list[dict], layouts: dict) -> list[dict]:
    """Лифтовые узлы секций жилых корпусов в системе паркинга (габаритный прямоугольник, обрезанный по контуру)."""
    import layouts as LAY  # noqa: PLC0415 — соседний модуль контракта
    w, d = float(b['w']), float(b['d'])
    X0, X1, Z0, Z1 = -w / 2 + WALL, w / 2 - WALL, -d / 2 + WALL, d / 2 - WALL
    out = []
    for rb in sorted(residential, key=lambda x: (x.get('code') or '', x.get('id') or '')):
        g = LAY.building_geometry(rb, layouts)
        if not g:
            continue
        for c in g['cores']:
            pts = []
            for cx, cz in ((c['x0'], c['z0']), (c['x1'], c['z0']), (c['x1'], c['z1']), (c['x0'], c['z1'])):
                wx, wz = _rot(cx, cz, rb.get('rot') or 0)
                wx, wz = wx + (rb.get('x') or 0), wz + (rb.get('z') or 0)
                lx, lz = _rot(wx - (b.get('x') or 0), wz - (b.get('z') or 0), -(b.get('rot') or 0))
                pts.append((lx, lz))
            ax0, ax1 = min(p[0] for p in pts), max(p[0] for p in pts)
            az0, az1 = min(p[1] for p in pts), max(p[1] for p in pts)
            cx0, cx1, cz0, cz1 = max(ax0, X0), min(ax1, X1), max(az0, Z0), min(az1, Z1)
            if cx1 <= cx0 or cz1 <= cz0:
                continue
            if (cx1 - cx0) * (cz1 - cz0) < 0.5 * (ax1 - ax0) * (az1 - az0):
                continue
            out.append({**_rect(cx0, cx1, cz0, cz1), 'code': rb.get('code'), 'section': c['section'],
                        'label': f"{rb.get('code')}·{c['section']}"})
    return out


def parking_geometry(b: dict, residential: list[dict], layouts: dict) -> dict | None:
    """Геометрия подземного паркинга (поле Building.geometry). None — паркинг без генерации."""
    if not is_generated(b):
        return None
    return _plan(b, residential, layouts)['geometry']


def storage_bays(b: dict) -> int:
    """Число блоков первого ряда под кладовые (контракт 1.7, Building.storageBays; None — STORAGE_BAYS)."""
    v = b.get('storageBays')
    return STORAGE_BAYS if v is None else max(0, int(v))


def _is_store(ri: int, bay, kind: str, nrows: int, nbays: int, k: int) -> bool:
    """Место ряда ri, блока bay отдано под кладовую: первые nbays блоков первого ряда, остаток (nbays − k) — в последнем ряду."""
    if bay is None or kind != 'standard':
        return False
    if ri == 0:
        return bay < min(nbays, k)
    return nrows > 1 and ri == nrows - 1 and bay < nbays - k


def _plan(b: dict, residential: list[dict], layouts: dict) -> dict:
    w, d = float(b['w']), float(b['d'])
    nbays = storage_bays(b)
    levels = max(1, min(3, int(b.get('floors') or 1)))
    side = b.get('rampSide') or 'end'
    X0, X1, Z0, Z1 = -w / 2 + WALL, w / 2 - WALL, -d / 2 + WALL, d / 2 - WALL
    RX0, RX1 = X0 + AISLE, X1 - AISLE
    n = max(1, int((Z1 - Z0 + 1e-6) // MODULE))
    margin = (Z1 - Z0 - n * MODULE) / 2
    tech = []
    if margin >= 1.0:
        tech = [_rect(X0, X1, Z0, Z0 + margin), _rect(X0, X1, Z1 - margin, Z1)]
    aisles = [_rect(X0, X0 + AISLE, Z0, Z1), _rect(X1 - AISLE, X1, Z0, Z1)]
    rows = []  # (z0, z1, side): side — куда открыт ряд (к проезду): front = +z, back = −z
    z = Z0 + margin
    for _ in range(n):
        rows.append((z, z + ROW, 'front'))
        aisles.append(_rect(RX0, RX1, z + ROW, z + ROW + AISLE))
        rows.append((z + ROW + AISLE, z + MODULE, 'back'))
        z += MODULE

    # колонны и места-кандидаты в ряду
    k = max(0, int((RX1 - RX0 - COL + 1e-6) // BAY))
    left = RX1 - RX0 - COL - k * BAY
    cols_x = [RX0 + COL / 2 + i * BAY for i in range(k + 1)]
    slots = []  # (x0, x1, kind, bay) — bay: номер блока из трёх мест, None для остатка
    for i in range(k):
        bx = RX0 + COL + i * BAY
        for j in range(3):
            slots.append((bx + j * SPOT_W, bx + (j + 1) * SPOT_W, 'standard', i))
    s = int((left + 1e-6) // SPOT_W)
    wide = min(s, int((left - s * SPOT_W + 1e-6) // (WIDE_W - SPOT_W)))
    x = RX0 + COL + k * BAY
    for j in range(s):
        ww = WIDE_W if j >= s - wide else SPOT_W
        slots.append((x, x + ww, 'wide' if ww == WIDE_W else 'standard', None))
        x += ww
    columns = []
    for z0, z1, rs in rows:
        cz = z1 - COL / 2 if rs == 'front' else z0 + COL / 2
        columns += [[_r(cx), _r(cz)] for cx in cols_x]

    # лестницы
    stairs = []
    first, last = rows[0], rows[-1]
    xs = [(RX0, RX0 + STAIR_W), (RX1 - STAIR_W, RX1)]
    if RX1 - RX0 > 70:
        xs.insert(1, (-STAIR_W / 2, STAIR_W / 2))
    for r in ([first, last] if len(rows) > 1 else [first]):
        for x0, x1 in xs:
            stairs.append(_rect(x0, x1, r[0], r[1]))

    lifts = _lifts(b, residential, layouts)

    # рампы
    depth1 = COVER + LEVEL_H
    out_len = _r(depth1 / RAMP_SLOPE + RAMP_EASE)
    in_len = _r(LEVEL_H / RAMP_SLOPE + RAMP_EASE)
    at = min(max(float(b.get('rampAt') or 0.0), Z0 + RAMP_W / 2), Z1 - RAMP_W / 2)
    sign = 1 if side == 'end' else -1
    edge = sign * w / 2
    ox0, ox1 = sorted((edge, edge + sign * out_len))
    ramp = {'side': side, **_rect(ox0, ox1, at - RAMP_W / 2, at + RAMP_W / 2), 'width': RAMP_W, 'length': out_len,
            'slope': RAMP_SLOPE, 'depth': _r(depth1),
            'portal': _rect(*sorted((edge + sign * (out_len - 8.0), edge + sign * out_len)), at - RAMP_W / 2 - 0.4, at + RAMP_W / 2 + 0.4)}
    inner = []
    ix0, ix1 = (RX1 - RAMP_W, RX1) if side == 'end' else (RX0, RX0 + RAMP_W)
    iz0 = at + RAMP_W / 2 + 1.0
    for lf in lifts:  # верх рампы не должен упираться в лифтовый холл (v1.5)
        if lf['x0'] < ix1 and ix0 < lf['x1'] and lf['z1'] + 1.0 > iz0 and lf['z0'] < iz0 + in_len:
            iz0 = max(iz0, lf['z1'] + 1.0)
    if iz0 + in_len > Z1:
        iz0 = at - RAMP_W / 2 - 1.0 - in_len
    for lv in range(1, levels):
        inner.append({'from': lv, 'to': lv + 1, **_rect(ix0, ix1, max(Z0, iz0), min(Z1, iz0 + in_len)), 'length': in_len})

    # места и кладовые по уровням
    spots_by_level: dict[int, list[dict]] = {}
    stores_by_level: dict[int, list[dict]] = {}
    for lv in range(1, levels + 1):
        obstacles = stairs + [l for l in lifts] + [r for r in inner if r['from'] == lv or r['to'] == lv]
        spots = []
        stores = []
        for ri, (z0, z1, rs) in enumerate(rows):
            for x0, x1, kind, bay in slots:
                if _is_store(ri, bay, kind, len(rows), nbays, k):
                    sz = (z1 - STORAGE_DEPTH, z1) if ri == 0 else (z0, z0 + STORAGE_DEPTH)  # дверь — на проезд
                    st = {**_rect(x0, x1, *sz), 'kind': 'storage', 'side': rs, 'row': ri, 'bay': bay}
                    if not any(_hit(st, o) for o in obstacles):
                        stores.append(st)
                    continue
                sp = {**_rect(x0, x1, z0, z1), 'kind': kind, 'side': rs, 'row': ri, 'bay': bay}
                if any(_hit(sp, o) for o in obstacles):
                    continue
                spots.append(sp)
        stores.sort(key=lambda t: (t['row'], t['x0']))
        stores_by_level[lv] = stores
        # места для МГН у лифтов: ближайший целый блок из трёх мест
        used = set()
        for lf in lifts:
            lcx, lcz = (lf['x0'] + lf['x1']) / 2, (lf['z0'] + lf['z1']) / 2
            blocks = {}
            for sp in spots:
                if sp['bay'] is not None and sp['kind'] == 'standard':
                    blocks.setdefault((sp['row'], sp['bay']), []).append(sp)
            best = None
            for key, bl in sorted(blocks.items()):
                if len(bl) != 3 or key in used:
                    continue
                bx0 = min(s_['x0'] for s_ in bl)
                cx, cz = bx0 + 3.75, (bl[0]['z0'] + bl[0]['z1']) / 2
                dist = math.hypot(cx - lcx, cz - lcz)
                if best is None or dist < best[0] - 1e-9:
                    best = (dist, key, bl, bx0)
            if not best:
                continue
            _, key, bl, bx0 = best
            used.add(key)
            for s_ in bl:
                spots.remove(s_)
            z0, z1, rs = bl[0]['z0'], bl[0]['z1'], bl[0]['side']
            for a0 in (bx0 + 0.15, bx0 + 0.15 + ACC_W):
                spots.append({**_rect(a0, a0 + ACC_W, z0, z1), 'kind': 'accessible', 'side': rs, 'row': bl[0]['row'], 'bay': key[1]})
        spots.sort(key=lambda s_: (s_['row'], s_['x0']))
        spots_by_level[lv] = spots

    # технический проход за кладовыми (общий для обоих уровней)
    if nbays and rows:
        sx = [t for t in slots if _is_store(0, t[3], t[2], len(rows), nbays, k)]
        if sx:
            tech.append(_rect(min(t[0] for t in sx), max(t[1] for t in sx), rows[0][0], rows[0][1] - STORAGE_DEPTH))
        last = len(rows) - 1
        sx = [t for t in slots if last > 0 and _is_store(last, t[3], t[2], len(rows), nbays, k)]
        if sx:
            tech.append(_rect(min(t[0] for t in sx), max(t[1] for t in sx), rows[last][0] + STORAGE_DEPTH, rows[last][1]))

    # полосы движения
    xe = sign * (w / 2 - WALL - AISLE / 2)
    xs_ = -xe
    zcs = [Z0 + margin + i * MODULE + ROW + AISLE / 2 for i in range(n)]
    lanes = []
    for lv in range(1, levels + 1):
        for x_ in (xs_, xe):
            lanes.append({'level': lv, 'kind': 'aisle', 'points': [[_r(x_), _r(Z0)], [_r(x_), _r(Z1)]]})
        for zc in zcs:
            lanes.append({'level': lv, 'kind': 'aisle', 'points': [[_r(xs_), _r(zc)], [_r(xe), _r(zc)]]})
    lanes.append({'level': 1, 'kind': 'entry', 'points': [[_r(sign * w / 2), _r(at)], [_r(xe), _r(at)]]})
    for q in inner:
        cx = (q['x0'] + q['x1']) / 2
        up, down = (q['z0'], q['z1']) if abs(q['z0'] - at) <= abs(q['z1'] - at) else (q['z1'], q['z0'])
        lanes.append({'level': q['from'], 'kind': 'link', 'to': q['to'],
                      'points': [[_r(xe), _r(up)], [_r(cx), _r(up)], [_r(cx), _r(down)]]})

    geometry = {
        'type': 'underground', 'width': _r(w), 'depth': _r(d), 'wall': WALL, 'cover': COVER,
        'levelHeight': LEVEL_H, 'clear': CLEAR, 'columnSize': COL,
        'levels': [{'level': lv, 'floorY': _r(-(COVER + lv * LEVEL_H)), 'spots': len(spots_by_level[lv]), 'storages': len(stores_by_level[lv])}
                   for lv in range(1, levels + 1)],
        'aisles': aisles, 'columns': columns, 'stairs': stairs, 'lifts': lifts, 'tech': tech,
        'ramp': ramp, 'innerRamps': inner, 'lanes': lanes,
    }
    return {'geometry': geometry, 'spots': spots_by_level, 'storages': stores_by_level}


def generate_parking_units(b: dict, residential: list[dict], layouts: dict) -> list[dict]:
    """Машино-места и кладовые паркинга: по уровням, на уровне сначала места (по рядам), затем кладовые.
    Поля — как у Unit контракта (без id и статусов). Кладовые: category=storage, номер «{code}{уровень}-К{nn}»,
    например P1-К01; idx кладовой продолжает счёт после мест уровня (idx уникален в паркинге по уровню)."""
    if not is_generated(b):
        return []
    plan = _plan(b, residential, layouts)
    lifts = plan['geometry']['lifts']

    def near_lift(cx: float, cz: float):
        if not lifts:
            return None
        best = min(lifts, key=lambda lf: (math.hypot(cx - (lf['x0'] + lf['x1']) / 2, cz - (lf['z0'] + lf['z1']) / 2), lf['label']))
        dist = math.hypot(cx - (best['x0'] + best['x1']) / 2, cz - (best['z0'] + best['z1']) / 2)
        return {'code': best['code'], 'section': best['section'], 'distance': _r1(dist)}

    def unit(cat: str, number: str, lv: int, idx: int, r: dict, price: float, spot_type) -> dict:
        return {
            'category': cat, 'number': number, 'floor': lv, 'idx': idx, 'rooms': 0,
            'area': _r1((r['x1'] - r['x0']) * (r['z1'] - r['z0'])), 'price': price,
            'view': None, 'purpose': None, 'section': None, 'side': r['side'], 'corner': False, 'facade': None,
            'plan': [[r['x0'], r['z0']], [r['x1'], r['z0']], [r['x1'], r['z1']], [r['x0'], r['z1']]],
            'depth': None, 'spotType': spot_type,
            'nearLift': near_lift((r['x0'] + r['x1']) / 2, (r['z0'] + r['z1']) / 2),
        }

    out = []
    for lv, spots in plan['spots'].items():
        for n, sp in enumerate(spots, start=1):
            out.append(unit('parking', f"{b['code']}{lv}-{n:03d}", lv, n - 1, sp,
                            _r1(PRICE.get(lv, PRICE[3]) * KIND_K[sp['kind']]), sp['kind']))
        for n, st in enumerate(plan['storages'][lv], start=1):
            area = _r1((st['x1'] - st['x0']) * (st['z1'] - st['z0']))
            out.append(unit('storage', f"{b['code']}{lv}-К{n:02d}", lv, len(spots) + n - 1, st,
                            _r1(area * STORAGE_PRICE.get(lv, STORAGE_PRICE[3])), None))
    return out


def per_floor(b: dict, residential: list[dict], layouts: dict) -> int:
    """perFloor сгенерированного паркинга: мест на уровне −1."""
    g = parking_geometry(b, residential, layouts)
    return g['levels'][0]['spots'] if g else int(b.get('perFloor') or 0)


if __name__ == '__main__':
    import json
    import pathlib
    import sys
    sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
    import layouts as LAY
    import make_demo as M
    lays = LAY.load_layouts()
    res = []
    for b in M.BUILDINGS:
        b = dict(b)
        if b.get('sectionFloors'):
            b['floors'] = max(b['sectionFloors'])
        res.append(b)
    p = dict(M.PARKING)
    g = parking_geometry(p, res, lays)
    us = generate_parking_units(p, res, lays)
    from collections import Counter
    print(json.dumps({'levels': g['levels'], 'lifts': [l['label'] for l in g['lifts']], 'ramp': g['ramp'],
                      'kinds': Counter(u['spotType'] for u in us if u['category'] == 'parking'),
                      'storages': sum(1 for u in us if u['category'] == 'storage'), 'lanes': len(g['lanes']), 'total': len(us)}, ensure_ascii=False, indent=1))

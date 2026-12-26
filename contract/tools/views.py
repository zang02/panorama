"""Виды из окон (контракт 1.13): Building.views по геометрии района. Нужен только генераторам сидов; серверы берут готовое поле.

Building.views — [{side, kind, floorMin, section}]: с этажа floorMin и выше окна стороны side (front | back | start | end) секции section
(null — весь корпус) видят kind: mountains — горы, city — открытая панорама города, park — сквер, парк или аллея рядом, lake — парк с озером (объект lake_park),
landmark — достопримечательность (задаётся вручную в админке).
Расчёт: из середины секции на высоте глаз выпускаются лучи; дома района и ЖК закрывают вид, если их верх выше порога.
"""
from __future__ import annotations

import math

import numpy as np

EYE = 1.5
KIND_ORDER = ('mountains', 'lake', 'landmark', 'city', 'park')
MOUNT_ELEV = math.tan(math.radians(3.5))   # хребет поднимается над горизонтом на 7–9°: дом закрывает его, если выше 3,5°
CITY_FROM, PARK_FROM = 9, 2      # панорама города — с 9-го этажа (решение заказчика 26.12.2026; до 1.15 — с высоты глаз 16 м, около 6-го этажа)
LAKE_DIST, LAKE_FROM = 260.0, 3   # парк с озером виден с третьего этажа: ниже его закрывают деревья вдоль улицы
PARK_AREA = 1500.0                # сквер во дворе парком не считается


def _boxes(blds):
    out = []
    for b in blds:
        g = b.get('geometry')
        if b['kind'] != 'residential' or not g:
            continue
        a = math.radians(b['rot'] or 0)
        for s in g['sections']:
            out.append((b['x'], b['z'], math.cos(a), math.sin(a), s['x0'], s['x1'], g['depth'] / 2, s['height'] + 1.0))
    return np.array(out)


def _hits(B, px, pz, dx, dz):
    """Расстояния до домов вдоль луча (inf — мимо)."""
    ox, oz = px - B[:, 0], pz - B[:, 1]
    c, s = B[:, 2], B[:, 3]
    lx, lz, ux, uz = ox * c - oz * s, ox * s + oz * c, dx * c - dz * s, dx * s + dz * c
    with np.errstate(divide='ignore', invalid='ignore'):
        ax, bx = (B[:, 4] - lx) / ux, (B[:, 5] - lx) / ux
        az, bz = (-B[:, 6] - lz) / uz, (B[:, 6] - lz) / uz
    t0 = np.fmax(np.fmin(ax, bx), np.fmin(az, bz))
    t1 = np.fmin(np.fmax(ax, bx), np.fmax(az, bz))
    return np.where((t1 >= t0) & (t1 > 0.05), np.maximum(t0, 0.0), np.inf)


def _lakes(env, catalog):
    out = []
    for e in env:
        if e['type'] == 'lake_park':
            w, d, a = e.get('w') or catalog['lake_park']['w'], e.get('d') or catalog['lake_park']['d'], math.radians(e['rot'] or 0)
            out.append((e['x'], e['z'], math.cos(a), math.sin(a), -w / 2, w / 2, d / 2, 0.0))
    return np.array(out).reshape(-1, 8)


def _parks(env, catalog):
    out = []
    for e in env:
        w, d = e.get('w') or catalog[e['type']]['w'], e.get('d') or catalog[e['type']]['d']
        if e['type'] == 'alley' or (e['type'] in ('park', 'sports') and w * d >= PARK_AREA):
            a = math.radians(e['rot'] or 0)
            out.append((e['x'], e['z'], math.cos(a), math.sin(a), -w / 2, w / 2, d / 2, 0.0))
    return np.array(out).reshape(-1, 8)


def building_views(b, blds_boxes, parks, mountains_deg=None, lakes=()):
    g = b.get('geometry')
    if b['kind'] != 'residential' or not g:
        return []
    a = math.radians(b['rot'] or 0)
    c, s = math.cos(a), math.sin(a)
    n = len(g['sections'])
    found = {}
    for i, sec in enumerate(g['sections']):
        xc = (sec['x0'] + sec['x1']) / 2
        sides = [('front', xc, g['depth'] / 2, 0, 1), ('back', xc, -g['depth'] / 2, 0, -1)]
        if i == 0:
            sides.append(('start', sec['x0'], 0, -1, 0))
        if i == n - 1:
            sides.append(('end', sec['x1'], 0, 1, 0))
        for side, lx, lz, nx, nz in sides:
            lx, lz = lx + nx * 0.3, lz + nz * 0.3
            px, pz = b['x'] + lx * c + lz * s, b['z'] - lx * s + lz * c
            wx, wz = nx * c + nz * s, -nx * s + nz * c
            base = math.atan2(wx, wz)

            def ray(ang):
                dx, dz = math.sin(ang), math.cos(ang)
                return (dx, dz, _hits(blds_boxes, px, pz, dx, dz))
            fan = [ray(base + math.radians(k * 10)) for k in range(-4, 5)]
            mount = []
            if mountains_deg is not None:
                for k in (-20, -10, 0, 10, 20):
                    az = math.radians(mountains_deg + k)       # азимут: север = −z, восток = +x
                    dx, dz = math.sin(az), -math.cos(az)
                    mount.append((dx, dz, _hits(blds_boxes, px, pz, dx, dz)) if dx * wx + dz * wz >= 0.34 else None)
            pk = [(np.min(_hits(parks, px, pz, r[0], r[1])) if len(parks) else np.inf) for r in fan]
            lk = [(np.min(_hits(lakes, px, pz, r[0], r[1])) if len(lakes) else np.inf) for r in fan]
            H = blds_boxes[:, 7]
            ok = {k: [] for k in KIND_ORDER}
            for f in range(1, sec['floors'] + 1):
                eye = sec['floorY'][f - 1] + EYE
                free = lambda hits, lim, tan: not np.any((hits < lim) & (H - eye > np.where(np.isfinite(hits), hits, 1e9) * tan))  # noqa: E731
                ok['mountains'].append(bool(mount) and sum(1 for r in mount if r and free(r[2], 1500, MOUNT_ELEV)) >= 3)
                ok['city'].append(f >= CITY_FROM and sum(free(r[2], 400, 0.0) for r in fan) >= 7)
                ok['lake'].append(f >= LAKE_FROM and sum(p <= LAKE_DIST and free(r[2], p, 0.0) for r, p in zip(fan, lk)) >= 4)
                ok['park'].append(f >= PARK_FROM and sum(p <= 100 and free(r[2], p, 0.0) for r, p in zip(fan, pk)) >= 5)
            for kind, l in ok.items():
                m = None                                        # самый нижний этаж, начиная с которого вид открыт на всех верхних
                for f in range(len(l), 0, -1):
                    if not l[f - 1]:
                        break
                    m = f
                if m:
                    found.setdefault((side, kind), {})[i + 1] = m
    out = []
    for side in ('front', 'back', 'start', 'end'):
        for kind in KIND_ORDER:
            secs = found.get((side, kind))
            if not secs:
                continue
            if side in ('start', 'end') or (len(secs) == n and len(set(secs.values())) == 1):
                out.append(dict(side=side, kind=kind, floorMin=next(iter(secs.values())), section=None))
            else:
                out += [dict(side=side, kind=kind, floorMin=m, section=i) for i, m in sorted(secs.items())]
    return out


def annotate(complexes, catalog):
    """Заполняет views у корпусов ЖК, стоящих вместе (один район)."""
    blds = [b for c in complexes for b in c['buildings']]
    seen, env = set(), []
    for e in (e for c in complexes for e in c['env']):
        k = (e['type'], e['x'], e['z'])
        if k not in seen:
            seen.add(k)
            env.append(e)
    B, P, LK = _boxes(blds), _parks(env, catalog), _lakes(env, catalog)
    for c in complexes:
        md = (c.get('geo') or {}).get('mountainsDeg')
        for b in c['buildings']:
            b['views'] = building_views(b, B, P, md, LK)

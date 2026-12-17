#!/usr/bin/env python3
"""Эталон солнца (контракт 1.8): положение солнца, восход и закат, инсоляция окон помещения.

Витрины (общий модуль frontend-proto/js/shared/sun.js) обязаны давать те же числа: азимут и высоту — в пределах 0,3°,
восход и закат — в пределах 2 минут, часы инсоляции — в пределах 0,25 ч (сверка по contract/sun-fixtures.json).

Алгоритм положения солнца — NOAA (Solar Calculator, Meeus): юлианский век, геометрическая долгота и аномалия,
уравнение центра, наклон эклиптики с поправкой, склонение, уравнение времени, часовой угол; высота с поправкой
на рефракцию; азимут от севера по часовой. Восход/закат — высота центра −0,833°.

Система координат сцены: x — восток, z — юг (север = −z), y — вверх; Complex.geo.northDeg — поворот сцены: на сколько
градусов по часовой (вид сверху) направление на север отклонено от −z (0 — север = −z).
Направление на солнце в сцене: (sin(az')·cos(alt), sin(alt), −cos(az')·cos(alt)), az' = азимут − northDeg.

Инсоляция помещения (часы прямого солнца в окнах за день): помещение — сумма по сторонам фасада Unit.facade;
точка окна — середина отрезка фасада на высоте середины этажа помещения, вынесенная на 0,05 м наружу; солнце
видно, если высота > 0, угол между нормалью фасада и направлением на солнце < 85° (в плане) и луч от точки окна
к солнцу не пересекает ни один корпус района (параллелепипеды по geometry: длина × глубина × высота секции,
с поворотом корпуса). Шаг — 10 минут от восхода до заката; помещение освещено в момент t, если освещено хотя бы
одно окно. Часы = число освещённых шагов × 10 мин. Класс: ≥ 3 ч — «солнечная», 1–3 ч — «частично», < 1 ч — «теневая».
"""
import math
from datetime import date, datetime, timedelta, timezone

ALMATY = dict(lat=43.238, lon=76.889, northDeg=0.0, utcOffset=5.0)  # если Complex.geo = null
STEP_MIN = 10
FACADE_MAX_DEG = 85.0
SUNNY_H, PART_H = 3.0, 1.0


def _jc(dt_utc: datetime) -> float:
    jd = dt_utc.timestamp() / 86400.0 + 2440587.5
    return (jd - 2451545.0) / 36525.0


def _solar(t: float):
    """Склонение (°) и уравнение времени (мин) для юлианского века t."""
    l0 = (280.46646 + t * (36000.76983 + 0.0003032 * t)) % 360.0
    m = 357.52911 + t * (35999.05029 - 0.0001537 * t)
    e = 0.016708634 - t * (0.000042037 + 0.0000001267 * t)
    mr = math.radians(m)
    c = (math.sin(mr) * (1.914602 - t * (0.004817 + 0.000014 * t)) + math.sin(2 * mr) * (0.019993 - 0.000101 * t)
         + math.sin(3 * mr) * 0.000289)
    true_long = l0 + c
    omega = 125.04 - 1934.136 * t
    app_long = true_long - 0.00569 - 0.00478 * math.sin(math.radians(omega))
    eps0 = 23.0 + (26.0 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60.0) / 60.0
    eps = eps0 + 0.00256 * math.cos(math.radians(omega))
    decl = math.degrees(math.asin(math.sin(math.radians(eps)) * math.sin(math.radians(app_long))))
    y = math.tan(math.radians(eps / 2)) ** 2
    l0r = math.radians(l0)
    eot = 4 * math.degrees(y * math.sin(2 * l0r) - 2 * e * math.sin(mr) + 4 * e * y * math.sin(mr) * math.cos(2 * l0r)
                           - 0.5 * y * y * math.sin(4 * l0r) - 1.25 * e * e * math.sin(2 * mr))
    return decl, eot


def _refraction(h: float) -> float:
    """Поправка на рефракцию (°) по NOAA для истинной высоты h (°)."""
    if h > 85.0:
        return 0.0
    te = math.tan(math.radians(h))
    if h > 5.0:
        r = 58.1 / te - 0.07 / te ** 3 + 0.000086 / te ** 5
    elif h > -0.575:
        r = 1735.0 + h * (-518.2 + h * (103.4 + h * (-12.79 + h * 0.711)))
    else:
        r = -20.774 / te
    return r / 3600.0


def position(lat: float, lon: float, when_local: datetime, utc_offset: float):
    """Азимут (° от севера по часовой) и высота (° с рефракцией) солнца для местного времени when_local (без tz)."""
    dt_utc = (when_local - timedelta(hours=utc_offset)).replace(tzinfo=timezone.utc)
    decl, eot = _solar(_jc(dt_utc))
    minutes = when_local.hour * 60 + when_local.minute + when_local.second / 60.0
    tst = (minutes + eot + 4 * lon - 60 * utc_offset) % 1440.0
    ha = tst / 4 - 180.0
    latr, dr, har = math.radians(lat), math.radians(decl), math.radians(ha)
    cz = max(-1.0, min(1.0, math.sin(latr) * math.sin(dr) + math.cos(latr) * math.cos(dr) * math.cos(har)))
    zen = math.degrees(math.acos(cz))
    alt = 90.0 - zen
    alt += _refraction(alt)
    sz = math.sin(math.radians(zen))
    if abs(sz) < 1e-9:
        az = 180.0
    else:
        ca = (math.sin(latr) * cz - math.sin(dr)) / (math.cos(latr) * sz)
        ca = max(-1.0, min(1.0, ca))
        az = math.degrees(math.acos(ca))
        az = (az + 180.0) % 360.0 if ha > 0 else (540.0 - az) % 360.0
    return az, alt


def sun_times(lat: float, lon: float, day: date, utc_offset: float):
    """Восход и закат (местное время, datetime) — высота центра солнца −0,833°; итерация от полудня."""
    def at(minutes):
        return datetime(day.year, day.month, day.day) + timedelta(minutes=minutes)
    out = []
    for sign in (-1, 1):
        m = 720.0
        for _ in range(6):
            dt_utc = (at(m) - timedelta(hours=utc_offset)).replace(tzinfo=timezone.utc)
            decl, eot = _solar(_jc(dt_utc))
            latr, dr = math.radians(lat), math.radians(decl)
            cosh = (math.cos(math.radians(90.833)) - math.sin(latr) * math.sin(dr)) / (math.cos(latr) * math.cos(dr))
            if cosh > 1 or cosh < -1:
                return None, None  # полярная ночь/день — для Казахстана не бывает
            ha = math.degrees(math.acos(cosh))
            noon = 720 - 4 * lon - eot + 60 * utc_offset
            m = noon + sign * 4 * ha
        out.append(at(m))
    return out[0], out[1]


def scene_dir(az: float, alt: float, north_deg: float = 0.0):
    a, h = math.radians(az - north_deg), math.radians(alt)
    return (math.sin(a) * math.cos(h), math.sin(h), -math.cos(a) * math.cos(h))


# --- инсоляция -----------------------------------------------------------------------------------------------
def _rot(x, z, deg):
    r = math.radians(deg)
    return x * math.cos(r) + z * math.sin(r), -x * math.sin(r) + z * math.cos(r)


def building_boxes(buildings):
    """Препятствия: по секции — (центр x, z, поворот, полудлина, полуглубина, высота)."""
    out = []
    for b in buildings:
        g = b.get('geometry') or {}
        if b.get('kind') != 'residential' or not g.get('sections'):
            continue
        hd = g['depth'] / 2
        for s in g['sections']:
            cxl = (s['x0'] + s['x1']) / 2
            dx, dz = _rot(cxl, 0.0, b['rot'])
            out.append((b['x'] + dx, b['z'] + dz, b['rot'], (s['x1'] - s['x0']) / 2, hd, s['height']))
    return out


def _hit(p, d, box):
    """Луч p + t·d (t > 0) пересекает параллелепипед? (метод плит в локальной системе корпуса)."""
    cx, cz, rot, hl, hd, h = box
    lx, lz = _rot(p[0] - cx, p[2] - cz, -rot)
    dx, dz = _rot(d[0], d[2], -rot)
    t0, t1 = 1e-6, 1e9
    for o, v, lo, hi in ((lx, dx, -hl, hl), (p[1], d[1], 0.0, h), (lz, dz, -hd, hd)):
        if abs(v) < 1e-12:
            if o < lo or o > hi:
                return False
            continue
        a, b = (lo - o) / v, (hi - o) / v
        if a > b:
            a, b = b, a
        t0, t1 = max(t0, a), min(t1, b)
        if t0 > t1:
            return False
    return True


def unit_windows(unit, building):
    """Точки окон помещения в мире и нормали фасада (в плане) — по Unit.facade."""
    g = building['geometry']
    hd = g['depth'] / 2
    sec = g['sections'][unit['section'] - 1]
    fy = sec.get('floorY')
    if fy:
        y0, y1 = fy[unit['floor'] - 1], fy[unit['floor']]
    else:
        gh, fh = g['groundFloorHeight'], g['floorHeight']
        y0 = 0.0 if unit['floor'] == 1 else gh + (unit['floor'] - 2) * fh
        y1 = y0 + (gh if unit['floor'] == 1 else fh)
    y = (y0 + y1) / 2
    out = []
    for f in unit.get('facade') or []:
        mid = (f['from'] + f['to']) / 2
        if f['side'] == 'front':
            lx, lz, nx, nz = mid, hd + 0.05, 0.0, 1.0
        elif f['side'] == 'back':
            lx, lz, nx, nz = mid, -hd - 0.05, 0.0, -1.0
        elif f['side'] == 'start':
            lx, lz, nx, nz = g['sections'][0]['x0'] - 0.05, mid, -1.0, 0.0
        else:
            lx, lz, nx, nz = g['sections'][-1]['x1'] + 0.05, mid, 1.0, 0.0
        wx, wz = _rot(lx, lz, building['rot'])
        nnx, nnz = _rot(nx, nz, building['rot'])
        out.append(((building['x'] + wx, y, building['z'] + wz), (nnx, nnz)))
    return out


def insolation(unit, building, boxes, geo, day: date):
    """Часы прямого солнца в окнах помещения за день (шаг 10 мин)."""
    lat, lon, nd, off = geo['lat'], geo['lon'], geo.get('northDeg') or 0.0, geo['utcOffset']
    rise, sset = sun_times(lat, lon, day, off)
    wins = unit_windows(unit, building)
    if not wins:
        return 0.0
    lit, t = 0, rise
    cosmax = math.cos(math.radians(FACADE_MAX_DEG))
    while t <= sset:
        az, alt = position(lat, lon, t, off)
        if alt > 0:
            d = scene_dir(az, alt, nd)
            hz = math.hypot(d[0], d[2]) or 1e-9
            for p, n in wins:
                if (d[0] * n[0] + d[2] * n[1]) / hz < cosmax:
                    continue
                if not any(_hit(p, d, bx) for bx in boxes):
                    lit += 1
                    break
        t += timedelta(minutes=STEP_MIN)
    return lit * STEP_MIN / 60.0


def klass(hours: float) -> str:
    return 'sunny' if hours >= SUNNY_H else ('partial' if hours >= PART_H else 'shade')

"""Положение солнца для рендера (копия алгоритма contract/tools/sun.py, контракт 1.8): NOAA, азимут от севера по часовой,
высота с рефракцией; направление на солнце в сцене three.js (x — восток, z — юг, y — вверх; север = −z, поворот northDeg).
Сервис рендера не зависит от каталога contract/, поэтому модуль самостоятельный."""
import math
from datetime import date, datetime, timedelta, timezone

ALMATY = dict(lat=43.238, lon=76.889, northDeg=0.0, utcOffset=5.0)  # если Complex.geo = null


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




def sun_for(geo: dict | None, day: str, hhmm: str) -> dict:
    """Солнце на дату и местное время для сцены: азимут, высота, направление на солнце в сцене и поправка по высоте."""
    g = {**ALMATY, **{k: v for k, v in (geo or {}).items() if v is not None}}
    y, mo, d = (int(x) for x in day[:10].split('-'))
    hh, mm = (int(x) for x in hhmm.split(':')[:2])
    az, alt = position(g['lat'], g['lon'], datetime(y, mo, d, hh, mm), g['utcOffset'])
    return {'date': day[:10], 'time': f'{hh:02d}:{mm:02d}', 'azimuth': az, 'altitude': alt,
            'dir': list(scene_dir(az, alt, g['northDeg'])), 'northDeg': g['northDeg']}

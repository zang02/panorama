#!/usr/bin/env python3
"""Район Arena City (контракт 1.7) → contract/seed/showcase.json (вместе с «Авророй»).

Четыре ЖК по описаниям заказчика: Park (бизнес), Balance (комфорт+), Sport (комфорт lite), Life (бизнес, 7–12 этажей).
Все четыре стоят в одном районе (Complex.district = 'arena-city', общая система координат) сеткой 2 × 2:

        Park    | улица |  Balance          север = −z
     -----------+-------+-----------        между рядами — прогулочная аллея (promenade, 24 м)
        Life    | улица |  Sport            между столбцами — малая улица (lane, 20 м между фасадами)

Каждый ЖК — замкнутый квадрат: очереди (корпуса A, B, C, …) стоят вплотную по периметру двора, северный и южный ряды
идут на всю ширину квадрата, западный и восточный — между ними. На стороне улицы в квадрате оставлен проезд с воротами
и КПП (пожарный и служебный въезд); двор без машин, пожарный проезд кольцом. Коммерция первого этажа: первая линия — на
улицы района, вторая — во двор. Подземный паркинг одноуровневый под всем кварталом, с кладовыми; рампа выходит на внешнюю
улицу района. У Arena City Sport паркинга нет. Очереди называются «<ЖК> A», «<ЖК> B», … по часовой стрелке от северо-западного угла.

Составы очередей подобраны так, чтобы квадрат замыкался, а число квартир совпало с заданием (274 / 274 / 274 / 339).
Квартиры — эталон layouts.py, паркинг — parking.py, отделки — finishes.py (треть квартир — чистовые).

    python3 contract/tools/make_arena.py
"""
import json
import math
import pathlib
import string
import sys

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import layouts as L  # noqa: E402
import parking as PK  # noqa: E402
import finishes as FIN  # noqa: E402
import make_demo as D  # noqa: E402

R = HERE.parent
lays = L.load_layouts()
rules = D.rules
CATALOG = json.loads((R / 'env-catalog.json').read_text(encoding='utf-8'))['types']

DISTRICT = 'arena-city'
LEN = {4: 21.6, 5: 26.4, 6: 30.0}
DEPTH = 16.2
LANE = 20.0       # малая улица между столбцами (между фасадами)
PROM = 24.0       # прогулочная аллея между рядами
GATE = 8.0        # створ ворот
RING_IN = 5.0     # пожарный проезд: расстояние от внутреннего фасада
DRV = 4.2         # ширина проезда
ROAD_PAD = 17.5   # от фасадов до края внешней улицы (газон 12 + тротуар 3 + обочина 2,5)
RAMP_PAD = 3.0    # от конца рампы до края внешней улицы
STORAGE_BAYS = 18  # блоков под кладовые: весь первый и весь последний ряд (контракт 1.7)

# Стороны квадрата: N и S — на всю ширину (углы), W — полная сторона между ними, G — сторона ворот (к улице района),
# у неё проезд шириной gap в конце, ближнем к центру района. Элемент: (k квартир на этаже, этажность секций, цвет, материал 1 этажа).
CONFIGS = [
    dict(id='cx_arena_park', name='ЖК «Arena City Park»', short='Arena City Park', cls='biz', cell='NW', parking=True, material='acp',
         N=[(6, (6, 6, 6), 0xD7D8D4, 'clinker')], S=[(6, (6, 6, 6), 0xCFD0CB, 'clinker')],
         W=[(6, (6, 5), 0xC4C6C1, 'clinker')], G=[(4, (6,), 0xD7D8D4, 'clinker'), (5, (5,), 0xC9CBC6, 'clinker')],
         amen=[('amphitheater', 'Амфитеатр', -9.6, -12.8, None, None), ('playground', 'Детская площадка', 10.6, -13.8, 18, 14),
               ('park', 'Сквер во дворе', 0.0, 11.8, 39, 18), ('installation', 'Арт-объект «Парк»', 0.0, -1.0, None, None)],
         ev=2),
    dict(id='cx_arena_balance', name='ЖК «Arena City Balance»', short='Arena City Balance', cls='plus', cell='NE', parking=True, material='acp',
         N=[(6, (6, 6, 5), 0xCDD2D9, 'granite')], S=[(6, (6, 6, 6), 0xC3C9D1, 'granite')],
         W=[(6, (6, 6), 0xBFC6CF, 'granite')], G=[(4, (6,), 0xDADDE2, 'granite'), (5, (5,), 0xCDD2D9, 'granite')],
         amen=[('playground', 'Детская площадка 1', -10.6, -13.8, 18, 14), ('playground', 'Детская площадка 2', 10.6, -13.8, 18, 14),
               ('park', 'Сквер во дворе', -9.6, 12.8, 20, 16), ('installation', 'Инсталляция «Баланс»', 8.0, 4.0, None, None),
               ('installation', 'Инсталляция «Круг»', 15.0, 14.0, None, None), ('installation', 'Инсталляция «Волна»', 4.0, 16.0, None, None)]),
    dict(id='cx_arena_sport', name='ЖК «Arena City Sport»', short='Arena City Sport', cls='lite', cell='SE', parking=False, material='plaster',
         N=[(6, (6, 6, 6), 0xE6DAC4, 'clinker')], S=[(6, (6,), 0xD8C9AE, 'clinker'), (6, (6, 6), 0xE6DAC4, 'clinker')],
         W=[(5, (6,), 0xDCCFB6, 'clinker'), (6, (5,), 0xD3C4A8, 'clinker')], G=[(4, (6,), 0xD8C9AE, 'clinker'), (5, (6,), 0xE6DAC4, 'clinker')],
         amen=[('sports', 'Спортплощадка', -7.6, -11.5, 24, 15), ('sports', 'Воркаут-зона', 12.0, -13.0, 15, 12),
               ('playground', 'Детская площадка', -10.6, 11.0, 18, 14), ('park', 'Сквер во дворе', 10.1, 11.0, 19, 16)]),
    dict(id='cx_arena_life', name='ЖК «Arena City Life»', short='Arena City Life', cls='biz', cell='SW', parking=True, material='acp',
         N=[(5, (11, 7, 7), 0xCFCBC2, 'stone')], S=[(5, (8, 7, 7), 0xC6C1B7, 'clinker')],
         W=[(4, (12,), 0xB9B4A9, 'stone'), (4, (10,), 0xBDB8AD, 'clinker')], G=[(6, (10,), 0xCFCBC2, 'stone')],
         amen=[('lounge', 'Зона отдыха', -7.2, -7.4, None, None), ('bbq', 'Барбекю-зона', 9.2, -8.4, None, None),
               ('playground', 'Детская площадка', -7.2, 7.4, 14, 10), ('installation', 'Арт-объект', 9.0, 8.0, None, None)]),
]


def side_len(lst):
    return round(sum(LEN[k] * len(sf) for k, sf, *_ in lst), 2)


def block(cfg):
    """Квадрат ЖК в локальных координатах (центр двора — 0, 0; сторона ворот — восточная, +x).
    Возвращает размеры и список корпусов {k, sf, color, gmat, x, z, rot}."""
    Wo = side_len(cfg['N'])
    assert abs(Wo - side_len(cfg['S'])) < 0.01, cfg['id']
    Di = side_len(cfg['W'])
    Do = round(Di + 2 * DEPTH, 2)
    gap = round(Di - side_len(cfg['G']), 2)
    assert 8.0 <= gap <= 16.0, (cfg['id'], gap)
    top = cfg['cell'][0] == 'N'  # верхний ряд района: центр района к югу (+z)
    out = []
    for row, z, rot in (('N', -(Do / 2 - DEPTH / 2), 180.0), ('S', Do / 2 - DEPTH / 2, 0.0)):
        x = -Wo / 2
        for k, sf, col, gm in cfg[row]:
            ln = LEN[k] * len(sf)
            out.append(dict(k=k, sf=sf, color=col, gmat=gm, x=x + ln / 2, z=z, rot=rot))
            x += ln
    z = -Di / 2
    for k, sf, col, gm in cfg['W']:
        ln = LEN[k] * len(sf)
        out.append(dict(k=k, sf=sf, color=col, gmat=gm, x=-(Wo / 2 - DEPTH / 2), z=z + ln / 2, rot=-90.0))
        z += ln
    # сторона ворот: корпуса от дальнего от центра района конца, проезд — в ближнем
    lst = cfg['G'] if top else list(reversed(cfg['G']))
    z = -Di / 2 if top else -Di / 2 + gap
    for k, sf, col, gm in lst:
        ln = LEN[k] * len(sf)
        out.append(dict(k=k, sf=sf, color=col, gmat=gm, x=Wo / 2 - DEPTH / 2, z=z + ln / 2, rot=90.0))
        z += ln
    gz = Di / 2 - gap / 2 if top else -Di / 2 + gap / 2
    return dict(Wo=Wo, Do=Do, Di=Di, gap=gap, gz=gz, top=top, buildings=out)


def placement(cfg, blk):
    """Смещение квадрата в районе и зеркалирование: правый столбец зеркален (ворота смотрят на улицу, на запад)."""
    mirror = cfg['cell'][1] == 'E'
    sx = 1 if mirror else -1
    ox = sx * (LANE / 2 + blk['Wo'] / 2)
    oz = (-1 if blk['top'] else 1) * (PROM / 2 + blk['Do'] / 2)
    return mirror, round(ox, 2), round(oz, 2)


def to_world(x, z, rot, mirror, ox, oz):
    if mirror:
        x, rot = -x, -rot
    rot = 180.0 if rot in (180.0, -180.0) else rot
    return round(x + ox, 2), round(z + oz, 2), rot


def letter_order(blds, cx, cz):
    """Порядок очередей: по часовой стрелке (вид сверху, север = −z) от северо-западного угла."""
    def key(b):
        th = math.degrees(math.atan2(b['x'] - cx, -(b['z'] - cz)))  # 0 — север, по часовой
        return (th + 45.0) % 360.0
    return sorted(blds, key=key)


def env_item(id_, t, name, x, z, rot=0.0, w=None, d=None):
    return dict(id=id_, type=t, name=name, x=round(x, 2), z=round(z, 2), rot=rot, w=w, d=d, floors=None, model=None)


def court_env(cfg, blk, mirror, ox, oz):
    """Двор и ворота квадрата (локально, затем в мир)."""
    Wo, Do, gap, gz = blk['Wo'], blk['Do'], blk['gap'], blk['gz']
    hx, hz = Wo / 2 - DEPTH, Do / 2 - DEPTH          # полуразмеры двора по внутренним фасадам
    rx, rz = hx - RING_IN - DRV / 2, hz - RING_IN - DRV / 2   # ось кольца пожарного проезда
    loc = [
        ('e_court', 'courtyard', 'Двор без машин', 0, 0, 0.0, None, None),
        ('e_ring_n', 'driveway', 'Пожарный проезд (север)', 0, -rz, 0.0, round(2 * rx + DRV, 2), DRV),
        ('e_ring_s', 'driveway', 'Пожарный проезд (юг)', 0, rz, 0.0, round(2 * rx + DRV, 2), DRV),
        ('e_ring_w', 'driveway', 'Пожарный проезд (запад)', -rx, 0, 90.0, round(2 * rz - DRV, 2), DRV),
        ('e_ring_e', 'driveway', 'Пожарный проезд (восток)', rx, 0, 90.0, round(2 * rz - DRV, 2), DRV),
        ('e_drv_in', 'driveway', 'Въезд во двор', (Wo / 2 + rx - DRV / 2) / 2, gz, 0.0, round(Wo / 2 - rx + DRV / 2, 2), DRV),
        ('e_gate', 'gate', 'Ворота и калитка', Wo / 2, gz, 90.0, GATE, 0.6),
    ]
    side = (gap - GATE) / 2
    if side > 0.2:
        loc += [('e_fence_1', 'fence', 'Ограждение у ворот', Wo / 2, gz - GATE / 2 - side / 2, 90.0, round(side, 2), 0.4),
                ('e_fence_2', 'fence', 'Ограждение у ворот', Wo / 2, gz + GATE / 2 + side / 2, 90.0, round(side, 2), 0.4)]
    # КПП — во дворе у выхода из проезда, со стороны корпуса
    gsign = 1 if blk['top'] else -1
    loc.append(('e_guard', 'guard', 'КПП', hx - 2.0, gz - gsign * (gap / 2 + 2.5), 0.0, None, None))
    for i, (t, name, x, z, w, d) in enumerate(cfg['amen']):
        loc.append((f'e_{t}_{i + 1}', t, name, x, z, 0.0, w, d))
    out = []
    for id_, t, name, x, z, rot, w, d in loc:
        wx, wz, wr = to_world(x, z, rot, mirror, ox, oz)
        out.append(env_item(id_, t, name, wx, wz, wr, w, d))
    return out


def ev_env(cfg, blk, mirror, ox, oz):
    """Электрозарядные станции — снаружи квартала, на газоне вдоль внешнего (северного) фасада у угла со стороны улицы."""
    n = cfg.get('ev') or 0
    if not n:
        return []
    Wo, Do = blk['Wo'], blk['Do']
    out = []
    zc = -Do / 2 - 2.5 - 1.0 - CATALOG['ev_charger']['d'] / 2     # отмостка 2,5 + отступ 1 м
    for i in range(n):
        x = Wo / 2 - 12.0 - i * (CATALOG['ev_charger']['w'] + 1.5)
        wx, wz, wr = to_world(x, zc, 0.0, mirror, ox, oz)
        out.append(env_item(f'e_ev_{i + 1}', 'ev_charger', f'Электрозарядная станция {i + 1}', wx, wz, wr))
    # заезд к станциям с внешней улицы
    x = Wo / 2 - 12.0 - (n - 1) * (CATALOG['ev_charger']['w'] + 1.5) / 2
    z0, z1 = -Do / 2 - 3.5 - CATALOG['ev_charger']['d'], -Do / 2 - ROAD_PAD
    wx, wz, wr = to_world(x, (z0 + z1) / 2, 90.0, mirror, ox, oz)
    out.append(env_item('e_ev_drv', 'driveway', 'Заезд к зарядным станциям', wx, wz, wr, round(z0 - z1, 2), 6.0))
    return out


def complex_for(cfg):
    blk = block(cfg)
    mirror, ox, oz = placement(cfg, blk)
    raw = []
    for b in blk['buildings']:
        x, z, rot = to_world(b['x'], b['z'], b['rot'], mirror, ox, oz)
        raw.append(dict(b, x=x, z=z, rot=rot))
    slug = cfg['id'][3:]
    buildings = []
    for i, b in enumerate(letter_order(raw, ox, oz)):
        let = string.ascii_uppercase[i]
        sf = list(b['sf'])
        bd = dict(id=f'b_{slug}_{let.lower()}', name=f"{cfg['short']} {let}", code=let, kind='residential', frame='slab',
                  material=cfg['material'], color=b['color'], groundMaterial=b['gmat'], layout=f"arena-{cfg['cls']}-{b['k']}",
                  sections=len(sf), sectionFloors=sf, floors=max(sf), x=b['x'], z=b['z'], rot=b['rot'],
                  finishes=['whitebox', 'turnkey'], finishMix=round(1 / 3, 4),
                  ptype=None, model=None, w=None, d=None, rampSide=None, rampAt=None, storageBays=None)
        bd['perFloor'] = L.per_floor(bd, lays)
        bd['geometry'] = L.building_geometry(bd, lays)
        buildings.append(bd)
    units = []
    for b in buildings:
        for u in L.generate_units(b, lays):
            u.update(id=f"u_{b['id'][2:]}_{u['number'].split('-', 1)[1].lower()}", buildingId=b['id'], status=D.status(f"{cfg['id']}{u['number']}"))
            u.update(spotType=None, nearLift=None)
            FIN.annotate(u, b, rules)
            units.append(u)
    park = None
    if cfg['parking']:
        side = 'end' if mirror else 'start'   # рампа — на внешнюю сторону района
        at = (-1 if blk['top'] else 1) * (blk['Do'] / 2 - 22.0)  # ближе к внешнему углу
        park = dict(id=f'b_{slug}_p', name='Подземный паркинг', code='P', kind='parking', frame='slab', material='concrete', color=None,
                    groundMaterial=None, floors=1, perFloor=0, x=ox, z=oz, rot=0.0, ptype='underground', layout=None, sections=1,
                    sectionFloors=None, w=blk['Wo'], d=blk['Do'], rampSide=side, rampAt=round(at, 2), finishes=[], finishMix=None,
                    storageBays=STORAGE_BAYS, model=None)
        park['perFloor'] = PK.per_floor(park, buildings, lays)
        park['geometry'] = PK.parking_geometry(park, buildings, lays)
        for u in PK.generate_parking_units(park, buildings, lays):
            u.update(id=f"u_{slug}_p_{u['number'].lower().replace('-', '_')}", buildingId=park['id'], status=D.status(f"{cfg['id']}{u['number']}"))
            FIN.annotate(u, park, rules)
            units.append(u)
    env = court_env(cfg, blk, mirror, ox, oz) + ev_env(cfg, blk, mirror, ox, oz)
    return dict(id=cfg['id'], name=cfg['name'], district=DISTRICT, buildings=buildings + ([park] if park else []), units=units, env=env), blk


def ramp_world(park):
    """Прямоугольник наружной рампы паркинга в мире (minx, maxx, minz, maxz)."""
    r = park['geometry']['ramp']
    pts = [PK._rot(x, z, park['rot']) for x in (r['x0'], r['x1']) for z in (r['z0'], r['z1'])]
    xs = [p[0] + park['x'] for p in pts]
    zs = [p[1] + park['z'] for p in pts]
    return min(xs), max(xs), min(zs), max(zs)


def district_env(cxs):
    """Общие объекты района: улица между столбцами, прогулочная аллея между рядами, городская инфраструктура вокруг.
    Копия у каждого ЖК района (одинаковые id, координаты и размеры): витрины рисуют их один раз."""
    fx0 = fz0 = 1e9
    fx1 = fz1 = -1e9
    rx0, rx1 = 1e9, -1e9
    for c in cxs:
        for b in c['buildings']:
            if b['kind'] == 'parking':
                a, bb, _, _ = ramp_world(b)
                rx0, rx1 = min(rx0, a), max(rx1, bb)
                continue
            g = b['geometry']
            hw, hd = g['length'] / 2, g['depth'] / 2
            if int(b['rot']) % 180:
                hw, hd = hd, hw
            fx0, fx1 = min(fx0, b['x'] - hw), max(fx1, b['x'] + hw)
            fz0, fz1 = min(fz0, b['z'] - hd), max(fz1, b['z'] + hd)
    # внутренние края внешних улиц: от фасадов ROAD_PAD, от концов рамп RAMP_PAD (то же правило — у витрин)
    W = min(fx0 - ROAD_PAD, rx0 - RAMP_PAD)
    E = max(fx1 + ROAD_PAD, rx1 + RAMP_PAD)
    N, S = fz0 - ROAD_PAD, fz1 + ROAD_PAD
    env = [
        env_item('e_lane', 'lane', 'Улица Arena City', 0.0, (N + S) / 2, 90.0, round(S - N, 2), LANE),
        env_item('e_prom', 'promenade', 'Прогулочная аллея Arena City', (W + E) / 2, 0.0, 0.0, round(E - W, 2), PROM),
        env_item('e_alley', 'alley', 'Аллея Достык', 0.0, N - 10 - 14, 0.0),
        env_item('e_stop', 'stop', 'Остановка «Arena City»', 32.0, N - 10 - 3.0, 0.0),
        env_item('e_shop', 'shop', 'Супермаркет', 95.0, N - 10 - 26 - 15, 0.0),
        env_item('e_kinder', 'kindergarten', 'Детский сад «Балапан»', -95.0, N - 10 - 34 - 40, 0.0),
        env_item('e_clinic', 'clinic', 'Поликлиника № 12', W - 10 - 12 - 9, 40.0, -90.0),
        env_item('e_hosp', 'hospital', 'Городская больница', E + 10 + 12 + 9, -30.0, 90.0),
        env_item('e_school', 'school', 'Школа-лицей № 7', 0.0, S + 10 + 14 + 87.5, 180.0),
    ]
    bounds = dict(facade=[fx0, fx1, fz0, fz1], roads=[W, E, N, S])
    return env, bounds


def main():
    from collections import Counter
    cxs, blks = [], []
    for cfg in CONFIGS:
        c, blk = complex_for(cfg)
        cxs.append(c)
        blks.append(blk)
    shared, bounds = district_env(cxs)
    for c in cxs:
        c['env'] = c['env'] + [dict(e) for e in shared]
    for c, blk in zip(cxs, blks):
        apts = [u for u in c['units'] if u['category'] == 'apartment']
        fin = Counter(next(iter(u['finishPrices'])) for u in apts)
        res = [b for b in c['buildings'] if b['kind'] == 'residential']
        print(c['name'], f"квадрат {blk['Wo']}×{blk['Do']} м, проезд {blk['gap']} м;", 'очереди', ' '.join(f"{b['code']}({'/'.join(map(str, b['sectionFloors']))})" for b in res),
              '| квартир', len(apts), dict(fin), 'коммерция', sum(u['category'] == 'commercial' for u in c['units']),
              'мест', sum(u['category'] == 'parking' for u in c['units']), 'кладовых', sum(u['category'] == 'storage' for u in c['units']))
    print('район: фасады', [round(v, 1) for v in bounds['facade']], 'улицы', [round(v, 1) for v in bounds['roads']])
    demo = json.loads((R / 'seed' / 'demo-project.json').read_text(encoding='utf-8'))
    out = {'v': 3, 'complexes': demo['complexes'] + cxs}
    (R / 'seed' / 'showcase.json').write_text(json.dumps(out, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()

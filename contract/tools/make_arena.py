#!/usr/bin/env python3
"""Район Arena City (контракт 1.7) → contract/seed/showcase.json (вместе с «Авророй»).

Четыре ЖК по описаниям заказчика: Park (бизнес, 5 очередей), Balance (комфорт+, 5), Sport (комфорт lite, 7),
Life (бизнес, 7–12 этажей, 5). Все в одном районе (Complex.district = 'arena-city', общая система координат):

          Park (3 × 2 клетки)   | улица |  Balance (3 × 2)          север = −z
     ===================== бульвар Arena City =====================
          Life (3 × 2)          | улица |  Sport (4 × 2)

Очередь = отдельный замкнутый квадрат (Building.phase = 'A', 'B', …): корпуса стоят вплотную по периметру своего двора,
северный и южный ряды — на всю ширину квадрата, западный и восточный — между ними. Квартир в очереди: 274 (у Life 339).
Внутри ЖК квадраты стоят сеткой: между столбцами — малые улицы (lane, 20 м между фасадами), между рядами —
прогулочная аллея ЖК (promenade, 24 м); одна клетка сетки — сквер или спортивный парк ЖК. Двор без машин; в квадрате
один проезд (на сторону улицы) с воротами: в нём рампа подземного паркинга очереди (одноуровневый, с кладовыми; рампа
начинается во дворе и выходит к воротам на линии фасада) и пешеходная калитка. У Arena City Sport паркингов нет.
Электрозарядные станции — снаружи у северных фасадов первого ряда Arena City Park, с заездом с внешней улицы.

Названия: очередь — «<ЖК> A» (метка над квадратом), корпус — «<ЖК> A, корпус 1», код «A1», помещение «A1-306»;
паркинг очереди — код «PA», места «PA1-001», кладовые «PA1-К01».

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
import terraces as TER  # noqa: E402
import make_demo as D  # noqa: E402
import market as MKT  # noqa: E402
import sections as SEC  # noqa: E402
import views as VW  # noqa: E402

NO_MARKET = dict(kitchen=None, line=None, views=[], liquid=False)  # v1.12: паркинг и кладовые

R = HERE.parent
lays = L.load_layouts()
rules = D.rules
CATALOG = json.loads((R / 'env-catalog.json').read_text(encoding='utf-8'))['types']

DISTRICT = 'arena-city'
# v1.15: свободное поле у улицы Бауыржана Момышулы, 0,9 км севернее «Алматы Арены» (Алатауский район); размещение условное: генплана с адресами нет
GEO = dict(lat=43.2738, lon=76.82225, northDeg=0.0, utcOffset=5.0, mountainsDeg=180.0)
LEN = {4: 21.6, 5: 26.4, 6: 30.0}
DEPTH = 16.2
LANE = 20.0       # малая улица между столбцами квадратов (между фасадами)
PROM = 24.0       # прогулочная аллея ЖК между рядами
BLVD = 32.0       # бульвар района между северной и южной половинами
ROAD_PAD = 17.5   # от фасадов до края внешней улицы (газон 12 + тротуар 3 + обочина 2,5) — как у витрин
STORAGE_BAYS = 18  # блоков под кладовые: первый и последний ряд паркинга
RAMP_LEN = round((PK.COVER + PK.LEVEL_H) / PK.RAMP_SLOPE + PK.RAMP_EASE, 2)  # 28,6 м — как в parking.py

# Составы квадрата: N и S — на всю ширину, W — полная сторона, G — сторона проезда (к улице);
# элемент — (k квартир на этаже, этажность секций). Каждый состав даёт 274 квартиры на этажах 2+ (Life — 339), с v1.11 плюс 27–28 (Life 19) дворовых на первом.
PARK_A = dict(N=[(6, (6, 6, 6))], S=[(6, (6, 6, 6))], W=[(6, (6, 5))], G=[(4, (6,)), (5, (5,))])
PARK_B = dict(N=[(6, (6, 6, 5))], S=[(6, (6, 6, 6))], W=[(6, (6, 6))], G=[(4, (6,)), (5, (5,))])
SPORT_A = dict(N=[(6, (6, 6, 6))], S=[(6, (6,)), (6, (6, 6))], W=[(5, (6,)), (6, (5,))], G=[(4, (6,)), (5, (6,))])
SPORT_B = dict(N=[(6, (6, 6, 6))], S=[(6, (6,)), (6, (6, 5))], W=[(5, (6,)), (6, (6,))], G=[(4, (6,)), (5, (6,))])
LIFE_A = dict(N=[(5, (11, 7, 7))], S=[(5, (8, 7, 7))], W=[(4, (12,)), (4, (10,))], G=[(6, (10,))])
LIFE_B = dict(N=[(5, (9, 7, 7))], S=[(5, (8, 7, 7))], W=[(4, (12,)), (4, (11,))], G=[(6, (11,))])

CONFIGS = [
    dict(id='cx_arena_park', name='ЖК «Arena City Park»', short='Arena City Park', cls='biz', material='acp', ground=['clinker'],
         colors=[0xD7D8D4, 0xCFD0CB, 0xC4C6C1, 0xC9CBC6], variants=[PARK_A, PARK_B], quarter='NW', cols=3, rows=2, empty=(1, 1),
         empty_obj=('park', 'Сквер Arena City Park'), parking=dict(ew=10, ez=10, bays=18), guest=['E'], ev=True,
         amen=[('amphitheater', 'Амфитеатр', -9.6, -12.8, None, None), ('playground', 'Детская площадка', 8.0, -12.8, 15, 14),
               ('lounge', 'Зелёная зона', -1.5, 10.5, 34, 16), ('installation', 'Арт-объект', 0.0, -1.0, None, None)]),
    dict(id='cx_arena_balance', name='ЖК «Arena City Balance»', short='Arena City Balance', cls='plus', material='acp', ground=['granite'],
         colors=[0xCDD2D9, 0xC3C9D1, 0xDADDE2, 0xBFC6CF], variants=[PARK_B, PARK_A], quarter='NE', cols=3, rows=2, empty=(1, 1),
         empty_obj=('park', 'Детский парк Arena City Balance'), parking=dict(ew=0, ez=0, bays=18), guest=['E'], ev=False,
         amen=[('playground', 'Детская площадка', -10.6, -13.8, 18, 14), ('playground', 'Игровая площадка', 8.0, -13.3, 15, 13),
               ('lounge', 'Зелёная зона', -9.6, 12.8, 20, 16), ('installation', 'Инсталляция «Баланс»', 8.0, 4.0, None, None),
               ('installation', 'Инсталляция «Круг»', 15.0, 14.0, None, None), ('installation', 'Инсталляция «Волна»', 4.0, 16.0, None, None)]),
    dict(id='cx_arena_life', name='ЖК «Arena City Life»', short='Arena City Life', cls='biz', material='acp', ground=['stone', 'clinker'],
         colors=[0xCFCBC2, 0xC6C1B7, 0xB9B4A9, 0xBDB8AD], variants=[LIFE_A, LIFE_B], quarter='SW', cols=3, rows=2, empty=(1, 0),
         empty_obj=('park', 'Парк отдыха Arena City Life'), parking=dict(ew=20, ez=20, bays=8), prom=40.0, guest=['W'], ev=False,
         amen=[('lounge', 'Зона отдыха', -7.2, -7.4, None, None), ('bbq', 'Барбекю-зона', 5.0, -8.4, None, None),
               ('playground', 'Детская площадка', -7.2, 7.4, 14, 10), ('installation', 'Арт-объект', 7.0, 6.0, None, None)]),
    dict(id='cx_arena_sport', name='ЖК «Arena City Sport»', short='Arena City Sport', cls='lite', material='plaster', ground=['clinker'],
         colors=[0xE6DAC4, 0xD8C9AE, 0xDCCFB6, 0xD3C4A8], variants=[SPORT_A, SPORT_B], quarter='SE', cols=4, rows=2, empty=(1, 0),
         empty_obj=('sports', 'Спортивный парк Arena City Sport'), parking=None, guest=['W', 'E'], ev=False,
         amen=[('sports', 'Спортплощадка', -7.6, -11.5, 24, 15), ('sports', 'Воркаут-зона', 12.0, -13.0, 15, 12),
               ('playground', 'Детская площадка', -10.6, 11.0, 18, 14), ('lounge', 'Зелёная зона', 10.1, 11.0, 19, 16)]),
]


def side_len(lst):
    return round(sum(LEN[k] * len(sf) for k, sf in lst), 2)


def square(var, gap_south):
    """Квадрат очереди в локальных координатах (центр двора — 0, 0; сторона проезда — восточная, +x).
    gap_south: проезд в южном конце восточной стороны (иначе — в северном)."""
    Wo = side_len(var['N'])
    assert abs(Wo - side_len(var['S'])) < 0.01
    Di = side_len(var['W'])
    Do = round(Di + 2 * DEPTH, 2)
    gap = round(Di - side_len(var['G']), 2)
    assert 8.0 <= gap <= 16.0, gap
    out = []
    for row, z, rot in (('N', -(Do / 2 - DEPTH / 2), 180.0), ('S', Do / 2 - DEPTH / 2, 0.0)):
        x = -Wo / 2
        for k, sf in var[row]:
            ln = LEN[k] * len(sf)
            out.append(dict(k=k, sf=sf, x=x + ln / 2, z=z, rot=rot))
            x += ln
    z = -Di / 2
    for k, sf in var['W']:
        ln = LEN[k] * len(sf)
        out.append(dict(k=k, sf=sf, x=-(Wo / 2 - DEPTH / 2), z=z + ln / 2, rot=-90.0))
        z += ln
    z = -Di / 2 if gap_south else -Di / 2 + gap
    for k, sf in var['G']:
        ln = LEN[k] * len(sf)
        out.append(dict(k=k, sf=sf, x=Wo / 2 - DEPTH / 2, z=z + ln / 2, rot=90.0))
        z += ln
    g0 = Di / 2 - gap if gap_south else -Di / 2   # проезд по z: [g0, g0 + gap]
    return dict(Wo=Wo, Do=Do, Di=Di, gap=gap, g0=g0, buildings=out)


def to_world(x, z, rot, mirror, ox, oz):
    if mirror:
        x, rot = -x, -rot
    rot = 180.0 if rot in (180.0, -180.0) else (0.0 if rot == 0 else rot)
    return round(x + ox, 2), round(z + oz, 2), rot


def letter_order(blds, cx, cz):
    """Корпуса очереди по часовой стрелке (вид сверху, север = −z) от северо-западного угла."""
    def key(b):
        th = math.degrees(math.atan2(b['x'] - cx, -(b['z'] - cz)))
        return (th + 45.0) % 360.0
    return sorted(blds, key=key)


def front_line(b, gl):
    """Building.line (v1.12): куда смотрит уличный фасад. Наружу района — первая линия; бульвар и аллея ЖК между рядами — alley;
    улицы между столбцами и центральная улица района — inner."""
    a = math.radians(b['rot'])
    nx, nz = round(math.sin(a)), round(math.cos(a))
    if nx:
        x = b['x'] + nx * (DEPTH / 2 + 1)
        outer = x < gl['x0'] if gl['west'] else x > gl['x0'] + gl['gw']
        return 'first' if outer else 'inner'
    z = b['z'] + nz * (DEPTH / 2 + 1)
    outer = z < gl['z0'] if gl['north'] else z > gl['z0'] + gl['gh']
    return 'first' if outer else 'alley'


def env_item(id_, t, name, x, z, rot=0.0, w=None, d=None):
    return dict(id=id_, type=t, name=name, x=round(x, 2), z=round(z, 2), rot=rot, w=w, d=d, floors=None, model=None)


def group_layout(cfg):
    """Клетки ЖК: ширина столбца и высота ряда (по составу); группа примыкает к центральной улице (x = ±LANE/2)
    и бульвару (z = ±BLVD/2)."""
    sq = square(cfg['variants'][0], True)
    cw, ch = sq['Wo'], sq['Do']
    gw = cfg['cols'] * cw + (cfg['cols'] - 1) * LANE
    prom = cfg.get('prom', PROM)
    gh = cfg['rows'] * ch + (cfg['rows'] - 1) * prom
    west = cfg['quarter'][1] == 'W'
    north = cfg['quarter'][0] == 'N'
    x0 = -LANE / 2 - gw if west else LANE / 2
    z0 = -BLVD / 2 - gh if north else BLVD / 2
    return dict(cw=cw, ch=ch, gw=gw, gh=gh, x0=x0, z0=z0, north=north, west=west, prom=prom)


LOT_D, LOT_GAP = 9.0, 2.7   # косая гостевая парковка на газоне: от фасада 2,7 м отмостки


def shop_parking(cfg, gl, sq, ph, c, r, ox, oz):
    """Гостевые парковки вдоль части коммерции первой линии (v1.13): полоса косых мест на газоне 12 м между фасадом и тротуаром,
    въезд и выезд на внешнюю улицу. У Park перед северными корпусами стоят зарядные станции — парковка занимает свободную часть фасада."""
    out = []

    def lot(key, side, stalls, shift=0.0):
        n = 2.9 * stalls + 2.0
        half = (sq['Do'] if side in 'NS' else sq['Wo']) / 2
        nx, nz = {'N': (0, -1), 'S': (0, 1), 'W': (-1, 0), 'E': (1, 0)}[side]
        rot = {'N': 0.0, 'S': 180.0, 'W': 90.0, 'E': -90.0}[side]          # места — к фасаду, проезд — к улице
        k = half + LOT_GAP + LOT_D / 2
        at = lambda along, out_: (ox + nx * out_ + (along if nz else 0), oz + nz * out_ + (along if nx else 0))  # noqa: E731
        x, z = at(shift, k)
        out.append(env_item(f'e_{ph.lower()}_shop{key}', 'guest_parking', f'Гостевой паркинг у коммерции {ph}, {stalls} мест', x, z, rot, round(n, 2), LOT_D))
        a, b = half + LOT_GAP + LOT_D, half + ROAD_PAD
        for i, s in enumerate((-1, 1)):
            x, z = at(shift + s * (n / 2 - 2.5), (a + b) / 2)
            out.append(env_item(f'e_{ph.lower()}_shop{key}drv{i + 1}', 'driveway', f"{'Въезд на парковку' if i == 0 else 'Выезд с парковки'} {ph}",
                                x, z, 90.0 if nz else 0.0, round(b - a, 2), 5.0))
    outer_row = r == (0 if gl['north'] else cfg['rows'] - 1)
    outer_col = c == (0 if gl['west'] else cfg['cols'] - 1)
    if outer_row and c % 2 == 0:
        if cfg['ev'] and gl['north']:
            lot('1', 'N', 16, -sq['Wo'] / 2 + 4 + 24.2)
        else:
            lot('1', 'N' if gl['north'] else 'S', 16)
    if outer_col and not outer_row:
        lot('2', 'W' if gl['west'] else 'E', 12)
    return out


def complex_for(cfg):
    gl = group_layout(cfg)
    slug = cfg['id'][3:]
    buildings, units, env = [], [], []
    phase_blds = []
    cells = [(c, r) for r in range(cfg['rows']) for c in range(cfg['cols']) if (c, r) != cfg['empty']]
    for pi, (c, r) in enumerate(cells):
        ph = string.ascii_uppercase[pi]
        var = cfg['variants'][pi % len(cfg['variants'])]
        # проезд — на конце стороны проезда, ближнем к аллее ЖК (между рядами); сторона проезда — к улице:
        # восток, кроме крайнего правого столбца восточных ЖК (его восточная сторона — к газону и внешней улице): там запад, зеркально
        gap_south = r < cfg['rows'] - 1
        sq = square(var, gap_south)
        ox = gl['x0'] + c * (gl['cw'] + LANE) + gl['cw'] / 2
        oz = gl['z0'] + r * (gl['ch'] + gl['prom']) + gl['ch'] / 2
        mirror = (not gl['west']) and c == cfg['cols'] - 1
        raw = []
        for b in sq['buildings']:
            x, z, rot = to_world(b['x'], b['z'], b['rot'], mirror, ox, oz)
            raw.append(dict(b, x=x, z=z, rot=rot))
        res = []
        for n, b in enumerate(letter_order(raw, ox, oz), 1):
            sf = list(b['sf'])
            gm = cfg['ground'][(pi + n) % len(cfg['ground'])]
            bd = dict(id=f'b_{slug}_{ph.lower()}{n}', name=f"{cfg['short']} {ph}, корпус {n}", code=f'{ph}{n}', phase=ph,
                      kind='residential', frame='slab', material=cfg['material'], color=cfg['colors'][(pi + n) % len(cfg['colors'])],
                      groundMaterial=gm, layout=f"arena-{cfg['cls']}-{b['k']}{'t' if (pi + n) % 3 == 0 else ''}", line=front_line(b, gl), sections=len(sf), sectionFloors=sf, floors=max(sf),
                      x=b['x'], z=b['z'], rot=b['rot'], finishes=['whitebox', 'turnkey'], finishMix=round(1 / 3, 4),
                      ptype=None, model=None, w=None, d=None, rampSide=None, rampAt=None, storageBays=None)
            bd['perFloor'] = L.per_floor(bd, lays)
            bd['geometry'] = L.building_geometry(bd, lays)
            res.append(bd)
        joints = SEC.detect(res)   # v1.15: корпуса квадрата стоят вплотную — глухие торцы и угловые секции
        for bd in res:
            bd['joints'] = joints[bd['id']]
            bd['geometry'] = L.building_geometry(bd, lays)
        phase_blds.append(res)
        buildings += res
        # проезд: рампа (у корпуса стороны проезда) и пешеходная калитка (у углового корпуса)
        Wo, Do, gap, g0 = sq['Wo'], sq['Do'], sq['gap'], sq['g0']
        hx = Wo / 2 - DEPTH
        ramp_z = (g0 + 0.3 + PK.RAMP_W / 2) if gap_south else (g0 + gap - 0.3 - PK.RAMP_W / 2)
        # КПП — во дворе у калитки: между полосой рампы и внутренним фасадом соседнего корпуса
        rest = (PK.RAMP_W + 0.3 + gap) / 2 if cfg['parking'] else gap / 2   # без подземного паркинга — по центру проезда
        guard_z = (g0 + rest) if gap_south else (g0 + gap - rest)
        loc = [('court', 'courtyard', f'Двор очереди {ph}', 0, 0, 0.0, None, None),
               ('gate', 'gate', f'Ворота и калитка очереди {ph}', Wo / 2, g0 + gap / 2, 90.0, round(gap - 0.4, 2), 0.6),
               ('guard', 'guard', f'КПП очереди {ph}', hx - 2.0, guard_z, 0.0, None, None)]
        for i, (t, name, x, z, w, d) in enumerate(cfg['amen']):
            loc.append((f'{t}{i + 1}', t, name, x, z, 0.0, w, d))
        if cfg['ev'] and r == 0 and gl['north']:   # ЭЗС снаружи у северного фасада первого ряда
            evw, evd = CATALOG['ev_charger']['w'], CATALOG['ev_charger']['d']
            zc = -Do / 2 - 2.5 - 1.0 - evd / 2
            for i in range(2):
                loc.append((f'ev{i + 1}', 'ev_charger', f'Электрозарядная станция {ph}{i + 1}', Wo / 2 - 14.0 - i * (evw + 1.5), zc, 0.0, None, None))
            z0_, z1_ = -Do / 2 - 3.5 - evd, -Do / 2 - ROAD_PAD
            loc.append(('evdrv', 'driveway', f'Заезд к зарядным станциям {ph}', Wo / 2 - 14.0 - (evw + 1.5) / 2, (z0_ + z1_) / 2, 90.0,
                        round(z0_ - z1_, 2), 6.0))
        for key, t, name, x, z, rot, w, d in loc:
            wx, wz, wr = to_world(x, z, rot, mirror, ox, oz)
            env.append(env_item(f'e_{ph.lower()}_{key}', t, name, wx, wz, wr, w, d))
        env += shop_parking(cfg, gl, sq, ph, c, r, ox, oz)
        if cfg['parking']:
            # бокс паркинга — квадрат без полосы рампы у стороны проезда, плюс ew за дальним от проезда фасадом и ez за северным
            # и южным (под придомовую территорию, половину соседней улицы/аллеи); рампа — от торца бокса до линии фасада.
            # Число мест на квартиру очереди: бизнес 0,5–0,7, комфорт+ 0,3–0,5 (задание заказчика)
            pk = cfg['parking']
            xe = Wo / 2 - RAMP_LEN
            xw = -Wo / 2 - pk['ew']
            cxl = (xw + xe) / 2
            px, pz, _ = to_world(cxl, 0.0, 0.0, mirror, ox, oz)
            park = dict(id=f'b_{slug}_p{ph.lower()}', name=f"{cfg['short']} {ph}, подземный паркинг", code=f'P{ph}', phase=ph, kind='parking',
                        frame='slab', material='concrete', color=None, groundMaterial=None, floors=1, perFloor=0, x=px, z=pz, rot=0.0,
                        ptype='underground', layout=None, line=None, joints=None, views=[], terraces=[], sections=1, sectionFloors=None, w=round(xe - xw, 2), d=round(Do + 2 * pk['ez'], 2),
                        rampSide='start' if mirror else 'end', rampAt=round(ramp_z, 2), finishes=[], finishMix=None,
                        storageBays=pk['bays'], model=None)
            park['perFloor'] = PK.per_floor(park, res, lays)
            park['geometry'] = PK.parking_geometry(park, res, lays)
            for u in PK.generate_parking_units(park, res, lays):
                u.update(id=f"u_{slug}_p{ph.lower()}_{u['number'].lower().replace('-', '_')}", buildingId=park['id'],
                         status=D.status(f"{cfg['id']}{u['number']}"), terrace=None, **NO_MARKET)
                FIN.annotate(u, park, rules)
                units.append(u)
            buildings.append(park)
    # v1.11: террасы только на первом этаже (сад с изгородью), у части дворовых квартир — после расстановки объектов двора
    allres = [b for bs in phase_blds for b in bs]
    gardens = TER.pick_gardens(TER.garden_candidates(allres, env, lambda q: L.generate_units(q, lays), CATALOG))
    ap = []
    for b in allres:
        b['terraces'] = L.normalize_terraces({**b, 'terraces': gardens.get(b['id'], [])}, lays)
        for u in L.generate_units(b, lays):
            u.update(id=f"u_{b['id'][2:]}_{u['number'].split('-', 1)[1].lower()}", buildingId=b['id'],
                     status=D.status(f"{cfg['id']}{u['number']}"), spotType=None, nearLift=None)
            FIN.annotate(u, b, rules)
            ap.append(u)
    units[:0] = ap
    # клетка без очереди — сквер / спортивный парк ЖК и гостевые паркинги вдоль улиц (заезд с улицы)
    c, r = cfg['empty']
    t, name = cfg['empty_obj']
    cx = gl['x0'] + c * (gl['cw'] + LANE) + gl['cw'] / 2
    cz = gl['z0'] + r * (gl['ch'] + gl['prom']) + gl['ch'] / 2
    gd = CATALOG['guest_parking']['d']
    strip = gd + 1.0
    w = gl['cw'] - 6 - strip * len(cfg['guest'])
    shift = (strip / 2) * (('W' in cfg['guest']) - ('E' in cfg['guest']))
    env.append(env_item('e_square', t, name, cx + shift, cz, 0.0, round(w, 2), round(gl['ch'] - 6, 2)))
    for side in cfg['guest']:
        sx = 1 if side == 'E' else -1
        ln = round(gl['ch'] - 6, 2)
        env.append(env_item(f'e_guest_{side.lower()}', 'guest_parking', f'Гостевой паркинг на {int(ln // 2.5)} мест',
                            cx + sx * (gl['cw'] / 2 - 0.5 - gd / 2), cz, 90.0 * sx, ln, gd))
    return dict(id=cfg['id'], name=cfg['name'], district=DISTRICT, geo=dict(GEO), buildings=buildings, units=units, env=env), gl


def footprint(b):
    g = b['geometry']
    hw, hd = g['length'] / 2, g['depth'] / 2
    if int(b['rot']) % 180:
        hw, hd = hd, hw
    return b['x'] - hw, b['x'] + hw, b['z'] - hd, b['z'] + hd


def streets(cxs, gls, cfgs):
    """Улицы района. Внутренние края внешних улиц — граница фасадов района + ROAD_PAD (так же считают витрины).
    Возвращает (общие объекты района, объекты ЖК по id, границы)."""
    fps = [footprint(b) for c in cxs for b in c['buildings'] if b['kind'] == 'residential']
    W = min(f[0] for f in fps) - ROAD_PAD
    E = max(f[1] for f in fps) + ROAD_PAD
    N = min(f[2] for f in fps) - ROAD_PAD
    S = max(f[3] for f in fps) + ROAD_PAD
    shared = [
        env_item('e_lane_main', 'lane', 'Улица Arena City', 0.0, (N + S) / 2, 90.0, round(S - N, 2), LANE),
        env_item('e_blvd', 'promenade', 'Бульвар Arena City', (W + E) / 2, 0.0, 0.0, round(E - W, 2), BLVD),
        env_item('e_alley', 'alley', 'Аллея Достык', -60.0, N - 10 - 14, 0.0),
        env_item('e_stop', 'stop', 'Остановка «Arena City»', 32.0, N - 10 - 3.0, 0.0),
        env_item('e_shop', 'shop', 'Супермаркет', 140.0, N - 10 - 26 - 15, 0.0),
        env_item('e_kinder', 'kindergarten', 'Детский сад «Балапан»', -220.0, N - 10 - 34 - 40, 0.0),
        env_item('e_clinic', 'clinic', 'Поликлиника № 12', W - 10 - 12 - 9, 60.0, -90.0),
        env_item('e_hosp', 'hospital', 'Городская больница', 330.0, N - 10 - 12 - 9, 0.0),
        env_item('e_school', 'school', 'Школа-лицей № 7', -120.0, S + 10 + 14 + 87.5, 180.0),
    ]
    own = {}
    for c, gl, cfg in zip(cxs, gls, cfgs):
        items = []
        # улицы между столбцами ЖК: от внешней улицы до бульвара
        zN, zS = (N, -BLVD / 2) if gl['north'] else (BLVD / 2, S)
        for k in range(1, cfg['cols']):
            x = gl['x0'] + k * (gl['cw'] + LANE) - LANE / 2
            items.append(env_item(f'e_lane_{k}', 'lane', f"Улица {cfg['short']} {k}", x, (zN + zS) / 2, 90.0, round(zS - zN, 2), LANE))
        # аллея ЖК между рядами: от внешней улицы до центральной улицы
        xa, xb = (W, -LANE / 2) if gl['west'] else (LANE / 2, E)
        z = gl['z0'] + gl['ch'] + gl['prom'] / 2
        items.append(env_item('e_prom', 'promenade', f"Прогулочная аллея {cfg['short']}", (xa + xb) / 2, z, 0.0, round(xb - xa, 2), gl['prom']))
        own[c['id']] = items
    return shared, own, dict(facade=[W + ROAD_PAD, E - ROAD_PAD, N + ROAD_PAD, S - ROAD_PAD], roads=[W, E, N, S])


def main():
    from collections import Counter
    cxs, gls = [], []
    for cfg in CONFIGS:
        c, gl = complex_for(cfg)
        cxs.append(c)
        gls.append(gl)
    shared, own, bounds = streets(cxs, gls, CONFIGS)
    for c in cxs:
        c['env'] = c['env'] + own[c['id']] + [dict(e) for e in shared]
    VW.annotate(cxs, CATALOG)   # v1.13: виды из окон — по всем корпусам района сразу
    for c in cxs:
        byid = {b['id']: b for b in c['buildings']}
        for u in c['units']:
            b = byid[u['buildingId']]
            if b['kind'] == 'residential':
                u.update(MKT.fields(u, b, lays[b['layout']], b['geometry'], L.section_floors(b)))
    for c in cxs:
        apts = [u for u in c['units'] if u['category'] == 'apartment']
        fin = Counter(next(iter(u['finishPrices'])) for u in apts)
        phases = sorted({b['phase'] for b in c['buildings']})
        print(c['name'], 'очередей', len(phases), 'корпусов', sum(b['kind'] == 'residential' for b in c['buildings']),
              '| квартир', len(apts), dict(fin), 'коммерция', sum(u['category'] == 'commercial' for u in c['units']),
              'мест', sum(u['category'] == 'parking' for u in c['units']), 'кладовых', sum(u['category'] == 'storage' for u in c['units']),
              'объектов', len(c['env']))
    print('район: фасады', [round(v, 1) for v in bounds['facade']], 'улицы', [round(v, 1) for v in bounds['roads']])
    demo = json.loads((R / 'seed' / 'demo-project.json').read_text(encoding='utf-8'))
    out = {'v': 3, 'complexes': demo['complexes'] + cxs}
    import finance as FINANCE  # v1.9: стадии продаж, квоты, способы покупки
    FINANCE.annotate_project(out, with_financing=False)
    (R / 'seed' / 'showcase.json').write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()

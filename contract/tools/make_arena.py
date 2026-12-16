#!/usr/bin/env python3
"""Демо-ЖК линейки Arena City (контракт 1.6) → contract/seed/showcase.json (вместе с «Авророй»).

Четыре ЖК по описаниям заказчика: Park (бизнес), Balance (комфорт+), Sport (комфорт lite), Life (бизнес, 7–12 этажей).
Все — квартал с закрытым двором: корпуса (очереди) по сторонам N, S, W, восточная сторона открыта под въезд с воротами;
двор ограждён по границам стыков корпусов, пожарный проезд кольцом, подземный паркинг под двором, въезд-рампа на восток.
Каждая очередь — отдельный корпус, этажность и шаблон секции заданы так, чтобы число квартир сошлось с заданием
(274 / 274 / 274 / 339). Квартиры — эталонный layouts.py, паркинг — parking.py, отделки — finishes.py (треть квартир — чистовые).

    python3 contract/tools/make_arena.py
"""
import json
import pathlib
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
LEN = {4: 21.6, 5: 26.4, 6: 30.0}
DEPTH = 16.2
GAP = 6.0       # проход между корпусами одной стороны
GATE = 8.0
RING_IN = 8.0   # внутренний край пожарного проезда от стены корпуса
DRV = 4.2

# сторона → список очередей: (класс, k квартир на этаже, этажность секций, материал фасада, цвет, материал 1 этажа)
CONFIGS = [
    dict(id='cx_arena_park', name='ЖК «Arena City Park»', cls='biz', pk=1, mix=1 / 3, mirror=False,
         sides={'N': [(5, (6, 6), 'acp', 0xD7D8D4, 'clinker'), (5, (6, 6), 'acp', 0xC9CBC6, 'clinker')],
                'S': [(6, (6, 6), 'acp', 0xCFD0CB, 'clinker'), (6, (6, 5), 'acp', 0xD7D8D4, 'clinker')],
                'W': [(6, (6, 6), 'acp', 0xC4C6C1, 'clinker')]},
         amen=[('park', 'Сквер во дворе', -0.05, -0.55, 44, 12), ('amphitheater', 'Амфитеатр', 0.62, -0.1, 20, 16),
               ('alley', 'Прогулочная аллея', -0.2, 0.62, 66, 8), ('playground', 'Детская площадка', -0.72, -0.3, None, None),
               ('installation', 'Арт-объект «Парк»', 0.0, 0.2, None, None), ('ev_charger', 'Электрозарядная станция 1', 0.95, -0.55, None, None),
               ('ev_charger', 'Электрозарядная станция 2', 0.95, 0.15, None, None)]),
    dict(id='cx_arena_balance', name='ЖК «Arena City Balance»', cls='plus', pk=1, mix=1 / 3, mirror=False,
         sides={'N': [(4, (6, 6), 'acp', 0xCDD2D9, 'granite'), (6, (6, 6), 'acp', 0xDADDE2, 'granite')],
                'S': [(6, (6, 6), 'acp', 0xC3C9D1, 'granite'), (6, (6, 5), 'acp', 0xCDD2D9, 'granite')],
                'W': [(6, (6, 6), 'acp', 0xBFC6CF, 'granite')]},
         amen=[('playground', 'Детская площадка 1', -0.6, -0.35, None, None), ('playground', 'Детская площадка 2', -0.1, -0.45, None, None),
               ('park', 'Сквер во дворе', 0.62, -0.4, 36, 14), ('installation', 'Инсталляция «Баланс»', 0.2, 0.45, None, None),
               ('installation', 'Инсталляция «Круг»', -0.35, 0.45, None, None), ('installation', 'Инсталляция «Волна»', 0.7, 0.45, None, None)]),
    dict(id='cx_arena_sport', name='ЖК «Arena City Sport»', cls='lite', pk=1, mix=1 / 3, mirror=False,
         sides={'N': [(6, (6, 5), 'plaster', 0xE6DAC4, 'clinker'), (4, (6,), 'plaster', 0xD8C9AE, 'clinker'), (4, (6,), 'plaster', 0xE6DAC4, 'clinker')],
                'S': [(5, (6, 6), 'plaster', 0xDCCFB6, 'clinker'), (6, (6, 6), 'plaster', 0xE6DAC4, 'clinker')],
                'W': [(5, (6, 6), 'plaster', 0xD3C4A8, 'clinker'), (4, (6,), 'plaster', 0xD8C9AE, 'clinker')]},
         amen=[('sports', 'Спортплощадка', -0.65, -0.2, None, None), ('sports', 'Воркаут-зона', 0.0, -0.4, 22, 14),
               ('playground', 'Детская площадка', 0.5, -0.35, None, None), ('park', 'Сквер во дворе', 0.0, 0.5, 40, 12)]),
    dict(id='cx_arena_life', name='ЖК «Arena City Life»', cls='biz', pk=2, mix=1 / 3, mirror=False,
         sides={'N': [(5, (8, 8), 'acp', 0xCFCBC2, 'stone'), (5, (7,), 'acp', 0xBDB8AD, 'clinker')],
                'S': [(5, (11, 10), 'acp', 0xC6C1B7, 'clinker'), (5, (7,), 'acp', 0xCFCBC2, 'stone')],
                'W': [(6, (12, 9), 'acp', 0xB9B4A9, 'stone')]},
         amen=[('alley', 'Прогулочная аллея', 0.0, 0.6, 60, 8), ('bbq', 'Барбекю-зона', 0.6, -0.45, None, None),
               ('lounge', 'Зона отдыха', 0.1, -0.6, None, None), ('playground', 'Детская площадка', -0.7, -0.5, None, None),
               ('installation', 'Арт-объект', 0.9, 0.0, None, None)]),
]
CATALOG = json.loads((R / 'env-catalog.json').read_text(encoding='utf-8'))['types']


def size(t, w, d):
    c = CATALOG[t]
    return (w or c['w'], d or c['d'])


def build(cfg):
    items = []  # (side, spec)
    for side, lst in cfg['sides'].items():
        for sp in lst:
            items.append((side, sp))
    rows = {s: [sp for sd, sp in items if sd == s] for s in 'NSWE'}
    length = {s: sum(LEN[sp[0]] * len(sp[1]) for sp in rows[s]) + GAP * max(0, len(rows[s]) - 1) for s in rows}
    Wc = max(length['N'], length['S'], 70.0)
    Dc = max(length['W'], length['E'], 46.0)
    Wc, Dc = round(Wc, 1), round(Dc, 1)
    blds, phase = [], 0
    rects = {}
    order = [('W', 0), ('N', 0), ('N', 1), ('S', 0), ('S', 1), ('N', 2), ('S', 2)]
    placed = {}
    for side in 'NSW':
        n = len(rows[side])
        span = Wc if side in 'NS' else Dc
        cur = -span / 2 + (span - length[side]) / 2
        for i, sp in enumerate(rows[side]):
            k, sf, mat, col, gmat = sp
            ln = LEN[k] * len(sf)
            c = cur + ln / 2
            cur += ln + GAP
            if side == 'N':
                x, z, rot = c, -(Dc / 2 + DEPTH / 2), 180.0
            elif side == 'S':
                x, z, rot = c, Dc / 2 + DEPTH / 2, 0.0
            else:
                x, z, rot = -(Wc / 2 + DEPTH / 2), c, -90.0
            placed.setdefault(side, []).append((c - ln / 2, c + ln / 2))
            blds.append(dict(side=side, k=k, sf=sf, mat=mat, col=col, gmat=gmat, x=round(x, 2), z=round(z, 2), rot=rot))
    # номера очередей: по часовой стрелке от запада: W, N (слева направо), S (слева направо)
    blds.sort(key=lambda b: ({'W': 0, 'N': 1, 'S': 2}[b['side']], b['x'] if b['side'] != 'W' else b['z']))
    buildings = []
    for n, b in enumerate(blds, 1):
        sf = list(b['sf'])
        bd = dict(id=f"b_{cfg['id'][3:]}_{n}", name=f'{n} очередь', code=str(n), kind='residential', frame='slab', material=b['mat'], color=b['col'],
                  groundMaterial=b['gmat'], layout=f"arena-{cfg['cls']}-{b['k']}", sections=len(sf), sectionFloors=sf, x=b['x'], z=b['z'], rot=b['rot'],
                  finishes=['whitebox', 'turnkey'], finishMix=round(cfg['mix'], 4), floors=max(sf))
        buildings.append(bd)
    return dict(Wc=Wc, Dc=Dc, buildings=buildings, placed=placed)


def fences(Wc, Dc, placed, gz):
    """Ограждение по границам двора там, где не стоят корпуса; на восточной стороне — ворота (въезд) в точке z = gz."""
    segs, fid = [], 0
    for side in 'NSWE':
        span = Wc if side in 'NS' else Dc
        cov = sorted(placed.get(side, []))
        gaps, cur = [], -span / 2
        for a, b in cov:
            if a > cur + 0.01:
                gaps.append((cur, a))
            cur = b
        if cur < span / 2 - 0.01:
            gaps.append((cur, span / 2))
        if side == 'E':
            gaps = [(-span / 2, gz - GATE / 2), (gz + GATE / 2, span / 2)]
        for a, b in gaps:
            if b - a < 0.2:
                continue
            c = (a + b) / 2
            fid += 1
            if side == 'N':
                segs.append(dict(id=f'e_fence_{fid}', type='fence', name=f'Ограждение двора {fid}', x=round(c, 2), z=-Dc / 2, rot=0.0, w=round(b - a, 2), d=0.4))
            elif side == 'S':
                segs.append(dict(id=f'e_fence_{fid}', type='fence', name=f'Ограждение двора {fid}', x=round(c, 2), z=Dc / 2, rot=0.0, w=round(b - a, 2), d=0.4))
            elif side == 'W':
                segs.append(dict(id=f'e_fence_{fid}', type='fence', name=f'Ограждение двора {fid}', x=-Wc / 2, z=round(c, 2), rot=90.0, w=round(b - a, 2), d=0.4))
            else:
                segs.append(dict(id=f'e_fence_{fid}', type='fence', name=f'Ограждение двора {fid}', x=Wc / 2, z=round(c, 2), rot=90.0, w=round(b - a, 2), d=0.4))
    return segs


def env_for(cfg, site, buildings):
    Wc, Dc = site['Wc'], site['Dc']
    gz, rz = round(Dc / 4, 2), round(-Dc / 4, 2)
    xi, zi = Wc / 2 - RING_IN - DRV - 0.5, Dc / 2 - RING_IN - DRV - 0.5  # внутренний прямоугольник
    env = [dict(id='e_court', type='courtyard', name='Двор без машин', x=0.0, z=0.0, rot=0.0)]
    for t, name, fx, fz, w, d in cfg['amen']:
        ww, dd = size(t, w, d)
        x = max(-xi + ww / 2, min(xi - ww / 2, fx * xi))
        z = max(-zi + dd / 2, min(zi - dd / 2, fz * zi))
        env.append(dict(id=f"e_{t}_{len(env)}", type=t, name=name, x=round(x, 2), z=round(z, 2), rot=0.0, w=w, d=d))
    c0 = RING_IN + DRV / 2
    env += [
        dict(id='e_drv_n', type='driveway', name='Проезд вдоль северных корпусов', x=0.0, z=round(-Dc / 2 + c0, 2), rot=0.0, w=round(Wc - 2 * RING_IN, 2), d=DRV),
        dict(id='e_drv_s', type='driveway', name='Проезд вдоль южных корпусов', x=0.0, z=round(Dc / 2 - c0, 2), rot=0.0, w=round(Wc - 2 * RING_IN, 2), d=DRV),
        dict(id='e_drv_w', type='driveway', name='Проезд вдоль западного корпуса', x=round(-Wc / 2 + c0, 2), z=0.0, rot=90.0, w=round(Dc - 2 * RING_IN - 2 * DRV, 2), d=DRV),
        dict(id='e_drv_e', type='driveway', name='Проезд вдоль восточной границы', x=round(Wc / 2 - c0, 2), z=0.0, rot=90.0, w=round(Dc - 2 * RING_IN - 2 * DRV, 2), d=DRV),
        dict(id='e_drv_in', type='driveway', name='Въезд от ворот', x=round(Wc / 2 - RING_IN / 2, 2), z=gz, rot=0.0, w=RING_IN, d=DRV),
        dict(id='e_gate', type='gate', name='Главный въезд', x=round(Wc / 2, 2), z=gz, rot=90.0, w=GATE, d=0.6),
        dict(id='e_guard', type='guard', name='КПП', x=round(Wc / 2 - 3.5, 2), z=round(gz - 7.0, 2), rot=0.0),
    ]
    env += fences(Wc, Dc, site['placed'], gz)
    xs = [b['x'] for b in buildings]
    minz, maxz = -(Dc / 2 + DEPTH), Dc / 2 + DEPTH
    minx, maxx = -(Wc / 2 + DEPTH), Wc / 2
    cx, cz = (minx + maxx) / 2, 0.0
    env += [
        dict(id='e_alley', type='alley', name='Аллея Достык', x=round(cx, 1), z=round(minz - 92, 1), rot=90.0),
        dict(id='e_stop', type='stop', name=f"Остановка «{cfg['name'][4:-1]}»", x=round(cx + 24, 1), z=round(minz - 30, 1), rot=0.0),
        dict(id='e_clinic', type='clinic', name='Поликлиника № 12', x=round(cx - 40, 1), z=round(minz - 57, 1), rot=0.0),
        dict(id='e_shop', type='shop', name='Супермаркет', x=round(cx + 40, 1), z=round(minz - 54, 1), rot=0.0),
        dict(id='e_hosp', type='hospital', name='Городская больница', x=round(minx - 62, 1), z=round(cz - 10, 1), rot=90.0),
        dict(id='e_school', type='school', name='Школа-лицей № 7', x=round(cx - 20, 1), z=round(maxz + 125, 1), rot=180.0),
        dict(id='e_kinder', type='kindergarten', name='Детский сад «Балапан»', x=round(maxx + 110, 1), z=round(cz + 20, 1), rot=-90.0),
    ]
    for e in env:
        e.setdefault('w', None)
        e.setdefault('d', None)
        e.setdefault('floors', None)
        e.setdefault('model', None)
    return env


def complex_for(cfg):
    site = build(cfg)
    blds = []
    for b in site['buildings']:
        b = dict(b)
        b['perFloor'] = L.per_floor(b, lays)
        b.update(ptype=None, model=None, w=None, d=None, rampSide=None, rampAt=None)
        b['geometry'] = L.building_geometry(b, lays)
        blds.append(b)
    Wc, Dc = site['Wc'], site['Dc']
    park = dict(id=f"b_{cfg['id'][3:]}_p", name='Подземный паркинг', code='P', kind='parking', frame='slab', material='concrete', color=None, groundMaterial=None,
                floors=cfg['pk'], perFloor=0, x=-6.0, z=0.0, rot=0.0, ptype='underground', layout=None, sections=1, sectionFloors=None,
                w=round(Wc + 12, 1), d=round(Dc + 24, 1), rampSide='end', rampAt=round(-Dc / 4, 2), finishes=[], finishMix=None)
    units = []
    for b in blds:
        for u in L.generate_units(b, lays):
            u.update(id=f"u_{b['id'][2:]}_{u['number'].split('-', 1)[1].lower()}", buildingId=b['id'], status=D.status(f"{cfg['id']}{u['number']}"))
            u.update(spotType=None, nearLift=None)
            FIN.annotate(u, b, rules)
            units.append(u)
    park['perFloor'] = PK.per_floor(park, blds, lays)
    park['geometry'] = PK.parking_geometry(park, blds, lays)
    for u in PK.generate_parking_units(park, blds, lays):
        u.update(id=f"u_{park['id'][2:]}_{u['number'].lower().replace('-', '_')}", buildingId=park['id'], status=D.status(f"{cfg['id']}{u['number']}"))
        FIN.annotate(u, park, rules)
        units.append(u)
    blds.append(park)
    return {'id': cfg['id'], 'name': cfg['name'], 'buildings': blds, 'units': units, 'env': env_for(cfg, site, blds)}


def main():
    from collections import Counter
    cxs = []
    for cfg in CONFIGS:
        c = complex_for(cfg)
        cxs.append(c)
        apts = [u for u in c['units'] if u['category'] == 'apartment']
        fin = Counter(next(iter(u['finishPrices'])) for u in apts)
        print(c['name'], 'корпусов', len(c['buildings']) - 1, 'квартир', len(apts), dict(fin),
              'коммерция', sum(u['category'] == 'commercial' for u in c['units']), 'мест', sum(u['category'] == 'parking' for u in c['units']),
              'кладовых', sum(u['category'] == 'storage' for u in c['units']))
    demo = json.loads((R / 'seed' / 'demo-project.json').read_text(encoding='utf-8'))
    out = {'v': 3, 'complexes': demo['complexes'] + cxs}
    (R / 'seed' / 'showcase.json').write_text(json.dumps(out, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()

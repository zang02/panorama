#!/usr/bin/env python3
"""Демо-ЖК «Аврора» (контракт 1.3) → contract/seed/demo-project.json.

Квартал с замкнутым двором: ступенчатый корпус A, компактный B, корпус C с большими планировками, башня D.
Входы в подъезды — со двора (фасад back), коммерция первых этажей — на улицы (фасад front). Квартиры генерирует
эталонный layouts.py, машино-места двухуровневого подземного паркинга под двором и корпусами A и C — parking.py
(рампа наружу, к восточной улице, двор без машин). Вокруг — аллея, остановка, поликлиника, больница, школа,
детский сад, супермаркет в реальных габаритах (env-catalog.json). Цены в млн ₸; статусы детерминированно
псевдослучайны, ипотека — по mortgage-rules.json, цены отделок — по finishes.json.

    python3 contract/tools/make_demo.py
"""
import hashlib
import json
import math
import pathlib
import sys

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import layouts as L  # noqa: E402
import parking as PK  # noqa: E402
import finishes as FIN  # noqa: E402
import terraces as TER  # noqa: E402
import market as MKT  # noqa: E402
import views as VW  # noqa: E402

R = HERE.parent
lays = L.load_layouts()
rules = json.loads((R / 'mortgage-rules.json').read_text(encoding='utf-8'))
OPS = {'eq': lambda a, b: a == b, 'lte': lambda a, b: a <= b, 'gte': lambda a, b: a >= b}


def eligible(u):
    return [p['id'] for p in rules['programs'] if all(OPS[r['op']](u[r['field']], r['value']) for r in p['all'])]


def status(number: str) -> str:
    h = int(hashlib.sha1(number.encode()).hexdigest()[:8], 16) % 100
    return 'free' if h < 52 else ('reserved' if h < 76 else 'sold')


PI = math.pi
# v1.15: место на карте города — свободный участок южнее пруда у улицы Жалайыр (Алматы); размещение условное, ЖК вымышленный
GEO = dict(lat=43.28286, lon=76.8718, northDeg=0.0, utcOffset=5.0, mountainsDeg=180.0)
# front корпуса смотрит наружу, на улицу; back — во двор. rot — градусы по контракту (поворот вокруг Y: front → (sin rot, 0, cos rot))
# line (v1.12): главная улица с остановкой — севернее корпуса A; остальные фасады — на внутренние улицы квартала
BUILDINGS = [
    dict(id='b_a', name='Корпус A', line='first', code='A', kind='residential', frame='slab', material='stone', color=None,
         layout='comfort-8', sections=3, sectionFloors=[9, 12, 14], x=0.0, z=-40.0, rot=180.0,
         finishes=['rough', 'whitebox', 'turnkey']),
    dict(id='b_b', name='Корпус B', line='inner', code='B', kind='residential', frame='slab', material='brick', color=None,
         layout='compact-11', sections=2, sectionFloors=None, floors=12, x=54.0, z=0.0, rot=90.0,
         finishes=['whitebox', 'turnkey']),
    dict(id='b_c', name='Корпус C', line='inner', code='C', kind='residential', frame='slab', material='clinker', color=None,
         layout='comfort-4', sections=3, sectionFloors=[9, 9, 12], x=0.0, z=45.0, rot=0.0,
         finishes=['rough', 'whitebox', 'turnkey']),
    dict(id='b_d', name='Башня D', line='inner', code='D', kind='residential', frame='tower', material='glass', color=None,
         layout='comfort-6', sections=1, sectionFloors=None, floors=18, x=-58.0, z=-5.0, rot=-90.0,
         finishes=['turnkey']),
]
PARKING = dict(id='b_p', name='Подземный паркинг', code='P', kind='parking', frame='slab', material='concrete', color=None,
               floors=2, perFloor=0, x=-3.0, z=2.0, rot=0.0, ptype='underground', layout=None, line=None, sections=1, sectionFloors=None,
               w=86.0, d=100.2, rampSide='end', rampAt=-42.0, finishes=[])
# Объекты района: габариты по env-catalog.json (w, d, floors = None — по каталогу). Улицы — кольцом вокруг корпусов
# (подземный паркинг не считается); объекты стоят за улицами: напротив корпуса A — парк с озером, по бокам от него
# поликлиника и супермаркет, за ним аллея; остановка — у входа в парк.
ENV = [
    dict(id='e_court', type='courtyard', name='Двор без машин', x=0.0, z=2.0, rot=0.0),
    dict(id='e_play', type='playground', name='Детская площадка', x=-18.0, z=12.0, rot=0.0),
    dict(id='e_sport', type='sports', name='Спортплощадка', x=16.0, z=13.0, rot=0.0),
    dict(id='e_park', type='park', name='Сквер во дворе', x=0.0, z=-7.5, rot=0.0, w=56.0, d=20.0),
    # Пожарный проезд кольцом во дворе: ширина 4,2 м (корпуса 13–46 м), внутренний край в 8 м от фасадов (выше 28 м)
    dict(id='e_drv_s', type='driveway', name='Проезд вдоль корпуса A', x=-2.0, z=-21.8, rot=0.0, w=79.8, d=4.2),
    dict(id='e_drv_n', type='driveway', name='Проезд вдоль корпуса C', x=-2.0, z=26.8, rot=0.0, w=79.8, d=4.2),
    dict(id='e_drv_e', type='driveway', name='Проезд вдоль корпуса B', x=35.8, z=2.5, rot=90.0, w=52.8, d=4.2),
    dict(id='e_drv_w', type='driveway', name='Проезд вдоль корпуса D', x=-39.8, z=2.5, rot=90.0, w=52.8, d=4.2),
    dict(id='e_drv_in', type='driveway', name='Въезд от КПП', x=35.8, z=32.9, rot=90.0, w=8.0, d=4.2),
    dict(id='e_drv_in2', type='driveway', name='Въезд со стороны школы', x=-39.8, z=32.9, rot=90.0, w=8.0, d=4.2),
    # Ограждение — только вдоль осей (rot кратен 90°), углы прямые. Периметр замыкают стенки корпусов (A, B, C, D) и секции
    # ограждения: A–B (щель 0,9 м), A–D (Г-образно), D–C (по оси x = −49,9 до линии тыла корпуса C, z = 36,9),
    # C–B (по той же линии z = 36,9 и коротким отрезком до угла B). Ворота стоят на линии тыла корпуса C, против
    # кольца проезда: главный въезд с КПП (x = 35,8) и въезд со стороны школы с калиткой (x = −39,8).
    dict(id='e_gate_ne', type='gate', name='Главный въезд', x=35.8, z=36.9, rot=0.0, w=8.0, d=0.6),
    dict(id='e_gate_nw', type='gate', name='Въезд со стороны школы', x=-39.8, z=36.9, rot=0.0, w=8.0, d=0.6),
    dict(id='e_fence_se1', type='fence', name='Ограждение C–B', x=42.85, z=36.9, rot=0.0, w=6.1, d=0.4),
    dict(id='e_fence_se2', type='fence', name='Ограждение у угла B', x=45.9, z=35.25, rot=90.0, w=3.3, d=0.4),
    dict(id='e_fence_sw1', type='fence', name='Ограждение D–C', x=-49.9, z=23.45, rot=90.0, w=26.9, d=0.4),
    dict(id='e_fence_sw2', type='fence', name='Ограждение у въезда школы (запад)', x=-46.85, z=36.9, rot=0.0, w=6.1, d=0.4),
    dict(id='e_fence_sw3', type='fence', name='Ограждение у въезда школы (восток)', x=-34.1, z=36.9, rot=0.0, w=3.4, d=0.4),
    dict(id='e_fence_nw1', type='fence', name='Ограждение A–D', x=-49.9, z=-25.95, rot=90.0, w=11.9, d=0.4),
    dict(id='e_fence_nw2', type='fence', name='Ограждение у угла A', x=-47.45, z=-31.9, rot=0.0, w=4.9, d=0.4),
    dict(id='e_fence_ab', type='fence', name='Ограждение A–B', x=45.45, z=-31.9, rot=0.0, w=0.9, d=0.4),
    # Гостевые парковки у коммерции (v1.13): косые места на газоне вдоль уличного фасада, въезд и выезд на улицу
    dict(id='e_guest_a', type='guest_parking', name='Гостевой паркинг у корпуса A', x=0.0, z=-55.3, rot=0.0, w=48.4, d=9.0),
    dict(id='e_guest_a1', type='driveway', name='Въезд на парковку A', x=-21.7, z=-62.7, rot=90.0, w=5.8, d=5.0),
    dict(id='e_guest_a2', type='driveway', name='Выезд с парковки A', x=21.7, z=-62.7, rot=90.0, w=5.8, d=5.0),
    dict(id='e_guest_c', type='guest_parking', name='Гостевой паркинг у корпуса C', x=0.0, z=60.3, rot=180.0, w=36.8, d=9.0),
    dict(id='e_guest_c1', type='driveway', name='Въезд на парковку C', x=-15.9, z=67.7, rot=90.0, w=5.8, d=5.0),
    dict(id='e_guest_c2', type='driveway', name='Выезд с парковки C', x=15.9, z=67.7, rot=90.0, w=5.8, d=5.0),
    dict(id='e_guard', type='guard', name='КПП', x=41.0, z=33.4, rot=0.0),
    # Парк с озером (v1.14) — через улицу от корпуса A: первая линия коммерции смотрит на парк, квартиры — на воду. Поликлиника и супермаркет — по бокам
    dict(id='e_lake', type='lake_park', name='Парк с озером', x=0.0, z=-132.0, rot=0.0),
    dict(id='e_alley', type='alley', name='Аллея Достык', x=0.0, z=-191.0, rot=0.0),
    dict(id='e_stop', type='stop', name='Остановка «ЖК Аврора»', x=24.0, z=-78.0, rot=0.0),
    dict(id='e_clinic', type='clinic', name='Поликлиника № 12', x=-131.0, z=-105.0, rot=0.0),
    dict(id='e_shop', type='shop', name='Супермаркет', x=126.0, z=-102.0, rot=0.0),
    dict(id='e_hosp', type='hospital', name='Городская больница', x=-125.0, z=-10.0, rot=90.0),
    dict(id='e_school', type='school', name='Школа-лицей № 7', x=-20.0, z=172.0, rot=180.0),
    dict(id='e_kinder', type='kindergarten', name='Детский сад «Балапан»', x=140.0, z=10.0, rot=-90.0),
]
for e in ENV:
    e.setdefault('w', None)
    e.setdefault('d', None)
    e.setdefault('floors', None)
    e.setdefault('model', None)

# Террасы последних этажей «Авроры»: корпус → {секция: [(номер квартиры на этаже секции с 0, вид), …]}
TOP = {'b_a': {1: [(1, 'setback'), (3, 'roof')], 2: [(1, 'cantilever'), (7, 'setback')], 3: [(1, 'setback'), (3, 'roof'), (4, 'cantilever')]},
       'b_b': {1: [(3, 'roof'), (0, 'cantilever')], 2: [(3, 'setback'), (5, 'cantilever'), (10, 'setback')]},
       'b_c': {1: [(1, 'setback')], 2: [(1, 'roof'), (2, 'cantilever')], 3: [(1, 'roof'), (3, 'setback')]},
       'b_d': {1: [(1, 'cantilever'), (2, 'roof'), (5, 'setback')]}}


def top_terraces(b):
    out, us = [], L.generate_units(b, lays)
    for si, items in TOP.get(b['id'], {}).items():
        top = L.section_floors(b)[si - 1]
        row = [u for u in us if u['category'] == 'apartment' and u['section'] == si and u['floor'] == top]
        out += [{'unit': TER.key_of(row[i]['number']), 'kind': k} for i, k in items]
    return out


def main():
    units, buildings = [], []
    prep = []
    for b in BUILDINGS:
        b = dict(b, geometry=None, terraces=[])
        if b.get('sectionFloors'):
            b['floors'] = max(b['sectionFloors'])
        b['geometry'] = L.building_geometry(b, lays)
        prep.append(b)
    env_cat = json.loads((R / 'env-catalog.json').read_text(encoding='utf-8'))['types']
    gardens = TER.pick_gardens(TER.garden_candidates(prep, ENV, lambda q: L.generate_units(q, lays), env_cat))
    for b in BUILDINGS:
        b = dict(b)
        if b.get('sectionFloors'):
            b['floors'] = max(b['sectionFloors'])
        b['perFloor'] = L.per_floor(b, lays)
        b.update(ptype=None, model=None, w=None, d=None, rampSide=None, rampAt=None)
        b['geometry'] = L.building_geometry(b, lays)
        b['terraces'] = L.normalize_terraces({**b, 'terraces': gardens.get(b['id'], []) + top_terraces(b)}, lays)
        for u in L.generate_units(b, lays):
            u.update(id=f"u_{b['code'].lower()}_{u['number'].split('-', 1)[1].lower()}", buildingId=b['id'], status=status(u['number']))
            u.update(spotType=None, nearLift=None)
            FIN.annotate(u, b, rules)
            units.append(u)
        buildings.append(b)
    VW.annotate([dict(buildings=buildings, env=ENV, geo=GEO)], env_cat)   # v1.13: виды из окон
    byid = {b['id']: b for b in buildings}
    for u in units:
        b = byid[u['buildingId']]
        u.update(MKT.fields(u, b, lays[b['layout']], b['geometry'], L.section_floors(b)))
    res = [b for b in buildings if b['kind'] == 'residential']
    p = dict(PARKING)
    p['terraces'], p['views'] = [], []
    p['perFloor'] = PK.per_floor(p, res, lays)
    p['geometry'] = PK.parking_geometry(p, res, lays)
    buildings.append(p)
    for u in PK.generate_parking_units(p, res, lays):
        u.update(terrace=None, kitchen=None, line=None, views=[], liquid=False, id=f"u_p_{u['number'].lower().replace('-', '_')}", buildingId=p['id'], status=status(u['number']))
        FIN.annotate(u, p, rules)
        units.append(u)
    proj = {'v': 3, 'complexes': [{'id': 'cx_aurora', 'name': 'ЖК «Аврора»', 'geo': dict(GEO), 'buildings': buildings, 'units': units, 'env': ENV}]}
    import finance as FINANCE  # v1.9: стадии продаж, квоты, способы покупки
    FINANCE.annotate_project(proj)
    import numbering as NUM  # v1.10: реальная нумерация
    for c in proj['complexes']:
        nums = NUM.number_units(c['buildings'], c['units'])
        for u in c['units']:
            u.update(nums[u['id']])
    (R / 'seed' / 'demo-project.json').write_text(json.dumps(proj, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    from collections import Counter
    print('корпусов', len(buildings), 'объектов', len(units), dict(Counter(u['category'] for u in units)),
          'комнат', dict(sorted(Counter(u['rooms'] for u in units if u['category'] == 'apartment').items())),
          'мест', dict(Counter(u['spotType'] for u in units if u['category'] == 'parking')))


if __name__ == '__main__':
    main()

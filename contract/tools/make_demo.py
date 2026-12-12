#!/usr/bin/env python3
"""Демо-ЖК «Аврора» по секционным шаблонам (контракт 1.2) → contract/seed/demo-project.json.

Квартал с замкнутым двором: ступенчатый корпус A на севере, компактный B на востоке, корпус C с большими
планировками на юге, башня D на западе, подземный паркинг под двором. Входы в подъезды — со двора (фасад back),
коммерция первых этажей — на улицы (фасад front). Квартиры генерирует эталонный layouts.py; статусы
детерминированно псевдослучайны, ипотека — по mortgage-rules.json.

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
# front корпуса смотрит наружу, на улицу; back — во двор (rot: поворот вокруг Y, front → (sin rot, 0, cos rot))
BUILDINGS = [
    dict(id='b_a', name='Корпус A', code='A', kind='residential', frame='slab', material='stone', color=None,
         layout='comfort-8', sections=3, sectionFloors=[9, 12, 14], x=0.0, z=-40.0, rot=round(PI, 4)),
    dict(id='b_b', name='Корпус B', code='B', kind='residential', frame='slab', material='brick', color=None,
         layout='compact-11', sections=2, sectionFloors=None, floors=12, x=54.0, z=0.0, rot=round(PI / 2, 4)),
    dict(id='b_c', name='Корпус C', code='C', kind='residential', frame='slab', material='clinker', color=None,
         layout='comfort-4', sections=3, sectionFloors=[9, 9, 12], x=0.0, z=45.0, rot=0.0),
    dict(id='b_d', name='Башня D', code='D', kind='residential', frame='tower', material='glass', color=None,
         layout='comfort-8', sections=1, sectionFloors=None, floors=18, x=-58.0, z=-5.0, rot=round(-PI / 2, 4)),
]
PARKING = dict(id='b_p', name='Паркинг', code='P', kind='parking', frame='slab', material='concrete', color=None,
               floors=2, perFloor=24, x=0.0, z=2.0, rot=0.0, ptype='underground', layout=None, sections=1, sectionFloors=None)
ENV = [
    dict(id='e_court', type='courtyard', name='Закрытый двор', x=0.0, z=2.0, rot=0.0),
    dict(id='e_play', type='playground', name='Детская площадка', x=-16.0, z=10.0, rot=0.0),
    dict(id='e_park', type='park', name='Сквер во дворе', x=18.0, z=-8.0, rot=0.0),
    dict(id='e_guard', type='guard', name='КПП', x=40.0, z=38.0, rot=round(PI / 4, 4)),
    dict(id='e_stop', type='stop', name='Остановка «Аврора»', x=20.0, z=70.0, rot=0.0),
    dict(id='e_school', type='school', name='Школа №7', x=-40.0, z=95.0, rot=0.0),
    dict(id='e_shop', type='shop', name='Супермаркет', x=95.0, z=-45.0, rot=round(-PI / 2, 4), model='kenney-city-commercial/building-e'),
    dict(id='e_clinic', type='hospital', name='Поликлиника', x=-105.0, z=-60.0, rot=round(PI / 2, 4), model='kenney-city-commercial/building-n'),
]


def main():
    units, buildings = [], []
    for b in BUILDINGS:
        b = dict(b)
        if b.get('sectionFloors'):
            b['floors'] = max(b['sectionFloors'])
        b['perFloor'] = L.per_floor(b, lays)
        b['ptype'] = None
        b['model'] = None
        for u in L.generate_units(b, lays):
            u.update(id=f"u_{b['code'].lower()}_{u['number'].split('-', 1)[1].lower()}", buildingId=b['id'], status=status(u['number']))
            u['mortgage'] = eligible(u)
            units.append(u)
        buildings.append(b)
    p = dict(PARKING)
    buildings.append(p)
    for lvl in range(1, p['floors'] + 1):
        for n in range(1, p['perFloor'] + 1):
            num = f"P-{lvl}{n:02d}"
            u = dict(id=f'u_p_{lvl}{n:02d}', buildingId=p['id'], category='parking', number=num, floor=lvl, idx=n - 1,
                     rooms=0, area=13.3, price=1.6 if lvl == 1 else 1.4, status=status(num), view=None, purpose=None,
                     section=None, side=None, corner=False, facade=None, plan=None, depth=None)
            u['mortgage'] = eligible(u)
            units.append(u)
    proj = {'v': 3, 'complexes': [{'id': 'cx_aurora', 'name': 'ЖК «Аврора»', 'buildings': buildings, 'units': units, 'env': ENV}]}
    (R / 'seed' / 'demo-project.json').write_text(json.dumps(proj, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    from collections import Counter
    print('корпусов', len(buildings), 'объектов', len(units), dict(Counter(u['category'] for u in units)),
          'комнат', dict(sorted(Counter(u['rooms'] for u in units if u['category'] == 'apartment').items())))


if __name__ == '__main__':
    main()

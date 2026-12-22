"""Проверка контракта: (1) OpenAPI валиден, (2) демо-данные соответствуют схемам,
(3) правила ипотеки из mortgage-rules.json дают те же программы, что записаны в демо-данных,
(4) состав объектов соответствует правилу генерации: сетка floors*perFloor без шаблона,
эталон tools/layouts.py для корпусов с шаблоном (1.2), tools/parking.py для подземного паркинга и
цены по отделкам tools/finishes.py (1.3). Запуск: python3 tools/validate_contract.py"""
import json, sys, pathlib, yaml
from jsonschema import Draft202012Validator
from openapi_spec_validator import validate
R = pathlib.Path(__file__).resolve().parent.parent
spec = yaml.safe_load((R/'openapi.yaml').read_text(encoding='utf8'))
validate(spec); print('OK openapi валиден,', sum(len(v) for v in spec['paths'].values()), 'операций/параметров в путях')
S = spec['components']['schemas']
def check(name, obj):
    v = Draft202012Validator({'$ref': '#/components/schemas/'+name, 'components': {'schemas': S}})
    errs = sorted(v.iter_errors(obj), key=lambda e: e.path)
    if errs: raise SystemExit(f'FAIL {name}: {errs[0].message} @ {list(errs[0].path)}')
proj = json.loads((R/'seed/demo-project.json').read_text(encoding='utf8'))
check('ComplexExport', proj)
c = proj['complexes'][0]
for b in c['buildings']:
    inp = {k: b[k] for k in ['name','code','kind','frame','material','color','floors','perFloor','x','z','rot','layout','sections','sectionFloors','w','d','rampSide','rampAt','finishes'] if k in b}
    if b['kind'] == 'parking': inp['ptype'] = b.get('ptype')
    check('BuildingInput', inp)
for u in c['units']:
    check('UnitInput', {k: u[k] for k in ['status','price','area','rooms'] if k in u})
for e in c['env']: check('EnvInput', {k: e[k] for k in ['type','name','x','z','rot','w','d','floors','model'] if k in e})
for u in c['units']: check('Unit', {**u, 'complexId': c['id']})
check('FinishCatalog', json.loads((R/'finishes.json').read_text(encoding='utf8')))
check('EnvCatalog', json.loads((R/'env-catalog.json').read_text(encoding='utf8')))
print('OK демо-данные:', len(c['buildings']), 'корпуса,', len(c['units']), 'объектов,', len(c['env']), 'объектов района')
rules = json.loads((R/'mortgage-rules.json').read_text(encoding='utf8'))
OPS = {'eq': lambda a, b: a == b, 'lte': lambda a, b: a <= b, 'gte': lambda a, b: a >= b}
def eligible(u): return [p['id'] for p in rules['programs'] if all(OPS[r['op']](u[r['field']], r['value']) for r in p['all'])]
bad = [u['number'] for u in c['units'] if eligible(u) != u['mortgage']]
if bad: raise SystemExit('FAIL ипотека расходится с прототипом: ' + ', '.join(bad[:5]))
print('OK ипотечные правила воспроизводят прототип для', len(c['units']), 'объектов')
by = {}
for u in c['units']: by.setdefault(u['buildingId'], []).append(u)
sys.path.insert(0, str(R/'tools')); import layouts as LAY, parking as PK, finishes as FIN
lays = LAY.load_layouts()
res = [b for b in c['buildings'] if b['kind'] == 'residential']
for u in c['units']:
    b = next(x for x in c['buildings'] if x['id'] == u['buildingId'])
    want = FIN.annotate(dict(u), b, rules)
    assert (u['finishPrices'], u['mortgageByFinish']) == (want['finishPrices'], want['mortgageByFinish']), u['number']
for b in c['buildings']:
    us = by[b['id']]
    if b.get('layout'):
        ref = LAY.generate_units(b, lays)
        keys = ['category', 'number', 'floor', 'idx', 'rooms', 'area', 'section', 'side', 'corner', 'facade', 'plan', 'depth']
        assert [{k: u[k] for k in keys} for u in us] == [{k: u[k] for k in keys} for u in ref], f"{b['name']}: квартиры не совпадают с эталоном layouts.py"
        assert b['perFloor'] == LAY.per_floor(b, lays), b['name']
        continue
    if PK.is_generated(b):
        ref = PK.generate_parking_units(b, res, lays)
        keys = ['category', 'number', 'floor', 'idx', 'area', 'side', 'plan', 'spotType', 'nearLift']
        assert [{k: u[k] for k in keys} for u in us] == [{k: u[k] for k in keys} for u in ref], f"{b['name']}: места не совпадают с эталоном parking.py"
        assert b['geometry'] == PK.parking_geometry(b, res, lays) and b['perFloor'] == PK.per_floor(b, res, lays)
        continue
    assert len(us) == b['floors']*b['perFloor'], (b['name'], len(us))
    if b['kind'] == 'residential':
        assert sum(u['category']=='commercial' for u in us) == b['perFloor']
        assert all(u['floor'] >= 2 for u in us if u['category']=='apartment')
print('OK состав объектов: сетка floors*perFloor, корпуса с шаблоном — эталон layouts.py, подземный паркинг — parking.py, цены отделок — finishes.py')

# v1.9: каталог способов покупки и Unit.financing демо по эталону finance.py
import finance as FINANCE
cat = json.loads((R/'finance-programs.json').read_text(encoding='utf8'))
check('FinanceCatalog', cat)
FINANCE.validate_catalog(cat)
bs = {b['id']: b for b in c['buildings']}
bad = [u['number'] for u in c['units'] if u['financing'] != FINANCE.financing(cat, u, bs[u['buildingId']], c)]
if bad: raise SystemExit('FAIL financing расходится с finance.py: ' + ', '.join(bad[:5]))
fx = json.loads((R/'finance-fixtures.json').read_text(encoding='utf8'))
P = {p['id']: p for p in cat['programs']}
for case in fx['quotes']:
    inp = case['input']
    got = FINANCE.quote(P[inp['programId']], inp['price'] * 1e6, inp['dp'], inp['term'],
                        **{k: v for k, v in inp.items() if k in ('income', 'object', 'variant', 'op', 'social', 'deposit', 'finish')})
    for k, v in case['expect'].items():
        assert got.get(k) == v, (case['name'], k, got.get(k), v)
print('OK каталог /finance:', len(cat['programs']), 'программ; financing демо и', len(fx['quotes']), 'контрольных расчётов совпадают с finance.py')

# v1.10: реальная нумерация демо по эталону numbering.py
import numbering as NUM
nums = NUM.number_units(c['buildings'], c['units'])
bad = [u['number'] for u in c['units'] if {k: u.get(k) for k in ('no', 'npNo', 'label')} != nums[u['id']]]
if bad: raise SystemExit('FAIL нумерация расходится с numbering.py: ' + ', '.join(bad[:5]))
print('OK нумерация демо:', sum(u['category'] == 'apartment' for u in c['units']), 'квартир,', sum(u['category'] != 'apartment' for u in c['units']), 'нежилых')

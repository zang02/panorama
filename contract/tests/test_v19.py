"""Контракт 1.9: способы покупки — каталог /finance (contract/finance-programs.json), расчёт /finance/quote
(эталон contract/tools/finance.py, контрольные значения contract/finance-fixtures.json), стадии продаж очередей,
квоты Наурыз/Ұмай, Unit.financing, фильтры program и method, способ оплаты в заявке."""
import copy
import json
import sys

import pytest
from conftest import ROOT, schema_ok, units

sys.path.insert(0, str(ROOT / 'tools'))
import finance as F  # noqa: E402

CAT = json.loads((ROOT / 'finance-programs.json').read_text(encoding='utf8'))
FIX = json.loads((ROOT / 'finance-fixtures.json').read_text(encoding='utf8'))
SHOW = json.loads((ROOT / 'seed/showcase.json').read_text(encoding='utf8'))
PARK = next(c for c in SHOW['complexes'] if c['id'] == 'cx_arena_park')
OPTS = ('income', 'object', 'variant', 'op', 'social', 'deposit')


def ref_financing(api, cid, cat=CAT):
    c = api.get(f'/complexes/{cid}').json()
    bs = {b['id']: b for b in c['buildings']}
    return c, bs, {u['id']: F.financing(cat, u, bs[u['buildingId']], c) for u in units(api, cid)}


@pytest.fixture()
def park(api, editor_h, admin_h):
    r = api.post('/complexes/import', json={'v': 3, 'complexes': [PARK]}, headers=editor_h)
    assert r.status_code == 201, r.text
    c = r.json()
    yield c
    api.delete(f"/complexes/{c['id']}", headers=admin_h)


@pytest.fixture()
def restore_catalog(api, admin_h):
    yield
    r = api.put('/finance', json=CAT, headers=admin_h)
    assert r.status_code == 200, r.text


def test_catalog_is_file(api):
    got = api.get('/finance').json()
    schema_ok('FinanceCatalog', got)
    assert got == CAT


@pytest.mark.parametrize('case', FIX['quotes'], ids=[c['name'] for c in FIX['quotes']])
def test_quote_fixtures(api, case):
    r = api.post('/finance/quote', json=case['input'])
    assert r.status_code == 200, r.text
    q = r.json()
    schema_ok('Quote', q)
    for k, v in case['expect'].items():
        assert q.get(k) == v, (k, q.get(k), v)


def test_installment_quote(api):
    for case in FIX['installment']:
        q = api.post('/finance/quote', json=case['input']).json()
        for k, v in case['expect'].items():
            assert q.get(k) == v, (case['name'], k, q.get(k), v)


def test_quote_validation(api, cx):
    assert api.post('/finance/quote', json={'programId': 'nope', 'price': 30, 'dp': 0.2, 'term': 120}).status_code == 404
    assert api.post('/finance/quote', json={'programId': 'halyk-partner', 'unitId': 'nope', 'dp': 0.2, 'term': 120}).status_code == 404
    assert api.post('/finance/quote', json={'programId': 'halyk-partner', 'price': 30, 'dp': 1.5, 'term': 120}).status_code == 422
    assert api.post('/finance/quote', json={'programId': 'halyk-partner', 'price': 30, 'dp': 0.2}).status_code == 422
    # по объекту: цена из объекта, стадия «сдан» (Аврора) — сетка сданных
    u = next(u for u in units(api, cx['id'], category='apartment'))
    q = api.post('/finance/quote', json={'programId': 'bcc-super', 'unitId': u['id'], 'dp': 0.5, 'term': 180}).json()
    want = F.quote(next(p for p in CAT['programs'] if p['id'] == 'bcc-super'), u['price'] * 1e6, 0.5, 180, object='ready')
    assert q['monthly'] == want['monthly'] and q['priceFull'] == want['priceFull'] and q['rate'] == want['rate']


def test_demo_financing_and_stage(api, cx):
    c, bs, ref = ref_financing(api, cx['id'])
    assert all(b['salesStage'] == 'ready' for b in c['buildings']), 'Аврора сдана'
    for u in units(api, cx['id']):
        schema_ok('Unit', u)
        assert u['financing'] == ref[u['id']], u['number']
        assert 'installment' not in u['financing']['methods']
    q = [u for u in units(api, cx['id']) if 'nauryz-umay' in u['quotas']]
    assert q and all(u['category'] == 'apartment' for u in q)


def test_showcase_park_rules_and_filters(api, park):
    c, bs, ref = ref_financing(api, park['id'])
    stages = {b['phase']: b['salesStage'] for b in c['buildings']}
    assert stages == {'A': 'ddu', 'B': 'ddu', 'C': 'ddu', 'D': 'presale', 'E': 'presale'}
    assert all(b['handover'] for b in c['buildings'])
    us = units(api, park['id'])
    for u in us:
        assert u['financing'] == ref[u['id']], u['number']
        b = bs[u['buildingId']]
        progs = set(u['financing']['programs'])
        if b['salesStage'] == 'presale':  # только Алтын Банк и БЦК
            assert progs <= {p['id'] for p in CAT['programs'] if p['bank'] in ('altyn', 'bcc')}
        assert 'installment' in u['financing']['methods']
        if u['category'] in ('parking', 'storage'):
            assert u['financing'] == {'programs': [], 'methods': ['full', 'installment']}
        if u['category'] == 'commercial':
            assert progs == {'altyn-business'}
        if 'otbasy-nauryz' in progs or 'otbasy-umay' in progs:
            assert 'nauryz-umay' in u['quotas']
    for pid in ('otbasy-nauryz', 'ffb-korkem', 'altyn-onay'):
        got = {u['id'] for u in units(api, park['id'], program=pid)}
        assert got == {uid for uid, f in ref.items() if pid in f['programs']} and got, pid
    inst = units(api, park['id'], method='tradein')
    assert inst and all(u['category'] == 'apartment' for u in inst)


def test_edit_stage_quota_and_complex_programs(api, park, editor_h):
    c = api.get(f"/complexes/{park['id']}").json()
    b = next(b for b in c['buildings'] if b['phase'] == 'A' and b['kind'] == 'residential')
    body = {k: v for k, v in b.items() if k not in ('id', 'complexId', 'geometry', 'perFloor')}
    quoted = {u['number'] for u in units(api, park['id'], buildingId=b['id']) if u['quotas']}
    r = api.put(f"/buildings/{b['id']}", json={**body, 'salesStage': 'ready', 'handover': None}, headers=editor_h)
    assert r.status_code == 200, r.text
    assert r.json()['salesStage'] == 'ready'
    bu = units(api, park['id'], buildingId=b['id'])
    assert {u['number'] for u in bu if u['quotas']} == quoted, 'квоты сохраняются при правке корпуса'
    assert all('installment' not in u['financing']['methods'] for u in bu), 'сдан — без рассрочки'
    assert api.put(f"/buildings/{b['id']}", json={**body, 'handover': '2027-Q5'}, headers=editor_h).status_code == 422
    assert api.put(f"/buildings/{b['id']}", json={**body, 'salesStage': 'built'}, headers=editor_h).status_code == 422
    # квота вручную
    u = next(u for u in bu if u['category'] == 'apartment' and not u['quotas'] and u['price'] * 0.9 <= 36) if any(
        u['category'] == 'apartment' and not u['quotas'] and u['price'] * 0.9 <= 36 for u in bu) else None
    if u:
        j = api.put(f"/units/{u['id']}", json={'quotas': ['nauryz-umay']}, headers=editor_h).json()
        assert 'otbasy-nauryz' in j['financing']['programs'] and j['quotas'] == ['nauryz-umay']
    any_u = next(u for u in bu if u['category'] == 'apartment')
    assert api.put(f"/units/{any_u['id']}", json={'quotas': ['vip']}, headers=editor_h).status_code == 422
    # набор программ ЖК
    r = api.put(f"/complexes/{park['id']}", json={'name': c['name'], 'district': c['district'], 'geo': c['geo'],
                                                  'finance': {'programs': ['halyk-partner', 'altyn-onay']}}, headers=editor_h)
    assert r.status_code == 200, r.text
    assert r.json()['finance']['programs'] == ['halyk-partner', 'altyn-onay']
    for x in units(api, park['id'], category='apartment'):
        assert set(x['financing']['programs']) <= {'halyk-partner', 'altyn-onay'}
    assert api.put(f"/complexes/{park['id']}", json={'name': c['name'], 'finance': {'programs': ['nope']}}, headers=editor_h).status_code == 422
    # экспорт и импорт сохраняют стадии, сроки, квоты и набор программ
    ex = api.get(f"/complexes/{park['id']}/export", headers=editor_h).json()
    schema_ok('ComplexExport', ex)
    e = ex['complexes'][0]
    assert e['finance']['programs'] == ['halyk-partner', 'altyn-onay']
    eb = next(x for x in e['buildings'] if x['code'] == b['code'])
    assert eb['salesStage'] == 'ready' and eb['handover'] is None
    assert sum(bool(x.get('quotas')) for x in e['units']) == sum(bool(x['quotas']) for x in units(api, park['id']))


def test_put_finance_catalog(api, cx, admin_h, editor_h, restore_catalog):
    assert api.put('/finance', json=CAT).status_code == 401
    assert api.put('/finance', json=CAT, headers=editor_h).status_code == 403
    cat = copy.deepcopy(CAT)
    next(p for p in cat['programs'] if p['id'] == 'bcc-super')['enabled'] = False
    cat['programs'] = [p for p in cat['programs'] if p['id'] != 'halyk-partner']
    r = api.put('/finance', json=cat, headers=admin_h)
    assert r.status_code == 200, r.text
    assert api.get('/finance').json() == cat
    for u in units(api, cx['id'], category='apartment'):
        assert 'bcc-super' not in u['financing']['programs'] and 'halyk-partner' not in u['financing']['programs']
    assert api.post('/finance/quote', json={'programId': 'halyk-partner', 'price': 30, 'dp': 0.2, 'term': 120}).status_code == 404
    bad = copy.deepcopy(CAT)
    bad['programs'][0]['grids'][0]['rates'].pop()
    assert api.put('/finance', json=bad, headers=admin_h).status_code == 422
    bad = copy.deepcopy(CAT)
    bad['programs'][0]['bank'] = 'nobank'
    assert api.put('/finance', json=bad, headers=admin_h).status_code == 422
    bad = copy.deepcopy(CAT)
    bad['programs'].append(copy.deepcopy(bad['programs'][0]))
    assert api.put('/finance', json=bad, headers=admin_h).status_code == 422
    bad = copy.deepcopy(CAT)
    bad['programs'][0]['markup'] = 2
    assert api.put('/finance', json=bad, headers=admin_h).status_code == 422


def test_lead_with_finance(api, cx):
    uid = next(u for u in units(api, cx['id'], category='apartment'))['id']
    fin = {'method': 'mortgage', 'programId': 'halyk-partner', 'dp': 0.3, 'term': 180, 'monthly': 350000}
    r = api.post('/leads', json={'unitId': uid, 'name': 'Айгерим', 'phone': '+7 701 000 00 00', 'finance': fin})
    assert r.status_code == 201, r.text
    assert r.json()['finance'] == fin
    schema_ok('Lead', r.json())
    assert api.post('/leads', json={'unitId': uid, 'name': 'А', 'phone': '+7 701 000 00 00', 'finance': {'method': 'barter'}}).status_code == 422

import os, time, pytest, httpx
from conftest import schema_ok, units, RULES, DEMO, BASE

# ---------- служебное и вход ----------
def test_health(api):
    assert api.get('/health').json()['status'] == 'ok'

def test_login_bad_password_401(api):
    r = api.post('/auth/login', json={'email': 'admin@example.com', 'password': 'wrong'})
    assert r.status_code == 401; schema_ok('Error', r.json())

def test_me_requires_token_and_returns_role(api, admin_h, editor_h):
    assert api.get('/auth/me').status_code == 401
    me = api.get('/auth/me', headers=admin_h).json(); schema_ok('User', me); assert me['role'] == 'admin'
    assert api.get('/auth/me', headers=editor_h).json()['role'] == 'editor'

def test_mortgage_programs_match_rules_file(api):
    got = api.get('/mortgage/programs').json()
    assert [p['id'] for p in got] == [p['id'] for p in RULES['programs']]
    for p in got: schema_ok('MortgageProgram', p)

# ---------- импорт, чтение ----------
def test_import_creates_complex_with_all_objects(api, cx):
    schema_ok('Complex', cx)
    src = DEMO['complexes'][0]
    assert len(cx['buildings']) == len(src['buildings']) and len(cx['env']) == len(src['env'])
    us = units(api, cx['id']); assert len(us) == len(src['units'])
    for u in us[:20]: schema_ok('Unit', u)
    assert {u['buildingId'] for u in us} <= {b['id'] for b in cx['buildings']}, 'id корпусов должны быть заменены согласованно'

def test_public_read_without_token(api, cx):
    lst = api.get('/complexes').json()
    assert any(c['id'] == cx['id'] for c in lst)
    for c in lst: schema_ok('ComplexSummary', c)
    assert api.get(f"/complexes/{cx['id']}").status_code == 200
    assert api.get('/complexes/nope').status_code == 404

def test_units_pagination(api, cx):
    r = api.get(f"/complexes/{cx['id']}/units", params={'limit': 10, 'offset': 5}).json()
    schema_ok('UnitPage', r); assert len(r['items']) == 10 and r['total'] == len(DEMO['complexes'][0]['units']) and r['offset'] == 5

def test_units_filters(api, cx):
    allu = units(api, cx['id'])
    ap = units(api, cx['id'], category='apartment', status='free', rooms='2,3', priceMin=20, priceMax=35, floorMin=3)
    exp = [u for u in allu if u['category'] == 'apartment' and u['status'] == 'free' and u['rooms'] in (2, 3) and 20 <= u['price'] <= 35 and u['floor'] >= 3]
    assert {u['id'] for u in ap} == {u['id'] for u in exp} and exp
    ar = units(api, cx['id'], areaMin=60, areaMax=90)
    assert {u['id'] for u in ar} == {u['id'] for u in allu if 60 <= u['area'] <= 90}

def test_mortgage_filter_and_rules(api, cx):
    nz = units(api, cx['id'], mortgage='nauryz')
    assert nz and all('nauryz' in u['mortgage'] and u['category'] == 'apartment' and u['price'] <= 36 for u in nz)
    assert all(u['mortgage'] == ['bank', 'install'] for u in units(api, cx['id'], category='commercial'))

def test_units_bad_filter_422(api, cx):
    assert api.get(f"/complexes/{cx['id']}/units", params={'status': 'zzz'}).status_code == 422

# ---------- права ----------
def test_anonymous_cannot_write(api, cx):
    uid = units(api, cx['id'])[0]['id']
    assert api.put(f'/units/{uid}', json={'status': 'sold'}).status_code == 401
    assert api.post('/complexes', json={'name': 'x'}).status_code == 401
    assert api.delete(f"/complexes/{cx['id']}").status_code == 401

def test_editor_cannot_delete_complex_or_read_audit(api, cx, editor_h):
    assert api.delete(f"/complexes/{cx['id']}", headers=editor_h).status_code == 403
    assert api.get('/audit', headers=editor_h).status_code == 403

# ---------- объекты ----------
def test_unit_update_and_mortgage_override(api, cx, editor_h):
    u = next(u for u in units(api, cx['id']) if u['category'] == 'apartment' and u['status'] == 'free')
    r = api.put(f"/units/{u['id']}", json={'status': 'reserved', 'price': 99}, headers=editor_h)
    assert r.status_code == 200; j = r.json(); schema_ok('Unit', j)
    assert j['status'] == 'reserved' and j['price'] == 99 and j['mortgage'] == ['bank', 'install']  # 99 млн ₸: только банки и рассрочка
    assert api.get(f"/units/{u['id']}").json()['status'] == 'reserved'
    j = api.put(f"/units/{u['id']}", json={'mortgageOverride': ['p72025']}, headers=editor_h).json()
    assert j['mortgage'] == ['p72025'] and j['mortgageOverride'] == ['p72025']
    j = api.put(f"/units/{u['id']}", json={'mortgageOverride': None, 'price': 10}, headers=editor_h).json()
    assert j['mortgageOverride'] is None and 'nauryz' in j['mortgage']  # цена 10 <= 36 -> «Наурыз» по правилам

def test_unit_validation_and_missing(api, cx, editor_h):
    uid = units(api, cx['id'])[0]['id']
    assert api.put(f'/units/{uid}', json={'status': 'zzz'}, headers=editor_h).status_code == 422
    assert api.put(f'/units/{uid}', json={'price': -1}, headers=editor_h).status_code == 422
    assert api.put('/units/nope', json={'status': 'free'}, headers=editor_h).status_code == 404

# ---------- корпуса ----------
def _bld(**kw):
    return {'name': 'Корпус Т', 'code': 'T', 'kind': 'residential', 'frame': 'tower', 'material': 'glass', 'floors': 5, 'perFloor': 3, 'x': 0, 'z': 0, 'rot': 0, **kw}

def test_building_generation_rule(api, cx, editor_h):
    r = api.post(f"/complexes/{cx['id']}/buildings", json=_bld(), headers=editor_h)
    assert r.status_code == 201; b = r.json(); schema_ok('Building', b)
    us = [u for u in units(api, cx['id']) if u['buildingId'] == b['id']]
    assert len(us) == 15 and sum(u['category'] == 'commercial' for u in us) == 3
    assert {u['number'] for u in us if u['category'] == 'apartment'} >= {'T-201', 'T-302', 'T-503'}
    assert {u['number'] for u in us if u['category'] == 'commercial'} == {'T-К1', 'T-К2', 'T-К3'}
    p = api.post(f"/complexes/{cx['id']}/buildings", json=_bld(name='Парк', code='Q', kind='parking', floors=2, perFloor=4, ptype='underground'), headers=editor_h).json()
    pu = [u for u in units(api, cx['id']) if u['buildingId'] == p['id']]
    assert len(pu) == 8 and all(u['category'] == 'parking' for u in pu) and {u['number'] for u in pu} >= {'Q-101', 'Q-204'}

def test_building_resize_preserves_edits(api, cx, editor_h):
    b = api.post(f"/complexes/{cx['id']}/buildings", json=_bld(), headers=editor_h).json()
    u = next(u for u in units(api, cx['id']) if u['buildingId'] == b['id'] and u['number'] == 'T-201')
    api.put(f"/units/{u['id']}", json={'status': 'sold', 'price': 77}, headers=editor_h)
    r = api.put(f"/buildings/{b['id']}", json=_bld(floors=7), headers=editor_h); assert r.status_code == 200
    us = [x for x in units(api, cx['id']) if x['buildingId'] == b['id']]
    assert len(us) == 21
    kept = next(x for x in us if x['number'] == 'T-201')
    assert kept['status'] == 'sold' and kept['price'] == 77
    api.put(f"/buildings/{b['id']}", json=_bld(floors=3), headers=editor_h)
    assert len([x for x in units(api, cx['id']) if x['buildingId'] == b['id']]) == 9

def test_building_delete_removes_units(api, cx, editor_h):
    b = api.post(f"/complexes/{cx['id']}/buildings", json=_bld(), headers=editor_h).json()
    assert api.delete(f"/buildings/{b['id']}", headers=editor_h).status_code == 204
    assert not [u for u in units(api, cx['id']) if u['buildingId'] == b['id']]
    assert api.delete(f"/buildings/{b['id']}", headers=editor_h).status_code == 404

@pytest.mark.parametrize('bad', [{'floors': 0}, {'floors': 61}, {'perFloor': 0}, {'frame': 'zzz'}, {'kind': 'zzz'}, {'code': ''}])
def test_building_validation(api, cx, editor_h, bad):
    assert api.post(f"/complexes/{cx['id']}/buildings", json=_bld(**bad), headers=editor_h).status_code == 422

def test_geometry_hash_changes_only_with_geometry(api, cx, editor_h):
    h0 = cx['geometryHash']
    uid = units(api, cx['id'])[0]['id']
    api.put(f'/units/{uid}', json={'status': 'sold'}, headers=editor_h)
    assert api.get(f"/complexes/{cx['id']}").json()['geometryHash'] == h0
    b = cx['buildings'][0]
    api.put(f"/buildings/{b['id']}", json={**{k: b[k] for k in ['name', 'code', 'kind', 'floors', 'perFloor']}, 'x': b['x'] + 5}, headers=editor_h)
    assert api.get(f"/complexes/{cx['id']}").json()['geometryHash'] != h0

# ---------- район и инсталляции ----------
def test_env_installation_with_custom_css(api, cx, editor_h):
    css = '.zhk-inst{--obj-color:#ff0000;--obj-shape:cone;--obj-h:6}'
    r = api.post(f"/complexes/{cx['id']}/env", json={'type': 'installation', 'name': 'Арт-объект', 'x': 4, 'z': 5, 'css': 'css/objects/fountain.css', 'customCss': css}, headers=editor_h)
    assert r.status_code == 201; e = r.json(); schema_ok('EnvObject', e); assert e['customCss'] == css
    j = api.put(f"/env/{e['id']}", json={'type': 'installation', 'name': 'Арт', 'x': 1, 'z': 2, 'customCss': None}, headers=editor_h).json()
    assert j['name'] == 'Арт' and j['customCss'] is None
    assert api.delete(f"/env/{e['id']}", headers=editor_h).status_code == 204
    assert not any(x['id'] == e['id'] for x in api.get(f"/complexes/{cx['id']}").json()['env'])

@pytest.mark.parametrize('bad', [{'type': 'zzz'}, {'customCss': 'x' * 8001}, {'name': ''}, {'model': 'Bad Model'}, {'model': 'kenney-city-commercial/'}, {'model': 'a/' + 'b' * 120}])
def test_env_validation(api, cx, editor_h, bad):
    body = {'type': 'installation', 'name': 'a', 'x': 0, 'z': 0, **bad}
    assert api.post(f"/complexes/{cx['id']}/env", json=body, headers=editor_h).status_code == 422

def test_env_model_v11(api, cx, editor_h):
    """v1.1: объект района может ссылаться на готовую 3D-модель из каталога; поле входит в geometryHash."""
    h0 = cx['geometryHash']
    r = api.post(f"/complexes/{cx['id']}/env", json={'type': 'shop', 'name': 'Магазин', 'x': 40, 'z': -12, 'rot': 1.57, 'model': 'kenney-city-commercial/building-c'}, headers=editor_h)
    assert r.status_code == 201, r.text; e = r.json(); schema_ok('EnvObject', e)
    assert e['model'] == 'kenney-city-commercial/building-c'
    h1 = api.get(f"/complexes/{cx['id']}").json()['geometryHash']; assert h1 != h0
    j = api.put(f"/env/{e['id']}", json={'type': 'shop', 'name': 'Магазин', 'x': 40, 'z': -12, 'model': None}, headers=editor_h).json()
    assert j['model'] is None
    assert api.get(f"/complexes/{cx['id']}").json()['geometryHash'] != h1
    got = [x for x in api.get(f"/complexes/{cx['id']}").json()['env'] if x['id'] == e['id']][0]
    assert got.get('model') is None
    ex = api.get(f"/complexes/{cx['id']}/export", headers=editor_h).json()
    assert any(x.get('name') == 'Магазин' for x in ex['complexes'][0]['env'])

def test_complexes_list_stable_order_v11(api, admin_h):
    """v1.1: список ЖК упорядочен по названию (при равных — по id) и не меняется от правок."""
    tag = os.urandom(3).hex()
    a = api.post('/complexes', json={'name': f'ЖК А {tag}'}, headers=admin_h); assert a.status_code == 201, a.text
    b = api.post('/complexes', json={'name': f'ЖК Б {tag}'}, headers=admin_h); assert b.status_code == 201, b.text
    a, b = a.json(), b.json()
    try:
        order = lambda: [c['id'] for c in api.get('/complexes').json() if c['id'] in (a['id'], b['id'])]
        assert order() == [a['id'], b['id']]
        r = api.post(f"/complexes/{a['id']}/env", json={'type': 'park', 'name': 'Сквер', 'x': 0, 'z': 0}, headers=admin_h)
        assert r.status_code == 201, r.text
        assert order() == [a['id'], b['id']], 'правка ЖК не должна менять его место в списке'
    finally:
        for c in (a, b): api.delete(f"/complexes/{c['id']}", headers=admin_h)

# ---------- заявки ----------
def test_leads(api, cx, editor_h):
    uid = units(api, cx['id'])[0]['id']
    r = api.post('/leads', json={'unitId': uid, 'name': 'Иван', 'phone': '+7 700 000 00 00', 'comment': 'позвоните'})
    assert r.status_code == 201; schema_ok('Lead', r.json()); assert r.json()['complexId'] == cx['id']
    assert api.post('/leads', json={'unitId': 'nope', 'name': 'Иван', 'phone': '+7 700 000 00 00'}).status_code == 404
    assert api.post('/leads', json={'unitId': uid, 'name': '', 'phone': '1'}).status_code == 422
    assert api.get('/leads').status_code == 401
    assert any(x['id'] == r.json()['id'] for x in api.get('/leads', params={'complexId': cx['id']}, headers=editor_h).json())

# ---------- файлы ----------
def test_assets_upload_list_delete(api, cx, editor_h):
    css = b'.zhk-inst{--obj-color:#0f0}'
    r = api.post(f"/complexes/{cx['id']}/assets", data={'kind': 'css'}, files={'file': ('mine.css', css, 'text/css')}, headers=editor_h)
    assert r.status_code == 201; a = r.json(); schema_ok('Asset', a); assert a['size'] == len(css) and a['kind'] == 'css'
    assert api.get(a['url']).status_code in (200, 307) or api.get(a['url'].lstrip('/')).status_code == 200
    assert any(x['id'] == a['id'] for x in api.get(f"/complexes/{cx['id']}/assets", params={'kind': 'css'}).json())
    glb = b'glTF' + (2).to_bytes(4, 'little') + (12).to_bytes(4, 'little')
    assert api.post(f"/complexes/{cx['id']}/assets", data={'kind': 'model'}, files={'file': ('m.glb', glb, 'model/gltf-binary')}, headers=editor_h).status_code == 201
    assert api.post(f"/complexes/{cx['id']}/assets", data={'kind': 'css'}, files={'file': ('evil.exe', b'MZ', 'application/octet-stream')}, headers=editor_h).status_code == 415
    assert api.post(f"/complexes/{cx['id']}/assets", data={'kind': 'css'}, files={'file': ('a.css', css, 'text/css')}).status_code == 401
    assert api.delete(f"/assets/{a['id']}", headers=editor_h).status_code == 204

# ---------- рендер ----------
def _abs(url):
    """manifestUrl и url ассетов — абсолютные; на всякий случай поддерживаем и путь от корня сайта."""
    if url.startswith('http'): return url
    from urllib.parse import urlsplit
    b = urlsplit(BASE); return f"{b.scheme}://{b.netloc}{url}"

def test_render_jobs_list_public_v11(api, cx):
    r = api.get(f"/complexes/{cx['id']}/render-jobs")
    assert r.status_code == 200 and isinstance(r.json(), list)
    assert api.get('/complexes/nope/render-jobs').status_code == 404

@pytest.mark.parametrize('bad', [{'kind': 'zzz'}, {'kind': 'frames', 'quality': 'ultra'}, {}])
def test_render_input_validation_v11(api, cx, editor_h, bad):
    assert api.post(f"/complexes/{cx['id']}/render-jobs", json=bad, headers=editor_h).status_code == 422

@pytest.mark.skipif(os.environ.get('ZHK_SKIP_RENDER') == '1', reason='ZHK_SKIP_RENDER=1')
def test_render_job_lifecycle(api, cx, editor_h):
    r = api.post(f"/complexes/{cx['id']}/render-jobs", json={'kind': 'frames', 'quality': 'preview'}, headers=editor_h)
    if r.status_code == 501: pytest.skip('стек не реализует серверный рендер (допустимо, но отмечается в сравнении)')
    assert r.status_code == 202, r.text; j = r.json(); schema_ok('RenderJob', j)
    assert j['state'] in ('queued', 'running') and j.get('quality', 'preview') == 'preview'
    assert api.post(f"/complexes/{cx['id']}/render-jobs", json={'kind': 'frames'}).status_code == 401
    for _ in range(120):
        s = api.get(f"/render-jobs/{j['id']}", headers=editor_h).json()
        if s['state'] in ('done', 'failed'): break
        time.sleep(2)
    assert s['state'] == 'done', s; assert s['geometryHash'] == api.get(f"/complexes/{cx['id']}").json()['geometryHash']
    schema_ok('RenderJob', s); assert s.get('progress', 1) == 1
    assert any(a['kind'] == 'render' for a in api.get(f"/complexes/{cx['id']}/assets").json())
    # v1.1: задача видна в публичном списке, манифест и кадры доступны
    jobs = api.get(f"/complexes/{cx['id']}/render-jobs").json()
    assert any(x['id'] == j['id'] and x['state'] == 'done' for x in jobs)
    for x in jobs: schema_ok('RenderJob', x)
    assert s['manifestUrl'], 'v1.1: у готовой задачи должен быть manifestUrl'
    m = httpx.get(_abs(s['manifestUrl']), timeout=30); assert m.status_code == 200, m.text
    man = m.json(); assert man['w'] > 0 and man['h'] > 0 and man['list'] and man['frames'] >= 1
    assert man['hash'] == s['geometryHash']
    fr = man['list'][0]; assert {'e', 'i', 'az', 'el', 'img', 'units'} <= set(fr)
    img = httpx.get(_abs(fr['img']), timeout=30); assert img.status_code == 200 and img.headers['content-type'].startswith('image/')
    ids = {u['id'] for u in units(api, cx['id'])}
    seen = {uid for f in man['list'] for uid in f['units']}
    assert seen and seen <= ids, 'полигоны должны ссылаться на квартиры этого ЖК'
    poly = next(iter(man['list'][0]['units'].values()), None) or next(p for f in man['list'] for p in f['units'].values())
    assert len(poly) >= 3 and all(0 <= x <= man['w'] and 0 <= y <= man['h'] for x, y in poly)

# ---------- экспорт, журнал, удаление ----------
def test_export_roundtrip(api, cx, editor_h):
    ex = api.get(f"/complexes/{cx['id']}/export", headers=editor_h).json(); schema_ok('ComplexExport', ex)
    again = api.post('/complexes/import', json=ex, headers=editor_h)
    assert again.status_code == 201
    try:
        assert len(units(api, again.json()['id'])) == len(units(api, cx['id']))
    finally:
        pass

def test_audit_records_writes(api, cx, editor_h, admin_h):
    uid = units(api, cx['id'])[0]['id']
    api.put(f'/units/{uid}', json={'status': 'sold'}, headers=editor_h)
    log = api.get('/audit', params={'complexId': cx['id'], 'limit': 50}, headers=admin_h).json()
    for e in log: schema_ok('AuditEntry', e)
    assert any(e['entity'] == 'unit' and e['entityId'] == uid and e['action'] == 'update' and e['user'] == 'editor@example.com' for e in log)

def test_admin_delete_complex_cascades(api, editor_h, admin_h):
    from conftest import DEMO
    c = api.post('/complexes/import', json=DEMO, headers=editor_h).json()
    assert api.delete(f"/complexes/{c['id']}", headers=admin_h).status_code == 204
    assert api.get(f"/complexes/{c['id']}").status_code == 404
    assert api.get(f"/complexes/{c['id']}/units").status_code == 404

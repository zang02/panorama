"""Контрактные тесты: одни и те же проверки для любого стека. Сервер должен быть запущен и засеян пользователями.
  ZHK_BASE_URL            по умолчанию http://127.0.0.1:8000/api/v1
  ZHK_ADMIN_EMAIL/PASSWORD, ZHK_EDITOR_EMAIL/PASSWORD — учётки (бэкенд создаёт их при первом запуске из тех же переменных)
  ZHK_SKIP_RENDER=1       пропустить тесты серверного рендера
"""
import os, json, pathlib, pytest, httpx, yaml
from jsonschema import Draft202012Validator

ROOT = pathlib.Path(__file__).resolve().parent.parent
BASE = os.environ.get('ZHK_BASE_URL', 'http://127.0.0.1:8000/api/v1').rstrip('/')
SPEC = yaml.safe_load((ROOT/'openapi.yaml').read_text(encoding='utf8'))
RULES = json.loads((ROOT/'mortgage-rules.json').read_text(encoding='utf8'))
DEMO = json.loads((ROOT/'seed/demo-project.json').read_text(encoding='utf8'))

def schema_ok(name, obj):
    v = Draft202012Validator({'$ref': '#/components/schemas/'+name, 'components': SPEC['components']})
    errs = list(v.iter_errors(obj))
    assert not errs, f'{name}: {errs[0].message} @ {list(errs[0].path)}'

def _login(email, password):
    r = httpx.post(BASE+'/auth/login', json={'email': email, 'password': password}, timeout=20)
    assert r.status_code == 200, f'вход {email}: {r.status_code} {r.text}'
    return r.json()['token']

@pytest.fixture(scope='session')
def admin_h():
    return {'Authorization': 'Bearer ' + _login(os.environ.get('ZHK_ADMIN_EMAIL', 'admin@example.com'), os.environ.get('ZHK_ADMIN_PASSWORD', 'admin12345'))}

@pytest.fixture(scope='session')
def editor_h():
    return {'Authorization': 'Bearer ' + _login(os.environ.get('ZHK_EDITOR_EMAIL', 'editor@example.com'), os.environ.get('ZHK_EDITOR_PASSWORD', 'editor12345'))}

@pytest.fixture(scope='session')
def api():
    with httpx.Client(base_url=BASE, timeout=30) as c:
        yield c

@pytest.fixture()
def cx(api, editor_h, admin_h):
    """Свежий ЖК, импортированный из демо-данных; удаляется после теста."""
    r = api.post('/complexes/import', json=DEMO, headers=editor_h)
    assert r.status_code == 201, r.text
    c = r.json()
    yield c
    api.delete(f"/complexes/{c['id']}", headers=admin_h)

def units(api, cid, **q):
    out, off = [], 0
    while True:
        r = api.get(f'/complexes/{cid}/units', params={**q, 'limit': 500, 'offset': off})
        assert r.status_code == 200, r.text
        j = r.json(); out += j['items']; off += 500
        if off >= j['total']: return out

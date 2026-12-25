"""Демо-сборка без сервера (VITE_DEMO=1 → web/dist-demo): открывается из подпапки статического хостинга, работает без сети, правки хранит на устройстве.
Сборка: cd web && VITE_DEMO=1 npm run build. Без неё тесты пропускаются."""
import functools
import http.server
import json
import pathlib
import threading

import pytest
from playwright.sync_api import expect

DIST = pathlib.Path(__file__).resolve().parents[2] / 'web' / 'dist-demo'
pytestmark = pytest.mark.skipif(not (DIST / 'demo' / 'complexes.json').exists(), reason='нет web/dist-demo')


@pytest.fixture(scope='module')
def site(tmp_path_factory):
    root = tmp_path_factory.mktemp('pages')
    (root / 'panorama').symlink_to(DIST)
    h = functools.partial(type('H', (http.server.SimpleHTTPRequestHandler,), {'log_message': lambda *a: None}), directory=str(root))
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), h)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield f'http://127.0.0.1:{srv.server_port}/panorama/'
    srv.shutdown()


@pytest.fixture()
def phone(browser):
    ctx = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=1, is_mobile=True, has_touch=True, locale='ru-RU', reduced_motion='reduce')
    pg = ctx.new_page()
    pg.errors, pg.bad = [], []
    pg.on('pageerror', lambda e: pg.errors.append(str(e)))
    pg.on('response', lambda r: r.status >= 400 and pg.bad.append(r.url))
    pg.on('console', lambda m: 'Модель не загрузилась' in m.text and pg.bad.append(m.text))
    yield pg
    ctx.close()


def ready(p):
    p.wait_for_selector('[data-testid=showcase][data-ready="1"]', timeout=120_000)


def test_demo_snapshot_matches_api(api):
    """Снимок данных не отстал от сида: те же ЖК и то же число помещений. Разошлось — python3 web/scripts/demo_snapshot.py."""
    demo = {c['name']: c['unitCount'] for c in json.loads((DIST / 'demo' / 'complexes.json').read_text(encoding='utf-8'))}
    live = {c['name']: c['unitCount'] for c in api.get('/complexes').json()}
    assert demo == live


def test_demo_lead_admin_offline(phone, site):
    p = phone
    p.goto(site)
    ready(p)
    assert p.evaluate('async()=>!!(await navigator.serviceWorker.ready).active')
    p.reload()                                                                # со второй загрузки файлы кладёт в кэш service worker
    ready(p)
    uid = p.evaluate("()=>{const s=__showcase.getState();const u=s.units.find(u=>u.status==='free'&&u.category==='apartment');s.select(u.id);return u.id}")
    p.get_by_test_id('lead-name').fill('Проверка')
    p.get_by_test_id('lead-phone').fill('+7 700 000 00 00')
    p.locator('[data-testid=lead-form] button[type=submit]').tap()
    p.wait_for_function("()=>JSON.parse(localStorage.getItem('zhk-demo-v1')||'{}').leads?.length===1")
    p.goto(site + '#/admin/leads')
    p.get_by_test_id('demo-login').tap()
    p.goto(site + '#/admin/leads')
    expect(p.get_by_text('Проверка')).to_be_visible()
    r = p.evaluate("""async id=>{const j=(m,u,b)=>fetch(u,{method:m,headers:{'Content-Type':'application/json'},body:b&&JSON.stringify(b)});
      const a=await j('PUT','/api/v1/units/'+id,{status:'sold'}),c=await j('POST','/api/v1/complexes',{name:'x'});return [a.status,(await a.json()).status,c.status,(await c.json()).error.message]}""", uid)
    assert r[:3] == [200, 'sold', 501] and 'сервер' in r[3]
    assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
    p.context.set_offline(True)
    p.goto(site)
    p.reload()
    ready(p)
    assert p.evaluate("id=>__showcase.getState().unitById.get(id).status", uid) == 'sold', 'правка сохранилась на устройстве, приложение открылось без сети'
    assert not p.errors and not p.bad, (p.errors, p.bad)

"""Вариант B (облёт): манифест последнего готового рендера из API, плашка «рендер устарел», пустое состояние."""
import json
import struct
import zlib
from conftest import SITE
from proto_helpers import PROTO, LOAD_TIMEOUT, cx, all_units  # noqa: F401

W, H = 640, 360
VARIANT = PROTO + 'variants/b-flyby/flyby.html'


def _png(w=W, h=H, rgb=(40, 60, 90)):
    """Однотонный PNG без внешних библиотек."""
    raw = b''.join(b'\x00' + bytes(rgb) * w for _ in range(h))
    def chunk(t, d):
        c = struct.pack('>I', len(d)) + t + d
        return c + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b'')


def _manifest(cx_id, units, geometry_hash):
    """Манифест в формате renderer-api.md: 2 кадра, у каждого по 6 полигонов реальных квартир."""
    ids = [u['id'] for u in units if u['category'] == 'apartment'][:6]
    def polys(shift):
        return {i: [[40 + k * 90 + shift, 100], [120 + k * 90 + shift, 100], [120 + k * 90 + shift, 160], [40 + k * 90 + shift, 160]] for k, i in enumerate(ids)}
    base = SITE + '/fixture/'
    return {'complexId': cx_id, 'name': 'Аврора', 'hash': geometry_hash, 'w': W, 'h': H, 'frames': 2, 'elevs': [28],
            'unitsTotal': len(units), 'renderedAt': '2026-12-12T10:00:00Z', 'stats': {'engine': 'тест', 'frameCount': 2, 'polygons': 12},
            'list': [{'e': 0, 'i': i, 'az': i * 180.0, 'el': 28.0, 'img': f'{base}f{i}.png', 'units': polys(i * 5), 'v': {k: 1 for k in ids}} for i in range(2)]}


def _mock_render(page, cx_id, units, jobs, geometry_hash='x'):
    manifest = _manifest(cx_id, units, geometry_hash)
    png = _png()
    page.route('**/fixture/manifest.json*', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps(manifest)))
    page.route('**/fixture/f*.png', lambda r: r.fulfill(status=200, content_type='image/png', body=png))
    page.route(f'**/api/v1/complexes/{cx_id}/render-jobs', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps(jobs)))


def _job(cx_id, state='done', kind='frames', geometry_hash='x', jid='job1'):
    return {'id': jid, 'complexId': cx_id, 'kind': kind, 'state': state, 'geometryHash': geometry_hash, 'quality': 'preview', 'progress': 1,
            'createdAt': '2026-12-12T10:00:00Z', 'finishedAt': '2026-12-12T10:01:00Z',
            'manifestUrl': SITE + '/fixture/manifest.json' if state == 'done' else None, 'error': None}


def _open(page):
    page.goto(VARIANT)
    page.wait_for_function('window.__ready', timeout=LOAD_TIMEOUT)


def test_flyby_uses_latest_done_frames_job(page, api, cx, all_units):
    gh = api.get(f"/complexes/{cx['id']}").json()['geometryHash']
    jobs = [_job(cx['id'], 'running', jid='new'), _job(cx['id'], 'done', 'panos', gh, 'pn'), _job(cx['id'], 'done', 'frames', gh, 'ok'), _job(cx['id'], 'done', 'frames', 'old', 'older')]
    _mock_render(page, cx['id'], all_units, jobs, gh)
    _open(page)
    assert page.get_attribute('#mode', 'data-mode') == 'api'
    assert page.evaluate('window.__fly.state.job') == 'ok'
    page.wait_for_selector('#ov polygon')
    assert page.locator('#ov polygon').count() == 6
    assert page.is_hidden('#banner') and page.is_hidden('#empty')
    # канва нарисована кадром манифеста (однотонный фон)
    page.wait_for_function("() => { const d = document.getElementById('cv').getContext('2d').getImageData(5, 5, 1, 1).data; return d[2] > 80 && d[2] < 100; }")
    # переключение кадра меняет полигоны
    page.click('#next')
    assert 'Кадр 2/2' in page.inner_text('#hud')
    # клик по полигону открывает карточку квартиры
    page.locator('#ov polygon').first.dispatch_event('pointerdown')
    page.evaluate("() => document.querySelector('#ov polygon').dispatchEvent(new PointerEvent('pointerup', {bubbles: true}))")
    page.wait_for_selector('#card .t1')


def test_flyby_stale_render_banner(page, api, cx, all_units):
    _mock_render(page, cx['id'], all_units, [_job(cx['id'], 'done', 'frames', 'устаревший-хэш')])
    _open(page)
    page.wait_for_selector('#ov polygon')
    assert page.is_visible('#banner')
    assert 'устарел' in page.inner_text('#banner')
    assert page.evaluate('window.__fly.state.stale') is True


def test_flyby_empty_state_without_render(page, api, cx, all_units):
    _mock_render(page, cx['id'], all_units, [_job(cx['id'], 'running'), _job(cx['id'], 'done', 'panos', 'x')])
    _open(page)
    assert page.is_visible('#empty')
    assert 'нет готового рендера' in page.inner_text('#emptyWhy')
    assert page.is_visible('#toAdmin') and page.get_attribute('#toAdmin', 'href').endswith('admin.html')
    assert page.is_hidden('#emptyDemo')


def test_flyby_demo_mode(page):
    page.route('**/api/v1/health', lambda r: r.fulfill(status=404, content_type='application/json', body='{}'))
    _open(page)
    assert page.get_attribute('#mode', 'data-mode') == 'demo'
    page.wait_for_selector('#ov polygon', timeout=30_000)  # готовые кадры из polygons/<id>.json

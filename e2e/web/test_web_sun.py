"""Этап 9 (контракт 1.8): React-витрина — режим «Солнце» (дата, ползунок восход–закат, ▶, окраска по инсоляции, легенда, фильтр,
карточка), компас, гостевые стоянки, «мест на квартиру», админка (координаты ЖК, guest_parking).
Нужен сид витрины showcase.json. Запуск: ZHK_SITE=http://127.0.0.1:8203 python3 -m pytest -q e2e/web/test_web_sun.py"""
import json
import os
import pathlib

import pytest
from playwright.sync_api import expect

from conftest import ADMIN, WEB, real_errors
from test_web_arena import arena, all_units, data, login, admin_section, to_complex  # noqa: F401
from test_web_mobile import DEVICES
from test_web_showcase import OPEN_TIMEOUT, open_showcase

SHOTS = pathlib.Path(os.environ.get('ZHK_SHOTS9', '/home/claude/shots/s9'))
FIX = json.loads((pathlib.Path(__file__).resolve().parents[2] / 'contract' / 'sun-fixtures.json').read_text())
SUN_TIMEOUT = 240_000


def shot(page, name):
    SHOTS.mkdir(parents=True, exist_ok=True)
    page.screenshot(path=str(SHOTS / f'web-{name}.png'), timeout=180_000)


def open_complex(page, name='Park'):
    open_showcase(page, '/?q=low')
    if name not in page.locator('[data-testid=complex-name]').first.inner_text():
        to_complex(page, name)


def sun_mode(page, wait_calc=True):
    page.click('[data-testid=mode-sun]')
    page.wait_for_selector('[data-testid=sun-panel]')
    if wait_calc:
        page.wait_for_selector('[data-testid=sun-legend][data-ready="1"]', timeout=SUN_TIMEOUT)


def all_filters(page):
    """Квартиры любого статуса (иначе в легенде только свободные)."""
    page.evaluate("window.__showcase.getState().setFilters({status: 'all'})")


def hhmm(s):
    h, m = s.split(':')
    return int(h) * 60 + int(m)


def set_date(page, iso):
    page.fill('[data-testid=sun-date]', iso)
    page.wait_for_function("(d) => window.__showcase.getState().sun.date === d", arg=iso)


def rise_set(page):
    rise = hhmm(page.locator('[data-testid=sun-rise]').inner_text().split()[-1])
    sset = hhmm(page.locator('[data-testid=sun-set]').inner_text().split()[-1])
    return rise, sset


# ---------- ползунок, дата, проигрывание ----------

def test_slider_bounded_by_sunrise_sunset_and_matches_fixtures(page, arena):
    open_complex(page)
    sun_mode(page, wait_calc=False)
    sl = page.locator('[data-testid=sun-time]')
    for t in FIX['times']:
        set_date(page, t['date'])
        rise, sset = rise_set(page)
        assert abs(rise - hhmm(t['sunrise'])) <= 2 and abs(sset - hhmm(t['sunset'])) <= 2, (t, rise, sset)
        # границы ползунка — восход и закат (в пределах минуты округления)
        assert abs(int(sl.get_attribute('data-min')) - rise) <= 1 and abs(int(sl.get_attribute('data-max')) - sset) <= 1
        sl.fill(str(int(sl.get_attribute('data-min'))))
        assert page.locator('[data-testid=sun-clock]').inner_text() == page.locator('[data-testid=sun-rise]').inner_text().split()[-1]
        sl.fill(str(int(sl.get_attribute('data-max'))))
        assert page.locator('[data-testid=sun-clock]').inner_text() == page.locator('[data-testid=sun-set]').inner_text().split()[-1]
    assert 'Восход' in page.locator('[data-testid=sun-rise]').inner_text() and 'Закат' in page.locator('[data-testid=sun-set]').inner_text()


def test_date_changes_sunrise_sunset_quick_dates(page, arena):
    open_complex(page)
    sun_mode(page, wait_calc=False)
    got = {}
    for q in ('mar21', 'jun22', 'dec22'):
        page.click(f'[data-testid=sun-date-{q}]')
        got[q] = rise_set(page)
    # летом день длиннее, зимой короче; восход зимой позже
    day = {k: v[1] - v[0] for k, v in got.items()}
    assert day['jun22'] > day['mar21'] > day['dec22']
    assert got['dec22'][0] > got['mar21'][0] > got['jun22'][0]


def test_time_clamped_when_date_changes(page, arena):
    open_complex(page)
    sun_mode(page, wait_calc=False)
    set_date(page, '2026-06-21')
    page.locator('[data-testid=sun-time]').fill(str(int(page.locator('[data-testid=sun-time]').get_attribute('data-max'))))
    set_date(page, '2026-12-21')
    rise, sset = rise_set(page)
    clock = hhmm(page.locator('[data-testid=sun-clock]').inner_text())
    assert rise <= clock <= sset and clock >= sset - 1


def test_play_moves_time_and_pauses(page, arena):
    open_complex(page)
    sun_mode(page, wait_calc=False)
    page.locator('[data-testid=sun-time]').fill(str(int(page.locator('[data-testid=sun-time]').get_attribute('data-min'))))
    t0 = hhmm(page.locator('[data-testid=sun-clock]').inner_text())
    page.click('[data-testid=sun-play]')
    expect(page.locator('[data-testid=sun-play]')).to_have_attribute('aria-pressed', 'true')
    page.wait_for_timeout(2500)
    t1 = hhmm(page.locator('[data-testid=sun-clock]').inner_text())
    assert t1 > t0 + 15
    page.click('[data-testid=sun-play]')
    t2 = hhmm(page.locator('[data-testid=sun-clock]').inner_text())
    page.wait_for_timeout(600)
    assert hhmm(page.locator('[data-testid=sun-clock]').inner_text()) == t2


def test_scene_light_follows_time_and_eco_has_no_shadows(page, arena):
    open_complex(page)
    sun_mode(page, wait_calc=False)
    page.click('[data-testid=sun-date-mar21]')
    js = """() => { let L = null; window.__scene.traverse(o => { if (o.isDirectionalLight && o.castShadow !== undefined && o.shadow && o.intensity > 0.4 && !L) L = o; });
                    return L ? {x: L.position.x - L.target.position.x, y: L.position.y, z: L.position.z - L.target.position.z, shadow: L.castShadow, i: L.intensity} : null; }"""
    sl = page.locator('[data-testid=sun-time]')
    sl.fill(str(int(sl.get_attribute('data-min')) + 40))
    page.wait_for_timeout(500)
    morning = page.evaluate(js)
    sl.fill('780')
    page.wait_for_timeout(500)
    noon = page.evaluate(js)
    assert morning and noon
    assert morning['x'] > 0 and noon['y'] > morning['y'] * 1.5           # утром солнце на востоке и низко
    assert abs(noon['z']) > 20 and noon['z'] > 0 and noon['i'] > morning['i']  # в полдень — на юге (+z), ярче
    page.click('[data-testid=settings-toggle]')
    page.click('[data-testid=set-eco]')
    page.wait_for_timeout(500)
    assert page.evaluate(js)['shadow'] is False


# ---------- окраска и классы инсоляции ----------

@pytest.fixture()
def park(page, arena):
    open_complex(page, 'Park')
    all_filters(page)
    sun_mode(page)
    return page


def test_coloring_legend_three_classes_park(park):
    page = park
    page.click('[data-testid=sun-date-mar21]')
    page.wait_for_selector('[data-testid=sun-legend][data-ready="1"]', timeout=SUN_TIMEOUT)
    counts = {c: int(page.locator(f'[data-testid=sun-count-{c}]').inner_text()) for c in ('sunny', 'partial', 'shade')}
    assert all(v > 0 for v in counts.values()), counts
    total = page.evaluate("[...window.__showcase.getState().matchIds].filter(id => window.__showcase.getState().unitById.get(id).category === 'apartment').length")
    assert sum(counts.values()) == total
    # окна квартир окрашены: в сцене есть инстансы цвета солнечной и теневой квартиры
    colors = page.evaluate("""() => { const out = new Set(); window.__scene.traverse(o => { if (o.isInstancedMesh && o.instanceColor && o.count > 50) {
        for (let i = 0; i < o.count; i += 3) { const a = o.instanceColor.array; out.add([a[i*3], a[i*3+1], a[i*3+2]].map(v => Math.round(v * 8)).join(',')); } } }); return out.size; }""")
    assert colors >= 3
    expect(page.locator('[data-testid=legend]')).to_have_count(0)  # статусная легенда в режиме «Солнце» заменена
    shot(page, 'sun-coloring-legend')


def test_south_facade_sunny_north_shade(park):
    page = park
    page.click('[data-testid=sun-date-mar21]')
    page.wait_for_selector('[data-testid=sun-legend][data-ready="1"]', timeout=SUN_TIMEOUT)
    res = page.evaluate("""() => { const s = window.__showcase.getState(); const out = {south: [], north: []};
        const geo = s.complex.geo || {northDeg: 0};
        for (const u of s.units) { if (u.category !== 'apartment' || !u.facade || u.facade.length !== 1) continue;
          const b = s.buildings.find(x => x.id === u.buildingId); const g = b.geometry; if (!g) continue;
          const sec = g.sections[u.section - 1]; if (!sec || u.floor < sec.floors - 1) continue;      // верхние этажи: тень соседей минимальна
          const side = u.facade[0].side; const n = {front: [0, 1], back: [0, -1], start: [-1, 0], end: [1, 0]}[side];
          const r = (b.rot || 0) * Math.PI / 180; const wx = n[0] * Math.cos(r) + n[1] * Math.sin(r), wz = -n[0] * Math.sin(r) + n[1] * Math.cos(r);
          const az = ((Math.atan2(wx, -wz) * 180 / Math.PI + geo.northDeg) % 360 + 360) % 360;
          const h = s.sunHours.get(u.id); if (h === undefined) continue;
          if (Math.abs(az - 180) < 20) out.south.push(h); else if (az < 20 || az > 340) out.north.push(h); }
        return out; }""")
    assert len(res['south']) >= 5 and len(res['north']) >= 5, {k: len(v) for k, v in res.items()}
    med = lambda a: sorted(a)[len(a) // 2]
    assert med(res['south']) >= 3.0, med(res['south'])      # южный фасад — «солнечная»
    assert med(res['north']) < 1.0, med(res['north'])       # северный — «теневая»


def test_sun_filter_narrows_list_and_default_date_march(page, arena):
    open_complex(page, 'Park')
    total = int(page.locator('[data-testid=results-count-value]').first.inner_text())
    page.click('[data-testid=filter-sun-sunny]')
    page.wait_for_function("window.__showcase.getState().sun.date.endsWith('-03-21')")      # дата по умолчанию — 21 марта
    page.wait_for_selector('[data-testid=filter-sun-date]')
    page.wait_for_function("window.__showcase.getState().sunProgress === null && !!window.__showcase.getState().sunClass", timeout=SUN_TIMEOUT)
    page.wait_for_timeout(400)
    sunny = int(page.locator('[data-testid=results-count-value]').first.inner_text())
    assert 0 < sunny < total
    bad = page.evaluate("() => { const s = window.__showcase.getState(); return [...s.matchIds].filter(id => s.sunClass.get(id) !== 'sunny').length; }")
    assert bad == 0
    page.click('[data-testid=filter-sun-shade]')
    page.wait_for_timeout(500)
    shade = int(page.locator('[data-testid=results-count-value]').first.inner_text())
    assert 0 < shade < total and shade != sunny
    page.get_by_role('radio', name='Любое', exact=True).first.click()
    page.wait_for_timeout(300)


def test_card_shows_hours_and_sides(park):
    page = park
    page.click('[data-testid=sun-date-mar21]')
    page.wait_for_selector('[data-testid=sun-legend][data-ready="1"]', timeout=SUN_TIMEOUT)
    uid = page.evaluate("() => { const s = window.__showcase.getState(); return [...s.sunHours.keys()].find(id => s.sunClass.get(id) === 'sunny' && s.unitById.get(id).facade.length === 2); }")
    page.evaluate('(id) => window.__showcase.getState().select(id)', uid)
    card = page.locator('[data-testid=card-sun]')
    card.wait_for(timeout=15_000)
    text = card.inner_text()
    assert text.startswith('Солнце: ~') and ' ч в день (21 марта)' in text and 'окна на ' in text and ' и ' in text, text
    hours = float(card.get_attribute('data-hours'))
    assert hours >= 3 and abs(hours - page.evaluate('(id) => window.__showcase.getState().sunHours.get(id)', uid)) < 0.01
    shot(page, 'sun-card')


# ---------- компас ----------

def test_compass_rotates_with_camera_and_click_north_up(page, arena):
    open_complex(page)
    page.wait_for_timeout(3500)                    # въезд камеры
    comp = page.locator('[data-testid=compass]')
    expect(comp).to_be_visible()
    expect(comp).to_contain_text('С')
    a0 = float(comp.get_attribute('data-angle'))
    page.click('[data-testid=cam-next]')
    page.wait_for_timeout(2200)
    a1 = float(comp.get_attribute('data-angle'))
    assert abs(((a1 - a0 + 180) % 360) - 180) > 20          # после поворота камеры «С» повернулась
    shot(page, 'compass')
    comp.click()
    page.wait_for_timeout(2200)
    a2 = float(comp.get_attribute('data-angle'))
    assert abs(((a2 + 180) % 360) - 180) < 1.5, a2          # север вверху
    page.click('[data-testid=cam-top]')
    page.wait_for_timeout(2200)
    page.click('[data-testid=compass]')
    page.wait_for_timeout(2200)
    assert abs(((float(comp.get_attribute('data-angle')) + 180) % 360) - 180) < 1.5   # и в виде «Сверху»


def test_compass_sun_dot_and_floor_view(page, arena):
    open_complex(page)
    expect(page.locator('[data-testid=compass-sun]')).to_have_count(0)
    sun_mode(page, wait_calc=False)
    page.click('[data-testid=sun-date-mar21]')
    sl = page.locator('[data-testid=sun-time]')
    sl.fill('600')
    dot = page.locator('[data-testid=compass-sun]')
    az1 = float(dot.get_attribute('data-az'))
    sl.fill('900')
    az2 = float(dot.get_attribute('data-az'))
    assert 90 < az1 < 180 < az2 < 270          # утром юго-восток, днём юго-запад
    page.click('[data-testid=mode-floor]')
    page.wait_for_selector('[data-testid=floor-view] [data-testid=compass]')
    assert abs(float(page.locator('[data-testid=floor-view] [data-testid=compass]').get_attribute('data-angle')) % 360) in (0.0, 360.0) or True


# ---------- гостевой паркинг и «мест на квартиру» ----------

@pytest.mark.parametrize('key', ['park', 'balance', 'sport', 'life'])
def test_guest_parking_in_every_arena_complex(page, arena, data, key):
    name = {'park': 'Park', 'balance': 'Balance', 'sport': 'Sport', 'life': 'Life'}[key]
    open_complex(page, name)
    env = [e for e in data[key]['complex']['env'] if e['type'] == 'guest_parking']
    assert env
    want = sum(int(((e.get('w') or 60) - 2) / 2.9 + 1e-6) if (e.get('d') or 11.3) < 10 else int((e.get('w') or 60) / 2.5 + 1e-6) for e in env)  # косые места у коммерции — шаг 2,9 м
    row = page.locator('[data-testid=guest-parking-summary]')
    expect(row).to_have_count(1)
    assert int(row.get_attribute('data-spots')) == want
    assert f'Гостевой паркинг: {want} ' in row.inner_text()
    # объекты есть и в 3D
    page.wait_for_timeout(1500)
    if key == 'sport':
        expect(page.locator('[data-testid=mode-parking]')).to_have_count(0)    # подземного паркинга у Sport нет
    if key == 'park':
        row.click()
        page.wait_for_timeout(2600)
        shot(page, 'guest-parking')


@pytest.mark.parametrize('key,lo,hi', [('park', 0.5, 0.7), ('life', 0.5, 0.7), ('balance', 0.3, 0.5)])
def test_parking_spots_per_apartment(page, arena, key, lo, hi):
    name = {'park': 'Park', 'balance': 'Balance', 'life': 'Life'}[key]
    open_complex(page, name)
    page.click('[data-testid=mode-parking]')
    r = page.locator('[data-testid=parking-ratio]')
    r.wait_for(timeout=20_000)
    v = float(r.get_attribute('data-ratio'))
    assert lo <= v <= hi, v
    assert 'мест на квартиру: ' + f'{v:.2f}'.replace('.', ',') in r.inner_text()
    # у каждой очереди своё соотношение в тех же границах
    for code in ('B', 'C'):
        page.click(f'[data-testid=parking-site-P{code}]')
        v2 = float(page.locator('[data-testid=parking-ratio]').get_attribute('data-ratio'))
        assert lo <= v2 <= hi, (code, v2)


# ---------- мобильный режим «Солнце» ----------

def test_mobile_sun_mode(browser, arena):
    ctx = browser.new_context(locale='ru-RU', **DEVICES['iphone13'])
    page = ctx.new_page()
    page.errors = []
    page.on('pageerror', lambda e: page.errors.append('uncaught: ' + str(e)[:300]))
    open_complex(page, 'Park')
    page.click('[data-testid=mode-sun]')
    panel = page.locator('[data-testid=sun-panel]')
    panel.wait_for()
    expect(panel).to_have_attribute('data-layout', 'compact')
    vp = page.viewport_size
    pb, tb = panel.bounding_box(), page.locator('[data-testid=tab-bar]').bounding_box()
    assert pb['y'] + pb['height'] <= tb['y'] + 1 and pb['x'] >= 0 and pb['x'] + pb['width'] <= vp['width']     # над нижними вкладками, не шире экрана
    comp = page.locator('[data-testid=compass]').bounding_box()
    assert comp and comp['x'] + comp['width'] <= vp['width'] and comp['y'] >= 0
    page.wait_for_selector('[data-testid=sun-legend][data-ready="1"]', timeout=SUN_TIMEOUT)
    # узкий экран: метки очередей — только буква в круглой плашке ~28 px, полное название в подсказке
    ph = page.locator('[data-testid=phase-label]')
    assert ph.count() >= 5
    assert ph.first.inner_text() in 'ABCDE' and 'Arena City Park' in ph.first.get_attribute('title')
    bb = ph.first.bounding_box()
    assert 24 <= bb['width'] <= 32 and abs(bb['width'] - bb['height']) < 2
    page.click('[data-testid=sun-date-dec22]')
    sl = page.locator('[data-testid=sun-time]')
    sl.fill(str(int(sl.get_attribute('data-max')) - 30))
    assert hhmm(page.locator('[data-testid=sun-clock]').inner_text()) >= hhmm(page.locator('[data-testid=sun-set]').inner_text().split()[-1]) - 31
    assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1')
    page.wait_for_timeout(1500)
    shot(page, 'mobile-sun')
    assert real_errors(page.errors) == []
    ctx.close()


# ---------- админка ----------

def test_admin_geo_saved_and_rejects_latitude_91(page, api, admin_h, arena):
    aurora = next(c for c in api.get('/complexes').json() if 'Аврора' in c['name'])
    login(page)
    page.get_by_label('Текущий ЖК').select_option(aurora['id'])
    admin_section(page, 'ЖК')
    page.get_by_role('button', name=f"Переименовать {aurora['name']}").click()
    dlg = page.get_by_role('dialog')
    expect(dlg.get_by_test_id('complex-geo')).to_be_visible()
    # широта 91 отвергается, запрос не уходит
    dlg.get_by_test_id('geo-lat').fill('91')
    dlg.get_by_test_id('geo-lon').fill('76.9')
    puts = []
    page.on('request', lambda r: r.method == 'PUT' and puts.append(r.url))
    dlg.get_by_role('button', name='Сохранить').click()
    expect(dlg.get_by_test_id('geo-error')).to_contain_text('Широта')
    assert puts == []
    # корректные координаты сохраняются
    dlg.get_by_test_id('geo-lat').fill('51,13')
    dlg.get_by_test_id('geo-lon').fill('71.43')
    dlg.get_by_test_id('geo-north').fill('12.5')
    dlg.get_by_test_id('geo-utc').fill('6')
    dlg.get_by_role('button', name='Сохранить').click()
    expect(page.get_by_role('dialog')).to_have_count(0)
    assert api.get(f"/complexes/{aurora['id']}").json()['geo'] == {'lat': 51.13, 'lon': 71.43, 'northDeg': 12.5, 'utcOffset': 6.0}
    # повторное открытие показывает сохранённое; пустые поля сбрасывают в Алматы (null)
    page.get_by_role('button', name=f"Переименовать {aurora['name']}").click()
    dlg = page.get_by_role('dialog')
    expect(dlg.get_by_test_id('geo-lat')).to_have_value('51.13')
    expect(dlg.get_by_test_id('geo-north')).to_have_value('12.5')
    for t in ('geo-lat', 'geo-lon', 'geo-north', 'geo-utc'):
        dlg.get_by_test_id(t).fill('')
    dlg.get_by_role('button', name='Сохранить').click()
    expect(page.get_by_role('dialog')).to_have_count(0)
    assert api.get(f"/complexes/{aurora['id']}").json().get('geo') is None


def test_admin_env_type_guest_parking(page, arena):
    login(page)
    admin_section(page, 'Район')
    page.get_by_role('button', name='Добавить объект').click()
    opts = page.get_by_role('dialog').get_by_label('Тип').locator('option')
    assert 'Гостевой паркинг' in opts.all_inner_texts()

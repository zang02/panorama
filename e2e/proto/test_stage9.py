"""Этап 9: солнце (общий модуль ZHK3D.sun, режим «Солнце», инсоляция квартир, фильтр, карточка), компас, гостевые стоянки, паркинги по соотношению.

Данные — contract/seed/showcase.json (SEED_PATH бэкенда); без витрины тесты пропускаются. Одна страница на модуль (сцена тяжёлая)."""
import re
import pytest
from conftest import real_errors
from proto_helpers import open_page
from test_stage8 import has_showcase, switch  # noqa: F401

ARENA = {'cx_arena_park': 'Park', 'cx_arena_balance': 'Balance', 'cx_arena_life': 'Life', 'cx_arena_sport': 'Sport'}


@pytest.fixture(scope='module')
def pg(browser, has_showcase):
    ctx = browser.new_context(viewport={'width': 1440, 'height': 900}, locale='ru-RU')
    p = ctx.new_page()
    p.errors = []
    p.on('console', lambda m: m.type == 'error' and p.errors.append(m.text[:300]))
    p.on('pageerror', lambda e: p.errors.append('uncaught: ' + str(e)[:300]))
    open_page(p, 'index.html')
    switch(p, 'Arena City Park')
    yield p
    ctx.close()


def reset(p):
    p.evaluate("() => { if (SunMode.on) toggleSun(); SunMode.stop(); resetFilters(); deselect(); }")


def sun_on(p, date=None, minutes=None):
    p.evaluate("() => { if (!SunMode.on) toggleSun(); }")
    if date:
        p.evaluate('d => SunMode.setDate(d)', date)
    if minutes is not None:
        p.evaluate('m => SunMode.setTime(m)', minutes)
    p.wait_for_function("SunMode.on && SunMode.counts(SunMode.date) && document.body.dataset.sunBusy === '0'", timeout=180_000)


def year(p):
    return p.evaluate('new Date().getFullYear()')


def hm(t):
    return int(t[:2]) * 60 + int(t[3:5])


def test_sun_module_matches_fixtures(pg):
    """ZHK3D.sun совпадает с contract/sun-fixtures.json: все позиции (±0,3°), времена (±2 мин), инсоляция (±0,25 ч, класс); корпуса района — из API."""
    r = pg.evaluate("""async (map) => {
      const S = ZHK3D.sun, F = await (await fetch('data/sun-fixtures.json')).json(), api = async p => (await fetch('/api/v1' + p)).json();
      const list = await api('/complexes'), res = {badPos: [], badTime: [], badIns: [], maxA: 0, maxT: 0, maxH: 0, n: F.insolation.length};
      for (const p of F.positions) { const q = S.position(F.geo, p.local), da = Math.abs(q.azimuth - p.azimuth), dh = Math.abs(q.altitude - p.altitude);
        res.maxA = Math.max(res.maxA, da, dh); if (da > 0.3 || dh > 0.3) res.badPos.push(p.local); }
      const m = s => +s.slice(0, 2) * 60 + +s.slice(3, 5);
      for (const t of F.times) { const q = S.times(F.geo, t.date), d = Math.max(Math.abs(q.sunrise - m(t.sunrise)), Math.abs(q.sunset - m(t.sunset)));
        res.maxT = Math.max(res.maxT, d); if (d > 2) res.badTime.push(t.date); }
      const cxs = {}, blds = [];
      for (const [fid, nm] of Object.entries(map)) { const c = list.find(x => x.name.includes('Arena City ' + nm)), full = await api('/complexes/' + c.id);
        cxs[fid] = full; blds.push(...full.buildings); }
      const bx = S.boxes(blds), byB = {}; blds.forEach(b => byB[b.id] = b);
      const units = {};
      for (const fid of Object.keys(cxs)) { const need = new Set(F.insolation.filter(f => f.complex === fid).map(f => f.number)), c = cxs[fid];
        for (let off = 0; need.size; off += 500) { const pg = await api('/complexes/' + c.id + '/units?limit=500&offset=' + off);
          pg.items.forEach(u => { if (need.has(u.number)) { units[fid + '|' + u.number] = u; need.delete(u.number); } }); if (off + 500 >= pg.total) break; } }
      for (const f of F.insolation) { const u = units[f.complex + '|' + f.number], h = S.insolation(u, byB[u.buildingId], bx, cxs[f.complex].geo, f.date), d = Math.abs(h - f.hours);
        res.maxH = Math.max(res.maxH, d); if (d > 0.25 || S.klass(h) !== f.class) res.badIns.push([f.number, f.date, h, f.hours]); }
      return res; }""", ARENA)
    assert r['badPos'] == [] and r['badTime'] == [] and r['badIns'] == [], r
    assert r['n'] >= 50 and r['maxA'] <= 0.3 and r['maxT'] <= 2 and r['maxH'] <= 0.25


def test_slider_limited_by_sunrise_and_sunset(pg):
    """Ползунок времени ограничен восходом и закатом выбранной даты, подписи «Восход … — Закат …»."""
    reset(pg)
    sun_on(pg, f'{year(pg)}-03-21')
    rs = pg.locator('#sun-rs')
    rise, sset = rs.get_attribute('data-rise'), rs.get_attribute('data-set')
    assert rs.inner_text() == f'Восход {rise} — Закат {sset}'
    mn, mx = int(pg.get_attribute('#sun-time', 'min')), int(pg.get_attribute('#sun-time', 'max'))
    assert abs(mn - hm(rise)) <= 1 and abs(mx - hm(sset)) <= 1
    pg.evaluate("() => { const s = document.getElementById('sun-time'); s.value = 1439; s.dispatchEvent(new Event('input')); }")
    assert int(pg.evaluate("SunMode.min")) == mx and pg.inner_text('#sun-clock') == f'{mx // 60:02d}:{mx % 60:02d}'
    pg.evaluate("() => { const s = document.getElementById('sun-time'); s.value = 0; s.dispatchEvent(new Event('input')); }")
    assert int(pg.evaluate("SunMode.min")) == mn
    assert pg.evaluate("SunMode.pos.altitude") < 3  # у горизонта


def test_date_change_changes_sunrise_and_sunset(pg):
    """Быстрые даты меняют восход/закат: лето длиннее зимы; значения совпадают с эталоном (Алматы-Arena, 43,22/76,85)."""
    reset(pg)
    y = year(pg)
    sun_on(pg, f'{y}-03-21')
    got = {}
    for q, d in (('21 марта', '03-21'), ('22 июня', '06-22'), ('22 декабря', '12-22')):
        pg.click(f'#sun-quick button:has-text("{q}")')
        pg.wait_for_function("d => document.getElementById('sun-date').value === d", arg=f'{y}-{d}')
        rs = pg.locator('#sun-rs')
        got[d] = (hm(rs.get_attribute('data-rise')), hm(rs.get_attribute('data-set')))
    assert got['06-22'][0] < got['03-21'][0] < got['12-22'][0] and got['06-22'][1] > got['03-21'][1] > got['12-22'][1]
    assert got['12-22'][1] - got['12-22'][0] < 9 * 60 < got['06-22'][1] - got['06-22'][0]
    pg.fill('#sun-date', f'{y}-09-23')
    pg.dispatch_event('#sun-date', 'change')
    pg.wait_for_function("d => SunMode.date === d", arg=f'{y}-09-23')


def test_play_moves_time(pg):
    """▶ двигает время вперёд, ⏸ останавливает; в конце дня проигрывание само заканчивается."""
    reset(pg)
    sun_on(pg, f'{year(pg)}-06-22', 6 * 60)
    t0 = pg.evaluate("SunMode.min")
    pg.click('#sun-play')
    pg.wait_for_function("t0 => SunMode.min > t0 + 60", arg=t0, timeout=30_000)
    assert pg.evaluate("SunMode.playing")
    pg.evaluate("document.getElementById('sun-play').click()" if pg.evaluate("SunMode.playing") else "SunMode.stop()")  # SwiftShader: день мог уже закончиться
    t1 = pg.evaluate("SunMode.min")
    pg.wait_for_timeout(800)
    assert pg.evaluate("SunMode.min") == t1 and not pg.evaluate("SunMode.playing")


def test_colouring_three_classes_and_facades(pg):
    """21 марта у Park есть все три класса; окраска совпадает с классом; южный внешний фасад — «солнечная», северный — «теневая»; легенда с числами."""
    reset(pg)
    sun_on(pg, f'{year(pg)}-03-21')
    r = pg.evaluate("""() => {
      const date = SunMode.date, A = state.active, B = {}; A.buildings.forEach(b => B[b.id] = b);
      const aps = A.units.filter(u => u.category === 'apartment'), cnt = {sunny: 0, partial: 0, shade: 0}, bad = [];
      aps.forEach(u => { const k = SunMode.cachedClass(u, date); cnt[k]++;
        const col = APP.Scene.unitMeshes.get(u.id).mat.color.getHex(); if (col !== SunMode.CLS_COL[k]) bad.push(u.number); });
      const pick = rot => aps.filter(u => B[u.buildingId].rot === rot && u.side === 'front' && !u.corner).slice(0, 3).map(u => SunMode.cachedClass(u, date));
      const leg = {}; document.querySelectorAll('[data-sl]').forEach(e => leg[e.dataset.sl] = +e.dataset.n);
      return {cnt, bad: bad.length, south: pick(0), north: pick(180), leg, total: aps.length}; }""")
    assert all(v > 0 for v in r['cnt'].values()), r
    assert r['bad'] == 0 and r['leg'] == r['cnt'] and sum(r['cnt'].values()) == r['total'] == 1510
    assert r['south'] == ['sunny'] * 3 and r['north'] == ['shade'] * 3


def test_sun_filter_narrows_list(pg):
    """Фильтр «Солнце: солнечная» сужает список до числа солнечных квартир (по умолчанию дата 21 марта), «Теневая» — до теневых."""
    reset(pg)
    y = year(pg)
    total = int(pg.inner_text('#f-count'))
    pg.click('.sn-b[data-sn="sunny"]')
    pg.wait_for_function("document.body.dataset.sunBusy === '0' && SunMode.counts(SunMode.filterDate())", timeout=180_000)
    pg.wait_for_function("t => +document.getElementById('f-count').textContent < t", arg=total)
    c = pg.evaluate("SunMode.counts(SunMode.filterDate())")
    assert pg.evaluate("SunMode.filterDate()") == f'{y}-03-21' and int(pg.inner_text('#f-count')) == c['sunny'] < total
    assert '21 марта' in pg.inner_text('#f-sun-d')
    pg.click('.sn-b[data-sn="shade"]')
    pg.wait_for_function("n => +document.getElementById('f-count').textContent === n", arg=c['shade'])
    pg.click('.sn-b[data-sn="all"]')
    pg.wait_for_function("t => +document.getElementById('f-count').textContent === t", arg=total)


def test_card_shows_sun_hours_and_sides(pg):
    """Карточка квартиры: «Солнце: ~N,N ч в день (21 марта) · окна на …»; у южной внешней квартиры — окна на юг и «солнечная»."""
    reset(pg)
    uid = pg.evaluate("""() => { const B = {}; state.active.buildings.forEach(b => B[b.id] = b);
      return state.active.units.find(u => u.category === 'apartment' && B[u.buildingId].rot === 0 && u.side === 'front' && !u.corner).id; }""")
    pg.evaluate('id => selectUnit(id)', uid)
    line = pg.locator('#sun-line')
    line.wait_for(state='visible')
    t = line.inner_text()
    assert re.search(r'Солнце: ~\d+,\d ч в день \(21 марта\) · окна на ', t), t
    assert 'юг' in t and line.get_attribute('data-sun-class') == 'sunny' and float(line.get_attribute('data-sun-h')) >= 3
    sun_on(pg, f'{year(pg)}-12-22')   # в режиме — по дате режима
    pg.evaluate('id => selectUnit(id)', uid)
    assert '22 декабря' in pg.inner_text('#sun-line')
    assert 'Солнце' not in pg.evaluate("(() => { const u = state.active.units.find(z => z.category === 'parking'); selectUnit(u.id); return document.getElementById('card').innerText.includes('окна на') ? 'Солнце' : ''; })()")


def test_compass_rotates_with_camera_and_click_north_up(pg):
    """Компас: после поворота камеры стрелка «С» поворачивается, клик разворачивает камеру — север вверху (угол ≈ 0); в режиме «Солнце» на нём точка солнца."""
    reset(pg)
    pg.evaluate("APP.Scene.cam('overview', true)")
    pg.wait_for_timeout(500)
    a0 = float(pg.get_attribute('#compass', 'data-angle'))
    pg.evaluate("() => { APP.Scene.camera.position.set(-90, 60, -40); APP.Scene.controls.target.set(0, 7, 0); APP.Scene.controls.update(); }")
    pg.wait_for_timeout(600)
    a1 = float(pg.get_attribute('#compass', 'data-angle'))
    assert abs(a1 - a0) > 20 and 'rotate' in pg.get_attribute('#compass-rose', 'style')
    pg.click('#compass')
    pg.wait_for_function("() => Math.abs(+document.getElementById('compass').dataset.angle) < 2", timeout=15_000)
    # север = −z: камера смотрит на −z (z камеры больше z цели)
    assert pg.evaluate("APP.Scene.camera.position.z > APP.Scene.controls.target.z")
    assert pg.is_hidden('#compass-sun')
    sun_on(pg, f'{year(pg)}-03-21', 12 * 60)
    assert pg.is_visible('#compass-sun')
    az = pg.evaluate("SunMode.pos.azimuth")
    assert f'rotate({az:.1f}deg)' in pg.get_attribute('#compass-sun', 'style') and 170 < az < 235
    pg.click('#compass')   # и сверху
    pg.evaluate("APP.Scene.cam('top', true)")
    pg.wait_for_timeout(400)
    pg.click('#compass')
    pg.wait_for_function("() => Math.abs(+document.getElementById('compass').dataset.angle) < 2", timeout=15_000)


def test_light_and_shadows_only_in_sun_mode(pg):
    """Режим «Солнце» меняет свет по времени (выше солнце — сильнее, на закате теплее), включает тени; «Выйти» возвращает свет и небо."""
    reset(pg)
    before = pg.evaluate("[APP.Scene.sun.intensity, APP.Scene.sun.color.getHex(), APP.Scene.scene.background.uuid]")
    sun_on(pg, f'{year(pg)}-06-22', 13 * 60)
    noon = pg.evaluate("[APP.Scene.sun.intensity, APP.Scene.sun.color.getHex(), APP.Scene.sun.castShadow, APP.Scene.sun.position.y]")
    pg.evaluate("SunMode.setTime(19 * 60 + 20)")
    eve = pg.evaluate("[APP.Scene.sun.intensity, APP.Scene.sun.color.getHex(), APP.Scene.sun.castShadow, APP.Scene.sun.position.y]")
    assert noon[2] is True and noon[0] > eve[0] and noon[3] > eve[3]
    assert (eve[1] >> 16) & 255 == 255 and (eve[1] & 255) < (noon[1] & 255)  # теплее (меньше синего)
    pg.evaluate("APP.Scene.opts.eco = true; SunMode.apply()")
    assert pg.evaluate("APP.Scene.sun.castShadow") is False
    pg.evaluate("APP.Scene.opts.eco = false")
    reset(pg)
    after = pg.evaluate("[APP.Scene.sun.intensity, APP.Scene.sun.color.getHex(), APP.Scene.scene.background.uuid]")
    assert after == before and pg.evaluate("document.body.dataset.sun") == '0'


def test_guest_parking_everywhere_and_sport_has_no_underground(pg):
    """У всех ЖК района — гостевой паркинг («Гостевой паркинг: N мест», N из данных); у Sport нет вкладки подземного паркинга, у остальных есть."""
    for nm in ('Park', 'Balance', 'Life', 'Sport'):
        switch(pg, 'Arena City ' + nm)
        pg.wait_for_function("nm => state.active.name.includes(nm) && document.getElementById('f-guest').dataset.guest === String(state.active.env.filter(e => e.type === 'guest_parking').reduce((a, e) => a + ZHK3D.guestSpots(e, APP.envCatalog), 0))", arg=nm, timeout=60_000)
        r = pg.evaluate("""() => { const n = state.active.env.filter(e => e.type === 'guest_parking').reduce((a, e) => a + ZHK3D.guestSpots(e, APP.envCatalog), 0);
          return {n, text: document.getElementById('f-guest').textContent, parkBtn: !document.getElementById('b-park').classList.contains('hidden'),
                  scene: window.__zhk.scene.env.filter(e => e.type === 'guest_parking').length}; }""")
        assert r['n'] > 20 and r['text'] == f"Гостевой паркинг: {r['n']} мест" and r['scene'] >= 1, (nm, r)
        assert r['parkBtn'] == (nm != 'Sport'), (nm, r)
    assert pg.evaluate("(APP.Scene.parkings || []).length") == 0


def test_spots_per_apartment_ratio(pg):
    """«мест на квартиру» по данным: Park и Life 0,5–0,7, Balance 0,3–0,5; в панели паркинга очереди и в карточке места."""
    want = {'Park': (0.5, 0.7), 'Balance': (0.3, 0.5), 'Life': (0.5, 0.7)}
    for nm, (lo, hi) in want.items():
        switch(pg, 'Arena City ' + nm)
        pg.evaluate("() => { resetFilters(); deselect(); togglePark(); }")
        pg.wait_for_selector('#park-count [data-pc="ratio"]')
        v = float(pg.get_attribute('#park-count [data-pc="ratio"]', 'data-ratio').replace(',', '.'))
        assert lo <= v <= hi, (nm, v)
        assert 'мест на квартиру: ' + pg.get_attribute('#park-count [data-pc="ratio"]', 'data-ratio') in pg.inner_text('#park-count')
        pg.evaluate("() => { const u = state.active.units.find(z => z.category === 'parking'); selectUnit(u.id); }")
        pg.wait_for_selector('#park-ratio')
        assert float(pg.get_attribute('#park-ratio', 'data-ratio').replace(',', '.')) == v
        assert 'мест на квартиру: ' in pg.inner_text('#park-ratio')
        pg.evaluate("() => { deselect(); togglePark(); }")
    assert real_errors(pg.errors) == []


def test_aurora_without_geo_uses_almaty(pg):
    """У «Авроры» нет geo: режим «Солнце» работает с Алматы по умолчанию (43,238 / 76,889, UTC+5), класс считается."""
    switch(pg, 'Аврора')
    assert pg.evaluate("state.active.geo") is None
    sun_on(pg, f'{year(pg)}-03-21', 12 * 60)
    r = pg.evaluate("""() => { const S = ZHK3D.sun, p = S.position(S.ALMATY, SunMode.date + 'T12:00'), t = S.times(null, SunMode.date);
      return {az: SunMode.pos.azimuth - p.azimuth, alt: SunMode.pos.altitude - p.altitude, rise: t.sunriseText, label: document.getElementById('sun-rs').textContent,
              c: SunMode.counts(SunMode.date)}; }""")
    assert abs(r['az']) < 1e-6 and abs(r['alt']) < 1e-6 and r['rise'] in r['label'] and r['c']['total'] > 0
    assert r['c']['sunny'] + r['c']['partial'] + r['c']['shade'] > 0
    reset(pg)
    assert real_errors(pg.errors) == []

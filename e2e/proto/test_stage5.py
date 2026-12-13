"""Этап 5 в прототипе: фильтр комнат только по квартирам, категория «Паркинг» включает режим, въезд паркинга и входные группы."""
from proto_helpers import open_page, real_errors, cx, all_units, programs  # noqa: F401  (фикстуры)


def test_rooms_filter_apartments_only(page, all_units):
    open_page(page, 'index.html')
    page.click('.rm-b[data-r="4"]')
    page.wait_for_function('APP.Scene.ready && true')
    want = {u['id'] for u in all_units if u['category'] == 'apartment' and u['rooms'] == 4}
    assert want, 'в демо должны быть четырёхкомнатные квартиры'
    got = page.evaluate("() => active.units.filter(u => matches(u)).map(u => [u.id, u.category, u.rooms])")
    assert got and {g[0] for g in got} == want
    assert all(g[1] == 'apartment' and g[2] == 4 for g in got), 'коммерция или места прошли фильтр комнат'
    assert 'Найдено: %d' % len(want) in page.inner_text('body')
    page.click('.rm-b[data-r="0"]')  # студия: тоже только квартиры
    got = page.evaluate("() => active.units.filter(u => matches(u)).map(u => u.category)")
    assert set(got) <= {'apartment'}
    assert not real_errors(page.errors), page.errors


def test_four_room_plan(page, all_units):
    open_page(page, 'index.html')
    u = next(u for u in all_units if u['category'] == 'apartment' and u['rooms'] == 4)
    svg = page.evaluate("id => APP.planSVG(active.units.find(x => x.id === id))", u['id'])
    assert svg.count('Спальня') + svg.count('Мастер-спальня') >= 3 and 'Гостиная' in svg, svg[:400]


def test_parking_category_toggles_mode(page):
    open_page(page, 'index.html')
    page.wait_for_function('APP.Scene.parkings && APP.Scene.parkings.length > 0', timeout=60_000)
    assert page.evaluate('APP.Scene.parkingMode') in (False, None, 0)
    page.click('.cat-b[data-c="parking"]')
    page.wait_for_function('APP.Scene.parkingMode === true')
    page.click('.cat-b[data-c="all"]')
    page.wait_for_function('!APP.Scene.parkingMode')
    assert not real_errors(page.errors), page.errors


def test_parking_entry_label_and_button(page):
    open_page(page, 'index.html')
    page.wait_for_function('APP.Scene.parkings && APP.Scene.parkings.length > 0', timeout=60_000)
    info = page.evaluate("""() => { const P = APP.Scene.parkings[0];
      return {entry: !!(P.entry && P.entry.sprite && P.entry.sprite.visible), hits: (P.entryHits || []).length,
        free: active.units.filter(u => u.category === 'parking' && u.status === 'free').length}; }""")
    assert info['entry'] and info['hits'] >= 1
    assert page.inner_text('#b-park-n').strip() == str(info['free'])
    page.evaluate('APP.Scene.onParkEntry()')  # клик по въезду
    page.wait_for_function('APP.Scene.parkingMode === true')


def test_porches_at_entrances(page):
    open_page(page, 'index.html')
    n = page.evaluate("""() => { let n = 0; APP.Scene.buildingGroup.traverse(o => { if (o.name === 'porch') n++; }); return n; }""")
    ent = page.evaluate("() => active.buildings.reduce((a, b) => a + ((b.geometry && b.geometry.entrances) || []).length, 0)")
    assert n and n == ent, (n, ent)

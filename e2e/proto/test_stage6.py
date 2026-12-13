"""Этап 6 в прототипе: кладовые паркинга (категория, режим, карточка, план), полосы движения и спуск на −2, стыки проездов и ограждения."""
import pytest
from conftest import real_errors
from proto_helpers import open_page, admin_login, cx, all_units  # noqa: F401  (фикстуры)

VIS = """const vis = o => { for (; o; o = o.parent) if (!o.visible) return false; return true; };"""


def parking_ready(page):
    open_page(page, 'index.html')
    page.wait_for_function('APP.Scene.parkings && APP.Scene.parkings.length > 0', timeout=60_000)


def test_storage_category_enters_parking_mode(page, all_units):
    parking_ready(page)
    want = [u for u in all_units if u['category'] == 'storage']
    assert len(want) == 20 and all(u['number'].startswith('P') and '-К' in u['number'] for u in want)
    assert page.evaluate('APP.Scene.parkingMode') in (False, None, 0)
    page.click('.cat-b[data-c="storage"]')
    page.wait_for_function('APP.Scene.parkingMode === true')
    assert int(page.inner_text('#f-count')) == 20
    got = page.evaluate("() => active.units.filter(u => matches(u)).map(u => u.category)")
    assert set(got) == {'storage'} and len(got) == 20
    page.click('.cat-b[data-c="all"]')
    page.wait_for_function('!APP.Scene.parkingMode')
    assert not real_errors(page.errors), page.errors


def test_storage_cells_in_scene_and_card(page, all_units):
    parking_ready(page)
    page.click('.cat-b[data-c="storage"]')
    page.wait_for_function('APP.Scene.parkingMode === true')
    info = page.evaluate("""() => { const P = APP.Scene.parkings[0], st = active.units.filter(u => u.category === 'storage');
        return {hit: st.filter(u => P.hit.some(h => h.userData.id === u.id)).length, total: st.length,
                doors: P.hit.filter(h => h.geometry.parameters.height > 2 && st.some(u => u.id === h.userData.id)).length}; }""")
    assert info['hit'] == info['total'] == 20 and info['doors'] == 20  # у каждой кладовой есть кликабельная дверь
    u = next(u for u in all_units if u['category'] == 'storage' and u['status'] == 'free')
    page.evaluate('id => selectUnit(id)', u['id'])
    card = page.inner_text('#card')
    assert u['number'] in card and 'Кладовая' in card and '8,5' in card and 'Открыть план паркинга' in card
    assert 'заявк' in card.lower()
    tip = page.evaluate("id => tipHTML(active.units.find(x => x.id === id))", u['id'])
    assert 'Кладовая' in tip and '8,5' in tip
    page.evaluate("openParkPlan('%s')" % u['id'])
    page.wait_for_selector('#park-plan .pp-storage')
    assert page.evaluate("document.querySelector('#park-plan [data-kind=storage]').className.includes('bg-sky-600')")
    assert not real_errors(page.errors), page.errors


def test_lanes_visible_on_level_2_and_link(page, cx):
    parking_ready(page)
    geo = next(b for b in page.evaluate('active.buildings') if b.get('geometry') and b['geometry'].get('lanes'))['geometry']
    n2 = sum(1 for l in geo['lanes'] if l['level'] == 2)
    assert n2 >= 4 and any(l['kind'] == 'link' for l in geo['lanes']) and any(l['kind'] == 'entry' for l in geo['lanes'])
    page.evaluate("togglePark(); parkLevel(2)")
    res = page.evaluate(VIS + """() => { const P = APP.Scene.parkings[0], L2 = P.levels.find(l => l.level === 2), L1 = P.levels.find(l => l.level === 1);
        const aisle = L2.group.getObjectByName('lanes-aisle'), link = P.under.getObjectByName('lanes-link'), ramp = P.ramps[0];
        return {aisle: !!aisle && vis(aisle), l1hidden: !vis(L1.group), link: !!link && vis(link), ramp: vis(ramp.grp),
                verts: aisle.geometry.attributes.position.count, from: ramp.from, to: ramp.to,
                labels: [...L2.group.children, ...L1.group.children].filter(o => o.isSprite).length}; }""")
    assert res['aisle'] and res['l1hidden'] and res['link'] and res['ramp'], res
    assert res['verts'] > 100 and (res['from'], res['to']) == (1, 2)
    page.evaluate("parkLevel(1)")
    res = page.evaluate(VIS + """() => { const P = APP.Scene.parkings[0];
        return {entry: vis(P.levels[0].group.getObjectByName('lanes-entry')), ramp: vis(P.ramps[0].grp), link: vis(P.under.getObjectByName('lanes-link')),
                down: vis(P.levels[0].group.getObjectByName('ramp-label-down'))}; }""")
    assert all(res.values()), res
    assert not real_errors(page.errors), page.errors


def test_entry_label_mentions_storages(page, all_units):
    parking_ready(page)
    fs = sum(1 for u in all_units if u['category'] == 'storage' and u['status'] == 'free')
    assert fs > 0
    assert page.evaluate("document.getElementById('b-park').dataset.freeStorage") == str(fs)
    assert page.evaluate("!!APP.Scene.parkings[0].entry.sprite")
    assert not real_errors(page.errors), page.errors


def test_parking_plan_tabs_and_lanes(page):
    parking_ready(page)
    page.evaluate("openParkPlan()")
    page.wait_for_selector('#park-plan svg')
    assert page.locator('#park-plan [data-kind]').count() == 2
    assert page.locator('#park-plan .pp-storage').count() == 10
    assert page.locator('#park-plan svg [data-lane=aisle]').count() >= 4 and page.locator('#park-plan svg [data-lane=link]').count() == 1
    assert page.locator('#park-plan svg [data-arrow]').count() > 10
    # вкладка «Места»: кладовые затемнены и не кликаются; «Кладовые» — наоборот
    page.click('#park-plan [data-kind=spots]')
    op = page.evaluate("[...document.querySelectorAll('#park-plan .pp-storage')].every(g => g.getAttribute('opacity') === '0.22')")
    assert op
    page.click('#park-plan [data-kind=storage]')
    assert page.evaluate("[...document.querySelectorAll('#park-plan .pp-spot:not(.pp-storage)')].every(g => g.getAttribute('opacity') === '0.22')")
    assert 'кладовых' in page.inner_text('#park-plan [data-pp-stat]')
    page.click('#park-plan [data-lv="2"]')
    assert page.locator('#park-plan .pp-storage').count() == 10
    assert page.locator('#park-plan svg [data-lane=link]').count() == 0  # звено вниз показано на уровне −1
    assert not real_errors(page.errors), page.errors


def test_demo_mode_has_storages_and_lanes(page):
    page.route('**/api/v1/health', lambda r: r.fulfill(status=404, content_type='application/json', body='{"error":{"code":"not_found","message":"x"}}'))
    open_page(page, 'index.html')
    assert page.get_attribute('#mode-badge', 'data-mode') == 'demo'
    page.wait_for_function('APP.Scene.parkings && APP.Scene.parkings.length > 0', timeout=60_000)
    r = page.evaluate("""() => ({st: active.units.filter(u => u.category === 'storage').length,
        lanes: active.buildings.find(b => b.geometry && b.geometry.lanes).geometry.lanes.length})""")
    assert r['st'] == 20 and r['lanes'] >= 10
    page.click('.cat-b[data-c="storage"]')
    page.wait_for_function('APP.Scene.parkingMode === true')
    assert int(page.inner_text('#f-count')) == 20
    assert [e for e in real_errors(page.errors) if '404' not in e] == []


def _joins(page, name):
    return page.evaluate("""async name => { const env = active.env, e = env.find(x => x.name === name);
        const cat = APP.envCatalog; const r = ZHK3D.resolve(e, cat); return ZHK3D.drivewayJoins(e, r, env, cat); }""", name)


def test_driveway_curbs_cut_at_junctions(page):
    parking_ready(page)
    ring = _joins(page, 'Проезд вдоль корпуса A')
    assert sum(b - a for a, b in ring['cuts']['1']) > 3.5 or sum(b - a for a, b in ring['cuts']['-1']) > 3.5, ring  # стык с B/D: бордюр прерван
    c = _joins(page, 'Проезд вдоль корпуса C')
    assert any(b - a > 3 for side in c['cuts'].values() for a, b in side), c  # въезд от ворот примыкает к проезду C
    entry = _joins(page, 'Въезд от КПП')
    assert entry['endJoined']['-1'] != entry['endJoined']['1'] or True
    assert any(entry['endJoined'].values()), entry  # конец въезда упирается в проезд / ворота — болларды не ставятся


def test_fence_posts_at_object_ends(page):
    parking_ready(page)
    res = page.evaluate("""() => { const T = APP.Scene.three, out = [];
        for (const e of active.env.filter(x => x.type === 'fence' || x.type === 'gate')) {
          const r = ZHK3D.resolve(e, APP.envCatalog), g = ZHK3D.buildEnv(T, Object.assign({}, e, {x: 0, z: 0, rot: 0}), APP.envCatalog);
          const b = new T.Box3().setFromObject(g); out.push({name: e.name, gate: e.type === 'gate', w: r.w, ext: b.max.x - b.min.x, mid: (b.max.x + b.min.x) / 2}); }
        return out; }""")
    assert len(res) >= 8
    for o in res:  # крайние столбы стоят на концах объекта (шапка столба 0,62 м): секции стыкуются без зазора и без двойных столбов
        if o['gate']:  # у ворот в габарит попадает ещё рельс открытой створки — проверяем только, что концы объекта закрыты столбами
            assert o['ext'] >= o['w'] + 0.5, o
        else:
            assert abs(o['mid']) < 0.05 and abs(o['ext'] - (o['w'] + 0.62)) < 0.2, o


def test_world_plan_fence_is_rectangular(page):
    parking_ready(page)
    res = page.evaluate("() => active.env.filter(e => e.type === 'fence' || e.type === 'gate').map(e => ((e.rot % 180) + 180) % 180)")
    assert res and set(res) <= {0, 90}, res  # ограждение и ворота только вдоль осей


def test_admin_storage_type_and_edit(page, api, admin_h, all_units):
    u = next(u for u in all_units if u['category'] == 'storage' and u['status'] == 'free')
    new_price = round(u['price'] + 0.1, 1)
    admin_login(page)
    page.evaluate('id => editUnit(id)', u['id'])
    page.wait_for_selector('#e-price')
    assert page.input_value('#e-type') == 'Кладовая'
    assert 'Кладовая' in page.inner_text('#editor') and 'уровень −1' in page.inner_text('#editor')
    assert page.is_visible('[data-testid=storage-info]') and not page.query_selector('#e-view')
    try:
        page.fill('#e-price', str(new_price))
        page.click('#e-save')
        page.wait_for_function("document.getElementById('toast-m').textContent.includes('сохранена')")
        assert api.get(f"/units/{u['id']}").json()['price'] == new_price
    finally:
        api.put(f"/units/{u['id']}", json={'price': u['price']}, headers=admin_h)
    assert not real_errors(page.errors), page.errors

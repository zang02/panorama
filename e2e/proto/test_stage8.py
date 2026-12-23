"""Этап 8: линейка Arena City (контракт 1.6) в прототипе — переключатель ЖК, высоты этажей по floorY, потолок и отделка в карточке,
новые объекты двора, материалы acp/granite/plaster и groundMaterial, камеры по габаритам, админка, демо-режим.

Данные — contract/seed/showcase.json (SEED_PATH бэкенда); на сиде demo-project.json тесты, которым нужна витрина, пропускаются.
"""
import math
import pytest
from conftest import real_errors
from proto_helpers import open_page, admin_login, cx, all_units  # noqa: F401

COMPLEXES = {'Park': 1510, 'Balance': 1510, 'Sport': 2107, 'Life': 1790}  # очередей × 274 (у Life 339)
FACADE = {'Park': ('acp', 'clinker', 'proc-acp', 'proc-clinker'), 'Balance': ('acp', 'granite', 'proc-acp', 'proc-granite'),
          'Sport': ('plaster', 'clinker', 'proc-plaster', 'proc-clinker'), 'Life': ('acp', 'stone', 'proc-acp', 'stone-masonry')}


@pytest.fixture(scope='module')
def has_showcase(api):
    names = [c['name'] for c in api.get('/complexes').json()]
    if not any('Arena City Park' in n for n in names):
        pytest.skip('бэкенд запущен без витрины showcase.json')
    return True


def switch(page, name):
    """Переключить ЖК по части названия и дождаться перестройки сцены."""
    cid = page.evaluate("n => state.complexes.find(c => c.name.includes(n)).id", name)
    page.evaluate('id => switchCx(id)', cid)
    page.wait_for_function('id => document.body.dataset.sceneComplex === id && state.active.id === id', arg=cid, timeout=120_000)
    return cid


def scene(page):
    return page.evaluate('window.__zhk.scene')


@pytest.mark.parametrize('name,count', list(COMPLEXES.items()))
def test_switch_complex_and_apartment_count(page, has_showcase, name, count):
    """Переключатель ЖК: четыре Arena City, фильтр «Квартиры» показывает 5 / 5 / 7 / 5 очередей по 274 (у Life 339)."""
    open_page(page, 'index.html')
    switch(page, 'Arena City ' + name)
    assert name in page.inner_text('#cx-name')
    page.click('.cat-b[data-c="apartment"]')
    assert int(page.inner_text('#f-count')) == count
    assert page.evaluate("state.active.units.filter(u => u.category === 'apartment').length") == count
    assert len(scene(page)['buildings']) >= 5  # очереди = корпуса
    assert real_errors(page.errors) == []


def test_ceiling_floor_heights(page, has_showcase):
    """Этаж 2 и последний — 3,6 м, типовые — 3,3 м: отметки floorY в сцене и Unit.ceiling квартир."""
    open_page(page, 'index.html')
    switch(page, 'Arena City Park')
    b = page.evaluate("state.active.buildings.find(b => b.code === 'A1')")
    fy = scene(page)['buildings'][b['id']]['floorY'][0]
    h = [round(fy[i + 1] - fy[i], 2) for i in range(len(fy) - 1)]
    assert h == [4.5, 3.6, 3.3, 3.3, 3.3, 3.6]  # первый этаж 4,5 м (коммерция), 2 и 6 — крайние
    assert h[2] != h[1]  # этаж с потолком 3,3 м имеет другую высоту, чем типовой
    assert scene(page)['buildings'][b['id']]['heights'][0] == fy[-1]
    ceil = page.evaluate("""id => { const o = {}; state.active.units.filter(u => u.buildingId === id && u.category === 'apartment' && u.section === 1)
        .forEach(u => o[u.floor] = u.ceiling); return o; }""", b['id'])
    assert ceil['2'] == 3.3 and ceil['6'] == 3.3 and ceil['3'] == 3.0 and ceil['4'] == 3.0
    # окно квартиры 2 этажа стоит на своей отметке, а не на формуле 3,0 м: хитбокс выше отметки floorY[1]
    y = page.evaluate("""id => { const u = state.active.units.find(u => u.buildingId === id && u.floor === 3 && u.category === 'apartment');
        const v = APP.Scene.unitMeshes.get(u.id).grp; return [v.position.y, v.geometry.parameters.height]; }""", b['id'])
    assert fy[2] < y[0] - y[1] / 2 + 0.01 and y[0] + y[1] / 2 < fy[3]  # хитбокс этажа 3 целиком между его отметками


def test_unit_card_shows_ceiling_and_finish(page, has_showcase):
    """Карточка: потолок и одна отделка строкой (без выбора), у коммерции — потолок 4,2 м."""
    open_page(page, 'index.html')
    switch(page, 'Arena City Park')
    u = page.evaluate("state.active.units.find(u => u.category === 'apartment' && u.floor === 2 && u.status === 'free')")
    assert u['ceiling'] == 3.3 and len(u['finishPrices']) == 1
    page.evaluate('id => selectUnit(id)', u['id'])
    card = page.locator('#card')
    card.wait_for(state='visible')
    assert 'Потолок 3,3 м' in card.inner_text()
    key = next(iter(u['finishPrices']))
    row = card.locator('[data-finish-fixed]')
    assert row.count() == 1 and row.get_attribute('data-finish-fixed') == key
    assert ('чистовая' if key == 'turnkey' else 'предчистовая') in row.inner_text()
    assert card.locator('button[data-fin]').count() == 0  # выбора отделки нет
    c = page.evaluate("state.active.units.find(u => u.category === 'commercial' && u.ceiling === 4.2)")
    page.evaluate('id => selectUnit(id)', c['id'])
    assert 'Потолок 4,2 м' in card.inner_text()
    c2 = page.evaluate("state.active.units.find(u => u.category === 'apartment' && u.floor === 1)")
    page.evaluate('id => selectUnit(id)', c2['id'])
    assert 'Потолок 3,9 м' in card.inner_text()


def test_finish_filter_one_finish_per_unit(page, has_showcase):
    """Треть квартир — чистовые: фильтр по отделке считает квартиры в их единственной отделке."""
    page.set_default_timeout(120_000)  # Sport — самая тяжёлая сцена, без видеокарты кадр рисуется секундами
    open_page(page, 'index.html')
    switch(page, 'Arena City Sport')
    apts = page.evaluate("state.active.units.filter(u => u.category === 'apartment').map(u => Object.keys(u.finishPrices))")
    assert all(len(k) == 1 for k in apts)
    n_turn = sum(1 for k in apts if k == ['turnkey'])
    assert 0.28 < n_turn / len(apts) < 0.39
    page.click('.cat-b[data-c="apartment"]')
    page.check('[data-extra="fins:turnkey"]')
    assert int(page.inner_text('#f-count')) == n_turn
    page.uncheck('[data-extra="fins:turnkey"]')
    page.check('[data-extra="fins:whitebox"]')
    assert int(page.inner_text('#f-count')) == len(apts) - n_turn


def test_storefront_glazing_height(page, has_showcase):
    """Витражи коммерции — на всю высоту помещения: первая линия 4,2 м."""
    open_page(page, 'index.html')
    switch(page, 'Arena City Park')
    r = page.evaluate("""() => { const out = {front: null, back: null};
        state.active.units.filter(u => u.category === 'commercial').forEach(u => {
          const v = APP.Scene.unitMeshes.get(u.id); if (!v) return; const h = v.grp.geometry.parameters.height - 0.1 + 0.14;
          const k = u.ceiling === 4.2 ? 'front' : u.ceiling === 3.9 ? 'back' : null; if (k && out[k] == null) out[k] = [Math.round(h * 100) / 100, u.facade[0].side]; });
        return out; }""")
    assert r['front'] and abs(r['front'][0] - 4.2) < 0.02 and r['front'][1] == 'front'
    assert r['back'] is None, 'с v1.11 со двора — квартиры, витрины только с улицы'


def test_courtyard_objects_in_scene(page, has_showcase):
    """Четыре новых объекта двора построены общим модулем env3d: Park — зарядка и амфитеатр, Life — барбекю и зона отдыха."""
    open_page(page, 'index.html')
    for name, want in (('Park', {'ev_charger', 'amphitheater'}), ('Life', {'bbq', 'lounge'})):
        switch(page, 'Arena City ' + name)
        try:
            page.wait_for_function("w => w.every(t => window.__zhk.scene.env.some(e => e.type === t))", arg=sorted(want), timeout=60_000)
        except Exception:
            pass
        types = {e['type'] for e in scene(page)['env']}
        assert want <= types, (name, types)
        # размеры по каталогу: группа каждого объекта целиком в своём w × d, высота не выше каталожной
        sizes = page.evaluate("""() => { const out = {}; APP.Scene.envGroup.children.forEach(g => { const m = g.children[0]; const t = m && m.name.replace('env-', '');
            const b = new THREE.Box3().setFromObject(m); out[t] = [b.max.x - b.min.x, b.max.z - b.min.z, b.max.y]; }); return out; }""")
        for t in want:
            w, d, h = {'ev_charger': (7.5, 5.3, 1.7), 'amphitheater': (20, 16, 7.0), 'bbq': (10, 8, 3.2), 'lounge': (14, 10, 6.0)}[t]
            assert sizes[t][0] <= w + 0.01 and sizes[t][1] <= d + 0.01 and sizes[t][2] - 0.2 <= h, (t, sizes[t])  # 0,2 м — подъём группы над землёй
    assert page.evaluate("ZHK3D.footprint({type:'amphitheater'}, APP.envCatalog)") == {'w': 20, 'd': 16}
    assert page.evaluate("ZHK3D.footprint({type:'ev_charger'}, APP.envCatalog)") == {'w': 7.5, 'd': 5.3}


@pytest.mark.parametrize('name', list(FACADE))
def test_facade_and_ground_materials(page, has_showcase, name):
    """acp / granite / plaster и groundMaterial применены к материалам сцены (имена для Blender: wall_<материал>)."""
    open_page(page, 'index.html')
    switch(page, 'Arena City ' + name)
    mat, ground, ftex, gtex = FACADE[name]
    res = [b for b in scene(page)['buildings'].values()]
    assert res and all(b['material'] == mat and b['wallName'] == 'wall_' + mat for b in res)
    assert all(b['facadeTex'] == ftex for b in res)
    g = [b for b in res if b['groundMaterial'] == ground]
    assert g and all(b['groundName'] == 'wall_' + ground for b in g)
    if name != 'Life':
        assert all(b['groundTex'] == gtex for b in g)
    else:  # Life: камень на 1, 2, 5 очередях (фото stone-masonry), клинкер на остальных
        assert all(b['groundTex'] == 'stone-masonry' for b in g)
        assert {b['groundMaterial'] for b in res} == {'stone', 'clinker'}
    assert page.evaluate("ZHK3D.photoTex('proc-acp') !== null && ZHK3D.photoTex('proc-granite') !== null && ZHK3D.photoTex('proc-plaster') !== null")


def test_cameras_fit_each_complex(page, has_showcase):
    """Камера «Обзор» и «Сверху» подстраиваются под габариты: все корпуса в кадре, центр квартала по центру."""
    open_page(page, 'index.html')
    for name in COMPLEXES:
        switch(page, 'Arena City ' + name)
        for view in ('overview', 'top'):
            page.evaluate('v => APP.Scene.cam(v, true)', view)
            pts = page.evaluate("""() => { const S = APP.Scene, T = THREE; S.camera.updateMatrixWorld(true); S.camera.updateProjectionMatrix();
                return state.active.buildings.filter(b => b.kind === 'residential').map(b => { const v = new T.Vector3(b.x, 8, b.z).project(S.camera); return [v.x, v.y, v.z]; }); }""")
            assert all(abs(x) < 1 and abs(y) < 1 and z < 1 for x, y, z in pts), (name, view, pts)
        d = page.evaluate("APP.Scene.camera.position.distanceTo(APP.Scene.controls.target)")
        assert d > 80  # Сверху: квартал около 160 м, камера отодвинута по его радиусу, а не по умолчанию
        assert math.isfinite(d)


def test_demo_mode_stays_on_aurora(page):
    """Без сервера — встроенная витрина из пяти ЖК (Аврора и Arena City, js/core/demo-data.js из contract/seed/showcase.json); открывается «Аврора»."""
    page.route('**/api/v1/health', lambda r: r.fulfill(status=404, content_type='application/json', body='{}'))
    open_page(page, 'index.html')
    assert page.get_attribute('#mode-badge', 'data-mode') == 'demo'
    assert page.evaluate('state.complexes.length') == 5 and 'Аврора' in page.evaluate('state.active.name')
    assert page.evaluate("state.active.buildings.filter(b => b.kind === 'residential').every(b => b.geometry && b.geometry.sections.every(s => s.floorY && s.floorY.length === s.floors + 1))")
    assert page.evaluate("Object.values(window.__zhk.scene.buildings).length") == page.evaluate("state.active.buildings.filter(b => b.kind === 'residential').length")


def test_admin_ground_material_and_finish_mix(page, api, has_showcase):
    """Админка: в форме корпуса — материал, groundMaterial, finishMix (в процентах), классы шаблонов; правка уходит в API."""
    admin_login(page)
    cid = page.evaluate("n => state.complexes.find(c => c.name.includes(n)).id", 'Arena City Sport')
    page.evaluate('id => switchCx(id)', cid)
    page.wait_for_function('id => state.active && state.active.id === id && state.active.buildings.length > 1', arg=cid)
    page.click('#t-design')
    assert page.locator('#d-material button').count() >= 8  # glass, clinker, stone, brick, concrete + acp, granite, plaster
    assert page.locator('#d-ground button').count() == 9    # «Как фасад» + 8 материалов
    assert page.locator('#d-finishmix').is_visible()
    page.click('#t-build')
    groups = page.evaluate("[...document.querySelectorAll('#new-layout optgroup')].map(g => g.label)")
    assert {'Бизнес', 'Комфорт+', 'Комфорт lite'} <= set(groups)
    page.click('#t-design')
    b0 = page.evaluate("state.active.buildings.find(b => b.kind === 'residential')")
    page.evaluate('id => pickDesignBuilding(id)', b0['id'])
    try:
        page.click('#d-ground button[data-ground="granite"]')
        page.wait_for_function("id => state.active.buildings.find(b => b.id === id).groundMaterial === 'granite'", arg=b0['id'])
        page.evaluate("() => { const r = document.getElementById('d-finishmix'); r.value = 50; r.dispatchEvent(new Event('change')); }")
        page.wait_for_function("id => state.active.buildings.find(b => b.id === id).finishMix === 0.5", arg=b0['id'])
        got = next(b for b in api.get(f'/complexes/{cid}').json()['buildings'] if b['id'] == b0['id'])
        assert got['groundMaterial'] == 'granite' and got['finishMix'] == 0.5
        assert page.inner_text('#d-finishmix-v').strip() == '50 %'
    finally:
        page.evaluate('([id, g, m]) => patchBuilding(id, {groundMaterial: g, finishMix: m})', [b0['id'], b0['groundMaterial'], b0['finishMix']])
        page.wait_for_function("id => state.active.buildings.find(b => b.id === id).groundMaterial === " + ("'%s'" % b0['groundMaterial'] if b0['groundMaterial'] else 'null'), arg=b0['id'])

"""Этап 8б: район Arena City (контракт 1.7) в прототипе — выбор ЖК списком, очереди-квадраты, паркинги очередей, соседние ЖК, улицы и аллеи.

Данные — contract/seed/showcase.json (SEED_PATH бэкенда). Без витрины тесты пропускаются."""
import pytest
from conftest import real_errors
from proto_helpers import open_page, admin_login  # noqa: F401
from test_stage8 import has_showcase, switch, scene  # noqa: F401


def label_pos(page, phase=None, neighbor=None):
    """Экранные координаты метки очереди/соседнего ЖК (центр спрайта) или None, если она не видна."""
    return page.evaluate("""([ph, nb]) => { const S = APP.Scene, T = THREE; S.camera.updateMatrixWorld(true);
        const sp = (S.clickSprites || []).find(s => ph ? s.userData.phase === ph : s.userData.neighbor === nb); if (!sp || !sp.visible) return null;
        const v = sp.getWorldPosition(new T.Vector3()).project(S.camera); return [(v.x * 0.5 + 0.5) * innerWidth, (-v.y * 0.5 + 0.5) * innerHeight, v.z]; }""", [phase, neighbor])


def test_picker_opens_with_list_and_groups(page, has_showcase):
    """Название ЖК — кнопка; по нажатию окно со списком (а не select), поле «Название ЖК», группы района и «Другие ЖК», «свободно N из M»."""
    open_page(page, 'index.html')
    assert page.locator('select#cx').count() == 0
    page.locator('#cx-pop').wait_for(state='hidden')
    page.evaluate("document.getElementById('cx-btn').click()")
    page.locator('#cx-pop').wait_for(state='visible')
    assert page.get_attribute('#cx-search', 'placeholder') == 'Название ЖК'
    groups = page.evaluate("[...document.querySelectorAll('#cx-list .cx-grp')].map(e => e.textContent)")
    assert groups == ['Arena City', 'Другие ЖК']
    rows = page.locator('#cx-list .cx-row')
    assert rows.count() == 5 and 'свободно' in rows.first.inner_text() and ' из ' in rows.first.inner_text()
    assert page.locator('#cx-list .cx-row.cur').count() == 1  # активный помечен
    assert real_errors(page.errors) == []


def test_picker_filter_enter_click_esc(page, has_showcase):
    """Фильтр «bal» оставляет только Balance (регистр, «ЖК» и кавычки не мешают); Enter и клик переключают ЖК; Esc закрывает."""
    open_page(page, 'index.html')
    page.evaluate("document.getElementById('cx-btn').click()")
    page.fill('#cx-search', 'bal')
    assert [e.inner_text().split('\n')[0].strip() for e in page.locator('#cx-list .cx-row').all()] == ['ЖК «Arena City Balance»']
    page.fill('#cx-search', 'ЖК «ARENA city sp')
    assert page.locator('#cx-list .cx-row').count() == 1
    page.fill('#cx-search', 'qqq')
    assert page.locator('#cx-none').is_visible() and page.locator('#cx-list .cx-row').count() == 0
    page.fill('#cx-search', 'sport')
    page.keyboard.press('Enter')
    page.wait_for_function("state.active.name.includes('Sport') && document.body.dataset.sceneComplex === state.active.id", timeout=180_000)
    assert page.locator('#cx-pop').is_hidden() and 'Sport' in page.inner_text('#cx-name')
    page.evaluate("document.getElementById('cx-btn').click()")
    page.locator('#cx-list .cx-row', has_text='Life').click()
    page.wait_for_function("state.active.name.includes('Life') && document.body.dataset.sceneComplex === state.active.id", timeout=180_000)
    page.evaluate("document.getElementById('cx-btn').click()")
    page.keyboard.press('ArrowDown')
    page.keyboard.press('Escape')
    assert page.locator('#cx-pop').is_hidden()
    page.evaluate("document.getElementById('cx-btn').click()")
    page.mouse.click(1300, 700)  # клик вне окна закрывает
    page.wait_for_function("document.getElementById('cx-pop').classList.contains('hidden')", timeout=30_000)


def test_picker_bottom_sheet_on_narrow_screen(page, has_showcase):
    """Узкий экран (390 px): окно выбора — лист снизу на всю ширину."""
    page.set_viewport_size({'width': 390, 'height': 800})
    open_page(page, 'index.html')
    page.evaluate("document.getElementById('cx-btn').click()")
    box = page.locator('#cx-pop').bounding_box()
    assert box['width'] >= 388 and box['y'] + box['height'] >= 799 and box['y'] > 150


def test_park_phase_labels_and_click(page, has_showcase):
    """У Park пять меток очередей A–E «Arena City Park A…»; клик по метке включает фильтр этой очереди."""
    open_page(page, 'index.html')
    switch(page, 'Arena City Park')
    page.evaluate("APP.Scene.cam('overview', true)")
    page.wait_for_timeout(1500)
    labs = page.evaluate("APP.Scene.phaseSprites.map(s => s.userData.phase)")
    assert labs == ['A', 'B', 'C', 'D', 'E']
    assert scene(page)['phases'] == labs
    pos = label_pos(page, phase='C')
    assert pos and 0 < pos[0] < 1440 and 0 < pos[1] < 900
    page.mouse.click(pos[0], pos[1])
    page.wait_for_function("filters.phases.length === 1 && filters.phases[0] === 'C'", timeout=60_000)
    assert page.locator('.ph-b[data-ph="C"]').evaluate("e => e.className.includes('bg-indigo-600')")


def test_phase_filter_keeps_phase_apartments(page, has_showcase):
    """Группа «Очередь» в фильтрах: «Очередь B» — квартиры этой очереди; можно выбрать несколько очередей."""
    open_page(page, 'index.html')
    switch(page, 'Arena City Park')
    assert page.locator('#f-phase .ph-b').count() == 6  # Все, A…E
    page.evaluate("togglePhase('B')")
    page.evaluate("setCat('apartment')")
    n = lambda ps: page.evaluate("ps=>{const m=new Map(active.buildings.map(b=>[b.id,b.phase]));return active.units.filter(u=>u.category==='apartment'&&(!ps||ps.includes(m.get(u.buildingId)))).length}", ps)  # noqa: E731
    assert int(page.inner_text('#f-count')) == n(['B']) > 250
    page.evaluate("togglePhase('D')")
    assert int(page.inner_text('#f-count')) == n(['B', 'D'])
    page.evaluate("togglePhase('all')")
    assert int(page.inner_text('#f-count')) == n(None)


def test_unit_card_phase_and_building(page, has_showcase):
    """Карточка: «Очередь A · корпус A1 · секция 2 · этаж 3 · потолок 3 м»."""
    open_page(page, 'index.html')
    switch(page, 'Arena City Park')
    u = page.evaluate("""() => { const b = state.active.buildings.find(b => b.code === 'A1'); return state.active.units.find(u => u.buildingId === b.id
        && u.category === 'apartment' && u.section === 2 && u.floor === 3); }""")
    page.evaluate('id => selectUnit(id)', u['id'])
    page.locator('#card').wait_for(state='visible')
    assert 'Очередь A · корпус A1 · секция 2 · этаж 3 · потолок 3 м' in page.inner_text('#card')


def test_parking_mode_selects_phase_parking(page, has_showcase):
    """Режим «Паркинг»: кнопки PA…PE, рентген выбранного, число мест по выбранному и общее, кладовые."""
    open_page(page, 'index.html')
    switch(page, 'Arena City Park')
    page.evaluate('togglePark()')
    page.wait_for_selector('#park-sel button[data-pk="PE"]', timeout=60_000)
    assert page.evaluate("[...document.querySelectorAll('#park-sel button')].map(b => b.dataset.pk)") == ['PA', 'PB', 'PC', 'PD', 'PE']
    assert page.evaluate("Scene.parkings.filter(P => P.under.visible).map(P => P.b.code)") == ['PA']
    for code in ('PC', 'PE'):
        page.evaluate("c => parkPick(Scene.parkings.find(P => P.b.code === c).b.id)", code)
        assert page.evaluate("Scene.parkings.filter(P => P.under.visible).map(P => P.b.code)") == [code]
        sel, st, al = page.evaluate("[$('park-count').dataset.sel, $('park-count').dataset.storage, $('park-count').dataset.all]")
        tot = int(sel.split('/')[1])
        assert tot >= 12 and int(st.split('/')[1]) > 0 and int(al.split('/')[1]) >= tot
        mine = page.evaluate("c => { const b = state.active.buildings.find(b => b.code === c); return state.active.units.filter(u => u.buildingId === b.id && u.category === 'storage').length; }", code)
        assert mine == int(st.split('/')[1])
        assert code in page.inner_text('#park-count')


def test_sport_has_no_parking(page, has_showcase):
    """У Arena City Sport подземного паркинга нет: ни кнопки, ни паркингов в сцене."""
    open_page(page, 'index.html')
    switch(page, 'Arena City Sport')
    assert page.evaluate("state.active.buildings.filter(b => b.kind === 'parking').length") == 0
    assert page.evaluate("Scene.parkings.length") == 0 and page.locator('#b-park').is_hidden()
    assert page.evaluate("document.body.dataset.sceneComplex === state.active.id")


def test_neighbors_context_and_switch_label(page, has_showcase):
    """В сцене Park три соседних ЖК упрощёнными объёмами (без клика по квартирам); метка соседа переключает ЖК."""
    open_page(page, 'index.html')
    switch(page, 'Arena City Park')
    nb = scene(page)['neighbors']
    assert len(nb) == 3 and all(n['mode'] == 'massing' for n in nb) and {n['buildings'] for n in nb} == {25, 49}
    assert page.evaluate("APP.Scene.nbGroup.children.length") == 3
    # объёмы — один-два меша на ЖК
    assert page.evaluate("APP.Scene.nbGroup.children.every(h => { let n = 0; h.traverse(o => { if (o.isMesh) n++; }); return n <= 2; })")
    assert page.evaluate("APP.Scene.hitboxes.every(h => state.active.units.some(u => u.id === h.userData.id))")  # соседи квартир не выбирают
    page.evaluate("APP.Scene.cam('district', true)")
    page.wait_for_timeout(1500)
    nid = page.evaluate("APP.Scene.nbLabels[0].userData.neighbor")
    pos = label_pos(page, neighbor=nid)
    assert pos
    page.mouse.click(pos[0], pos[1])
    page.wait_for_function("id => state.active.id === id && document.body.dataset.sceneComplex === id", arg=nid, timeout=180_000)


def test_high_quality_draws_neighbors_fully(page, has_showcase):
    """?q=high — соседи полными корпусами (без квартир в выборе)."""
    open_page(page, 'index.html?q=high')
    switch(page, 'Arena City Park')
    assert all(n['mode'] == 'full' for n in scene(page)['neighbors'])
    assert page.evaluate("APP.Scene.hitboxes.every(h => state.active.units.some(u => u.id === h.userData.id))")


def test_streets_and_boulevard_drawn_once(page, has_showcase, api):
    """lane и promenade построены по одному разу: общие улица и бульвар района (есть у всех четырёх ЖК) — не дублируются."""
    open_page(page, 'index.html')
    switch(page, 'Arena City Park')
    env = scene(page)['env']
    ids = [e['id'] for e in env if e['id']]
    assert len(ids) == len(set(ids))
    uniq = set()
    for c in api.get('/complexes').json():
        if c.get('district'):
            for e in api.get(f"/complexes/{c['id']}").json()['env']:
                if e['type'] in ('lane', 'promenade'):
                    uniq.add((e['type'], e['x'], e['z'], e['rot'], e['w'], e['d']))
    types = [e['type'] for e in env]
    assert types.count('lane') + types.count('promenade') == len(uniq)


def test_ev_chargers_outside_courtyards(page, has_showcase):
    """Электрозарядные станции — снаружи, у фасада: ни одна не лежит внутри двора очереди (квадрата корпусов)."""
    open_page(page, 'index.html')
    switch(page, 'Arena City Park')
    res = page.evaluate("""() => { const ev = state.active.env.filter(e => e.type === 'ev_charger');
        const inside = ev.filter(e => APP.Scene.site.phases.some(p => e.x > p.minX + 16.2 && e.x < p.maxX - 16.2 && e.z > p.minZ + 16.2 && e.z < p.maxZ - 16.2));
        const near = ev.every(e => APP.Scene.site.phases.some(p => e.x > p.minX - 5 && e.x < p.maxX + 5 && Math.abs(e.z - p.minZ) < 14));
        return [ev.length, inside.length, near]; }""")
    assert res[0] == 6 and res[1] == 0 and res[2]


def test_ramp_hole_and_yard_labels(page, has_showcase):
    """Рампа во дворе: у каждой очереди проём в земле (газон и дорожки её не закрывают); подписи дворовых объектов на общем виде скрыты."""
    open_page(page, 'index.html')
    switch(page, 'Arena City Park')
    assert page.evaluate("APP.Scene.site.holes.length") == 5
    assert page.evaluate("Scene.parkings.every(P => P.trench && P.surf.visible)")
    page.evaluate("APP.Scene.cam('overview', true)")
    page.wait_for_timeout(1500)
    assert page.evaluate("APP.Scene.farLabels.filter(l => l.userData.showBelow).length") > 5
    assert page.evaluate("APP.Scene.farLabels.filter(l => l.userData.showBelow && l.visible).length") == 0


def test_admin_district_phase_storage_bays(page, has_showcase, api):
    """Админка: «Район» у ЖК, «Очередь» у корпуса, «Блоков под кладовые» у подземного паркинга, типы lane и promenade."""
    admin_login(page)
    page.wait_for_function("typeof state !== 'undefined' && state && state.complexes.length", timeout=180_000)
    cid = page.evaluate("n => state.complexes.find(c => c.name.includes(n)).id", 'Arena City Park')
    page.evaluate('id => switchCx(id)', cid)
    page.wait_for_function('id => state.active && state.active.id === id && state.active.buildings.length > 1', arg=cid, timeout=180_000)
    page.click('#t-data')
    assert page.input_value('#d-district') == 'arena-city'
    page.click('#t-build')
    assert page.locator('input[data-phase]').count() >= 25
    assert page.locator('[id^="pg-sb-"]').count() == 5
    page.click('#t-env')
    opts = page.evaluate("[...document.querySelectorAll('#env-type option')].map(o => o.value)")
    assert 'lane' in opts and 'promenade' in opts

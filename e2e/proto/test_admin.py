"""Админка (admin.html): вход, правки через API, обновление витрины, CRUD ЖК и корпусов, вкладки."""
import pathlib
import sys
import time
from conftest import ADMIN, EDITOR, real_errors
from proto_helpers import (open_page, admin_login, pick_unit, cx, all_units, programs)  # noqa: F401


def test_login_wrong_and_right_password(page):
    open_page(page, 'admin.html')
    assert page.is_visible('#login-modal')  # без токена админка закрыта окном входа
    page.fill('#login-email', ADMIN[0])
    page.fill('#login-pass', 'неверный-пароль')
    page.click('#login-btn')
    page.wait_for_selector('#login-err:not(.hidden)')
    assert 'Неверный email или пароль' in page.inner_text('#login-err')
    assert page.is_visible('#login-modal')
    assert page.evaluate("sessionStorage.getItem('zhk_token')") is None
    page.fill('#login-pass', ADMIN[1])
    page.click('#login-btn')
    page.wait_for_selector('#login-modal', state='hidden')
    assert ADMIN[0] in page.inner_text('#user-label') and 'admin' in page.inner_text('#user-label')
    assert page.evaluate("sessionStorage.getItem('zhk_token')")
    # выход возвращает окно входа и очищает токен
    page.click('#logout-btn')
    page.wait_for_selector('#login-modal', state='visible')
    assert page.evaluate("sessionStorage.getItem('zhk_token')") is None
    assert real_errors([e for e in page.errors if '401' not in e]) == []


def test_editor_cannot_delete_complex(page, api, admin_h):
    created = api.post('/complexes', json={'name': 'Тест роли'}, headers=admin_h).json()
    api.post('/complexes', json={'name': 'Тест роли 2'}, headers=admin_h)
    try:
        admin_login(page, EDITOR)
        assert 'editor' in page.inner_text('#user-label')
        page.on('dialog', lambda d: d.accept())
        page.locator(f'[data-cx="{created["id"]}"] button[aria-label="Удалить ЖК"]').click()
        page.wait_for_function("document.getElementById('toast-m').textContent.includes('Недостаточно прав')")
        assert api.get(f'/complexes/{created["id"]}').status_code == 200
    finally:
        for c in api.get('/complexes').json():
            if c['name'].startswith('Тест роли'):
                api.delete(f'/complexes/{c["id"]}', headers=admin_h)


def test_price_edit_in_admin_updates_showcase(page, api, all_units, admin_h):
    u = pick_unit(all_units, category='apartment', status='free')
    new_price = round(u['price'] + 1.3, 1)
    ctx = page.context
    shop = ctx.new_page()
    shop.errors = []
    open_page(shop, 'index.html')
    shop.evaluate('id => selectUnit(id)', u['id'])
    try:
        admin_login(page)
        page.evaluate('id => editUnit(id)', u['id'])
        page.wait_for_selector('#e-price')
        page.fill('#e-price', str(new_price))
        page.click('#e-save')
        page.wait_for_function("document.getElementById('toast-m').textContent.includes('сохранена')")
        assert api.get(f"/units/{u['id']}").json()['price'] == new_price
        # витрина узнаёт об изменении по BroadcastChannel без перезагрузки
        shop.wait_for_function(
            "p => document.querySelector('#card').innerText.replace(/\\s/g,'').includes(String(Math.round(p*1e6)))",
            arg=new_price, timeout=45_000)  # две WebGL-страницы на SwiftShader с фото-текстурами: обновление занимает до ~30 с
        # и после перезагрузки показывает новую цену
        shop.reload()
        shop.wait_for_selector('body[data-ready]', state='attached', timeout=180_000)
        shop.evaluate('id => selectUnit(id)', u['id'])
        assert str(round(new_price * 1e6)) in shop.locator('#card').inner_text().replace(' ', '').replace(' ', '')
    finally:
        api.put(f"/units/{u['id']}", json={'price': u['price']}, headers=admin_h)
        shop.close()


def test_unit_status_and_mortgage_override(page, api, all_units, admin_h):
    u = pick_unit(all_units, category='apartment', status='free')
    try:
        admin_login(page)
        page.evaluate('id => editUnit(id)', u['id'])
        page.click('#e-status button[data-s=reserved]')
        page.uncheck('.mort-ch[value=bank]')
        page.click('#e-save')
        page.wait_for_function("document.getElementById('toast-m').textContent.includes('сохранена')")
        got = api.get(f"/units/{u['id']}").json()
        assert got['status'] == 'reserved'
        assert 'bank' not in got['mortgage'] and got['mortgageOverride'] is not None
        page.click('#editor button:text-is("Авто")')  # возврат к автоматическому расчёту
        page.wait_for_function("document.getElementById('toast-m').textContent.includes('пересчитаны')")
        assert api.get(f"/units/{u['id']}").json()['mortgageOverride'] is None
    finally:
        api.put(f"/units/{u['id']}", json={'status': u['status'], 'mortgageOverride': u.get('mortgageOverride')}, headers=admin_h)


def test_complex_and_building_crud(page, api, admin_h):
    name = f'Тест CRUD {int(time.time())}'
    created = None
    page.on('dialog', lambda d: d.accept())
    try:
        admin_login(page)
        before = {c['id'] for c in api.get('/complexes').json()}
        page.click('button:has-text("ЖК"):has(i.fa-plus)')
        page.wait_for_function("document.getElementById('toast-m').textContent.includes('ЖК создан')")
        new = [c for c in api.get('/complexes').json() if c['id'] not in before]
        assert len(new) == 1
        created = new[0]['id']
        # переименование
        page.click('#t-data')
        page.fill('#d-name', name)
        page.click('button:has-text("ОК")')
        page.wait_for_function("document.getElementById('toast-m').textContent.includes('Название обновлено')")
        assert api.get(f'/complexes/{created}').json()['name'] == name
        # корпус: добавить, сменить этажность — сервер пересоздаёт квартиры
        page.click('#t-build')
        page.click('button:has-text("Жилой")')
        page.wait_for_function("document.getElementById('toast-m').textContent.includes('Корпус добавлен')")
        bld = api.get(f'/complexes/{created}').json()['buildings']
        assert len(bld) == 1 and bld[0]['floors'] == 9
        assert api.get(f'/complexes/{created}/units', params={'limit': 1}).json()['total'] == 9 * 3
        page.fill(f'[data-bld="{bld[0]["id"]}"] input[type=number] >> nth=0', '5')
        page.keyboard.press('Tab')
        page.wait_for_function(
            "() => document.querySelector('[data-bld] .text-slate-500') && document.querySelector('[data-bld] .text-slate-500').textContent.includes('15 об.')")
        assert api.get(f'/complexes/{created}/units', params={'limit': 1}).json()['total'] == 5 * 3
        # объект района
        page.click('#t-env')
        page.select_option('#env-type', 'stop')
        page.click('#p-env button:has(i.fa-plus)')
        page.wait_for_selector('[data-env][data-type=stop]')
        assert [e['type'] for e in api.get(f'/complexes/{created}').json()['env']] == ['stop']
        # вкладки заявок, журнала, файлов отображаются
        page.click('#t-audit')
        page.wait_for_selector('#audit-list >> text=create')
        page.click('#t-leads')
        page.wait_for_selector('#lead-list >> text=Заявок пока нет')
        page.click('#t-files')
        page.wait_for_selector('#asset-list >> text=Файлов нет')
        # удаление ЖК (admin)
        page.click('#t-build')
        page.locator(f'[data-cx="{created}"] button[aria-label="Удалить ЖК"]').click()
        page.wait_for_function("document.getElementById('toast-m').textContent.includes('ЖК удалён')")
        assert api.get(f'/complexes/{created}').status_code == 404
        created = None
    finally:
        if created:
            api.delete(f'/complexes/{created}', headers=admin_h)


def test_import_export(page, api, admin_h):
    created = None
    try:
        admin_login(page)
        page.click('#t-data')
        page.click('button:has-text("Экспорт проекта")')
        page.wait_for_selector('#import-modal', state='visible')
        data = page.input_value('#im-area')
        assert '"complexes"' in data and '"units"' in data
        page.click('#import-modal button:has(i.fa-xmark)')
        before = {c['id'] for c in api.get('/complexes').json()}
        expected = api.get('/complexes').json()[0]['unitCount']  # экспортируется активный (первый) ЖК
        page.click('button:has-text("Импорт JSON")')
        page.evaluate('v => { document.getElementById("im-area").value = v; }', data)  # большой JSON: fill слишком медленный
        page.click('#im-apply')
        page.wait_for_function("document.getElementById('toast-m').textContent.includes('импортирован')")
        new = [c for c in api.get('/complexes').json() if c['id'] not in before]
        assert len(new) == 1 and new[0]['unitCount'] == expected
        created = new[0]['id']
    finally:
        if created:
            api.delete(f'/complexes/{created}', headers=admin_h)


REF = pathlib.Path(__file__).resolve().parents[2] / 'contract' / 'tools'
sys.path.insert(0, str(REF))
import layouts as LAY  # noqa: E402  (эталонный генератор контракта 1.2)


def test_building_with_layout_in_admin(page, api, admin_h):
    """Корпус с шаблоном из каталога GET /layouts: две секции разной этажности; число квартир — как у эталона."""
    created = None
    bad = []
    page.on('response', lambda r: r.status >= 400 and bad.append((r.status, r.url)))
    page.on('dialog', lambda d: d.accept())
    try:
        admin_login(page)
        page.click('button:has-text("ЖК"):has(i.fa-plus)')
        page.wait_for_function("document.getElementById('toast-m').textContent.includes('ЖК создан')")
        created = [c for c in api.get('/complexes').json() if c['name'].startswith('ЖК «Новый»')][-1]['id']
        # каталог шаблонов доступен в форме
        lays = {l['id']: l for l in api.get('/layouts').json()['layouts']}
        assert page.locator('#new-layout option').count() == len(lays) + 1
        page.select_option('#new-layout', 'comfort-4')
        page.fill('#new-sections', '2')
        page.click('button:has-text("Жилой")')
        page.wait_for_function("document.getElementById('toast-m').textContent.includes('Корпус добавлен')")
        b = api.get(f'/complexes/{created}').json()['buildings'][0]
        card = page.locator(f'[data-bld="{b["id"]}"]')
        assert b['layout'] == 'comfort-4' and b['sections'] == 2 and b['geometry']
        assert b['perFloor'] == 2 * lays['comfort-4']['perFloor']
        # perFloor вычислен, а не редактируется; этажность секций редактируется
        assert card.locator('input[type=number][disabled]').count() == 2
        card.locator('[data-sec="1"]').fill('12')
        page.keyboard.press('Tab')
        page.wait_for_function("document.querySelector('[data-bld] [data-sec=\"1\"]') && document.querySelector('[data-bld] [data-sec=\"1\"]').value === '12'")
        page.wait_for_function(f"fetch('/api/v1/complexes/{created}').then(r => r.json()).then(c => c.buildings[0].floors === 12)")
        b = api.get(f'/complexes/{created}').json()['buildings'][0]
        assert b['sectionFloors'] == [9, 12] and b['floors'] == 12
        ref = LAY.generate_units(b, LAY.load_layouts())
        got = api.get(f'/complexes/{created}/units', params={'limit': 1}).json()['total']
        assert got == len(ref) and got > 0
        # третья секция: список этажности растёт, число квартир по эталону
        card.locator('[data-f=sections]').fill('3')
        page.keyboard.press('Tab')
        page.wait_for_function(f"fetch('/api/v1/complexes/{created}').then(r => r.json()).then(c => c.buildings[0].sections === 3)")
        b = api.get(f'/complexes/{created}').json()['buildings'][0]
        assert len(b['sectionFloors']) == 3
        got = api.get(f'/complexes/{created}/units', params={'limit': 1}).json()['total']
        assert got == len(LAY.generate_units(b, LAY.load_layouts()))
        # возврат к сетке: perFloor снова редактируется
        card.locator('[data-f=layout]').select_option('')
        page.wait_for_function(f"fetch('/api/v1/complexes/{created}').then(r => r.json()).then(c => c.buildings[0].layout === null)")
        assert api.get(f'/complexes/{created}').json()['buildings'][0]['geometry'] is None
        errs = real_errors(page.errors)
        assert errs == [], (errs, bad)
    finally:
        if created:
            api.delete(f'/complexes/{created}', headers=admin_h)


def test_underground_finishes_env_dims_in_admin(page, api, admin_h):
    """Этап 4 (admin.html): подземный паркинг w × d, отделки корпуса, габариты объекта района."""
    created = None
    page.on('dialog', lambda d: d.accept())
    try:
        admin_login(page)
        page.click('button:has-text("ЖК"):has(i.fa-plus)')
        page.wait_for_function("document.getElementById('toast-m').textContent.includes('ЖК создан')")
        created = [c for c in api.get('/complexes').json() if c['name'].startswith('ЖК «Новый»')][-1]['id']
        page.select_option('#new-layout', 'comfort-4')
        page.click('button:has-text("Жилой")')
        page.wait_for_function("document.getElementById('toast-m').textContent.includes('Корпус добавлен')")
        page.click('button:has-text("Паркинг")')
        page.wait_for_function("document.querySelectorAll('[data-bld]').length === 2")
        pk = [b for b in api.get(f'/complexes/{created}').json()['buildings'] if b['kind'] == 'parking'][0]
        card = page.locator(f'[data-bld="{pk["id"]}"]')
        card.locator('select').last.select_option('underground')
        page.wait_for_function(f"document.querySelector('#pg-w-{pk['id']}') !== null")
        page.fill(f'#pg-w-{pk["id"]}', '60')
        page.keyboard.press('Tab')
        page.fill(f'#pg-d-{pk["id"]}', '50')
        page.keyboard.press('Tab')
        page.wait_for_function(f"fetch('/api/v1/complexes/{created}').then(r => r.json()).then(c => c.buildings.find(b => b.kind === 'parking').w === 60)")
        pk = [b for b in api.get(f'/complexes/{created}').json()['buildings'] if b['kind'] == 'parking'][0]
        assert pk['geometry']['type'] == 'underground' and pk['perFloor'] > 20
        page.wait_for_selector('[data-testid=parking-summary]')
        assert 'МГН' in page.inner_text('[data-testid=parking-summary]')
        # отделки: снять «Черновая» — первая становится White Box
        res = [b for b in api.get(f'/complexes/{created}').json()['buildings'] if b['kind'] == 'residential'][0]
        rc = page.locator(f'[data-bld="{res["id"]}"] [data-testid=finishes] input').first
        rc.uncheck()
        page.wait_for_function(f"fetch('/api/v1/complexes/{created}').then(r => r.json()).then(c => c.buildings.find(b => b.kind === 'residential').finishes.length === 2)")
        # район: габариты и «по каталогу»
        page.click('#t-env')
        page.select_option('#env-type', 'clinic')
        page.click('button[onclick="addEnv()"]')
        page.wait_for_selector('[data-env][data-type=clinic]')
        e = api.get(f'/complexes/{created}').json()['env'][0]
        box = page.locator(f'[data-env="{e["id"]}"]')
        box.locator('[data-dim=w]').fill('70')
        page.keyboard.press('Tab')
        page.wait_for_function(f"fetch('/api/v1/complexes/{created}').then(r => r.json()).then(c => c.env[0].w === 70)")
        page.locator(f'[data-env="{e["id"]}"] button:has-text("по каталогу")').click()
        page.wait_for_function(f"fetch('/api/v1/complexes/{created}').then(r => r.json()).then(c => c.env[0].w === null)")
        errs = real_errors(page.errors)
        assert errs == [], errs
    finally:
        if created:
            api.delete(f'/complexes/{created}', headers=admin_h)

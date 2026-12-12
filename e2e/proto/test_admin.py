"""Админка (admin.html): вход, правки через API, обновление витрины, CRUD ЖК и корпусов, вкладки."""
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
            arg=new_price, timeout=15_000)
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
        page.uncheck('.mort-ch[value=base]')
        page.click('#e-save')
        page.wait_for_function("document.getElementById('toast-m').textContent.includes('сохранена')")
        got = api.get(f"/units/{u['id']}").json()
        assert got['status'] == 'reserved'
        assert 'base' not in got['mortgage'] and got['mortgageOverride'] is not None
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
        page.click('button:has-text("Импорт JSON")')
        page.fill('#im-area', data)
        page.click('#im-apply')
        page.wait_for_function("document.getElementById('toast-m').textContent.includes('импортирован')")
        new = [c for c in api.get('/complexes').json() if c['id'] not in before]
        assert len(new) == 1 and new[0]['unitCount'] == 91
        created = new[0]['id']
    finally:
        if created:
            api.delete(f'/complexes/{created}', headers=admin_h)

"""Админка на React (/app/admin): вход, ЖК, корпуса, квартиры, район, файлы, роли, выход."""
import re, time, pathlib, pytest
from playwright.sync_api import expect
from conftest import WEB, ADMIN, EDITOR, real_errors

ADMIN_URL = WEB + '/admin'
SHOTS = pathlib.Path('/home/claude/shots/b2')


def login(page, who=ADMIN):
    page.goto(ADMIN_URL)
    page.get_by_label('Email').fill(who[0])
    page.get_by_label('Пароль').fill(who[1])
    page.get_by_role('button', name='Войти').click()
    expect(page.get_by_test_id('who')).to_contain_text(who[0])


def section(page, name):
    page.get_by_role('navigation', name='Разделы').get_by_role('link', name=name, exact=True).click()


@pytest.fixture()
def complex_(api, admin_h):
    """Пустой ЖК для теста; удаляется после."""
    r = api.post('/complexes', json={'name': f'Тест админки {time.time_ns()}'}, headers=admin_h)
    r.raise_for_status()
    c = r.json()
    yield c
    api.delete(f"/complexes/{c['id']}", headers=admin_h)


def demo(api):
    """Демо-ЖК «Аврора» из сида."""
    return next(c for c in api.get('/complexes').json() if 'Аврора' in c['name'])


def pick_complex(page, c):
    page.get_by_label('Текущий ЖК').select_option(c['id'])


def test_login_wrong_then_right(page):
    page.goto(ADMIN_URL)
    page.get_by_label('Email').fill(ADMIN[0])
    page.get_by_label('Пароль').fill('неверный-пароль')
    page.get_by_role('button', name='Войти').click()
    expect(page.get_by_role('alert')).to_contain_text('Неверный email или пароль')
    page.get_by_label('Пароль').fill(ADMIN[1])
    page.get_by_role('button', name='Войти').click()
    expect(page.get_by_test_id('who')).to_contain_text('админ')
    SHOTS.mkdir(parents=True, exist_ok=True)
    page.screenshot(path=str(SHOTS / 'complexes.png'))
    # 401 неверного пароля и favicon попадают в консоль как «Failed to load resource»; остальных ошибок быть не должно
    assert [e for e in real_errors(page.errors) if 'Failed to load resource' not in e] == []


def test_create_complex_add_building_units(page, api, admin_h):
    name = f'Новый ЖК {time.time_ns()}'
    login(page)
    page.get_by_role('button', name='Создать ЖК').click()
    page.get_by_label('Название').fill(name)
    page.get_by_role('button', name='Сохранить').click()
    try:
        expect(page.get_by_role('button', name=name, exact=True)).to_be_visible()
        cid = next(c['id'] for c in api.get('/complexes').json() if c['name'] == name)
        section(page, 'Корпуса')
        page.get_by_role('button', name='Добавить корпус').click()
        page.get_by_label('Название').fill('Корпус Т')
        page.get_by_label('Код (до 3 символов)').fill('T')
        page.get_by_label('Этажей (1–60)').fill('5')
        page.get_by_label('Квартир на этаже (1–60)').fill('3')
        page.get_by_label('x, м').fill('4')
        page.get_by_role('button', name='Сохранить').click()
        expect(page.get_by_role('cell', name='Корпус Т', exact=True)).to_be_visible()
        page.screenshot(path=str(SHOTS / 'buildings.png'))
        total = api.get(f'/complexes/{cid}/units', params={'limit': 500}).json()['total']
        assert total == 5 * 3
        # валидация: этажей 0 — ошибка, запрос не уходит
        page.get_by_role('button', name='Добавить корпус').click()
        page.get_by_label('Название').fill('Плохой')
        page.get_by_label('Код (до 3 символов)').fill('X')
        page.get_by_label('Этажей (1–60)').fill('0')
        page.get_by_role('button', name='Сохранить').click()
        expect(page.get_by_text('Целое число от 1 до 60')).to_be_visible()
        page.keyboard.press('Escape')
        expect(page.get_by_role('dialog')).to_have_count(0)
        assert len(api.get(f'/complexes/{cid}').json()['buildings']) == 1
    finally:
        for c in api.get('/complexes').json():
            if c['name'] == name:
                api.delete(f"/complexes/{c['id']}", headers=admin_h)


def test_edit_unit_price(page, api, admin_h):
    cx = demo(api)
    unit = api.get(f"/complexes/{cx['id']}/units", params={'category': 'apartment', 'status': 'free', 'limit': 1}).json()['items'][0]
    old = unit['price']
    login(page)
    section(page, 'Квартиры')
    page.get_by_label('Статус').first.select_option('free')  # фильтр
    row = page.locator(f'tr[data-unit="{unit["number"]}"]')
    expect(row).to_be_visible()
    row.get_by_role('button', name=f'Изменить {unit["number"]}').click()
    edit = page.get_by_role('row', name=f'Правка {unit["number"]}')
    new = round(old + 0.5, 2)
    edit.get_by_label('Цена, млн ₽').fill(str(new).replace('.', ','))
    edit.get_by_role('button', name='Сохранить').click()
    expect(page.get_by_text('Сохранено')).to_be_visible()
    try:
        assert api.get(f"/units/{unit['id']}").json()['price'] == new
    finally:
        api.put(f"/units/{unit['id']}", json={'price': old}, headers=admin_h)


def test_units_filters_and_pages(page, api):
    cx = demo(api)
    login(page)
    section(page, 'Квартиры')
    expect(page.get_by_test_id('range')).to_contain_text('из')
    page.get_by_label('Категория').select_option('parking')
    total = api.get(f"/complexes/{cx['id']}/units", params={'category': 'parking'}).json()['total']
    expect(page.get_by_test_id('range')).to_have_text(f'1–{min(50, total)} из {total}')
    page.get_by_label('Категория').select_option('')
    all_total = api.get(f"/complexes/{cx['id']}/units").json()['total']
    page.get_by_label('На странице', exact=True).select_option('25')
    page.get_by_role('button', name='Вперёд').click()
    expect(page.get_by_test_id('range')).to_have_text(f'26–50 из {all_total}')
    page.screenshot(path=str(SHOTS / 'units.png'))


def test_env_object_with_model(page, api, complex_):
    login(page)
    pick_complex(page, complex_)
    section(page, 'Район')
    page.get_by_role('button', name='Добавить объект').click()
    page.get_by_label('Название').fill('Школа с моделью')
    page.get_by_label('Тип').select_option('school')
    page.get_by_role('radio', name=re.compile(r'^building-k ')).click()
    page.screenshot(path=str(SHOTS / 'env-model.png'))
    page.get_by_role('button', name='Сохранить').click()
    expect(page.get_by_role('cell', name='Школа с моделью', exact=True)).to_be_visible()
    env = api.get(f"/complexes/{complex_['id']}").json()['env']
    assert [e['model'] for e in env] == ['kenney-city-commercial/building-k']


def test_upload_css_asset(page, api, complex_, tmp_path):
    css = tmp_path / 'glow.css'
    css.write_text('.o{box-shadow:0 0 8px #6366f1}')
    login(page)
    pick_complex(page, complex_)
    section(page, 'Файлы')
    page.get_by_label('Вид файла').select_option('css')
    page.get_by_test_id('asset-file').set_input_files(str(css))
    page.get_by_role('button', name='Загрузить').click()
    expect(page.locator('[data-asset="glow.css"]')).to_be_visible()
    assets = api.get(f"/complexes/{complex_['id']}/assets", params={'kind': 'css'}).json()
    assert [a['filename'] for a in assets] == ['glow.css']
    page.screenshot(path=str(SHOTS / 'assets.png'))


def test_render_without_server_shows_notice(page, complex_):
    # Бэкенд без RENDERER_URL отвечает 501. Подменяем ответ, чтобы тест не зависел от того, подключён ли рендер
    def not_implemented(route):
        if route.request.method == 'POST':
            return route.fulfill(status=501, content_type='application/json',
                                 body='{"error":{"code":"unsupported","message":"Серверный рендер не подключён"}}')
        return route.continue_()
    page.route('**/api/v1/complexes/*/render-jobs', not_implemented)
    login(page)
    pick_complex(page, complex_)
    section(page, 'Рендер')
    page.get_by_role('button', name='Запустить').click()
    expect(page.get_by_test_id('render-notice')).to_be_visible()
    page.screenshot(path=str(SHOTS / 'render.png'))


def test_editor_has_no_audit_and_cannot_delete(page, complex_):
    login(page, EDITOR)
    nav = page.get_by_role('navigation', name='Разделы')
    expect(nav.get_by_role('link', name='Журнал')).to_have_count(0)
    page.goto(ADMIN_URL + '/audit')
    expect(page).to_have_url(ADMIN_URL + '/complexes')
    expect(page.get_by_role('button', name=f'Удалить {complex_["name"]}')).to_be_disabled()


def test_admin_sees_audit_and_logout(page):
    login(page)
    section(page, 'Журнал')
    expect(page.get_by_role('table', name='Журнал изменений')).to_be_visible()
    page.get_by_role('button', name='Выйти').click()
    expect(page.get_by_role('heading', name='Вход в админку')).to_be_visible()
    page.goto(ADMIN_URL + '/units')
    expect(page.get_by_role('heading', name='Вход в админку')).to_be_visible()


def test_expired_token_returns_to_login(page):
    login(page)
    section(page, 'Заявки')
    page.evaluate("""() => { const s = JSON.parse(sessionStorage.getItem('zhk-auth')); s.state.token = 'broken'; sessionStorage.setItem('zhk-auth', JSON.stringify(s)); }""")
    page.reload()
    expect(page.get_by_role('heading', name='Вход в админку')).to_be_visible()


def test_map_drag_changes_coordinates(page, api, admin_h, complex_):
    b = api.post(f"/complexes/{complex_['id']}/buildings", headers=admin_h,
                 json={'name': 'К', 'code': 'K', 'kind': 'residential', 'floors': 2, 'perFloor': 2, 'x': 0, 'z': 0}).json()
    login(page)
    pick_complex(page, complex_)
    section(page, 'Корпуса')
    box = page.get_by_test_id(f"map-building-{b['id']}").locator('rect').first
    bb = box.bounding_box()
    cx, cy = bb['x'] + bb['width'] / 2, bb['y'] + bb['height'] / 2
    page.mouse.move(cx, cy)
    page.mouse.down()
    page.mouse.move(cx + 60, cy + 40, steps=6)
    page.mouse.up()
    expect(page.get_by_text(f'Корпус «K»: x')).to_be_visible()
    got = api.get(f"/complexes/{complex_['id']}").json()['buildings'][0]
    assert got['x'] > 0 and got['z'] > 0 and got['x'] == int(got['x'])
    page.screenshot(path=str(SHOTS / 'map-drag.png'))


def test_render_jobs_list_stale_and_viewer(page, complex_):
    """Ответы рендера подменяем: бэкенд без сервиса рендера отдаёт пустой список."""
    import json
    cid = complex_['id']
    manifest = {'list': [{'img': f'http://x/{i}.png', 'az': i * 30, 'el': 20} for i in range(3)]}
    jobs = [
        {'id': 'j1', 'complexId': cid, 'kind': 'frames', 'state': 'done', 'quality': 'preview', 'geometryHash': 'old', 'progress': 1,
         'createdAt': '2026-12-12T10:00:00Z', 'manifestUrl': 'http://x/manifest.json'},
        {'id': 'j2', 'complexId': cid, 'kind': 'panos', 'state': 'running', 'quality': 'final', 'geometryHash': 'old', 'progress': 0.4, 'createdAt': '2026-12-12T10:05:00Z'},
    ]
    page.route(f'**/complexes/{cid}/render-jobs', lambda r: r.fulfill(json=jobs) if r.request.method == 'GET' else r.continue_())
    page.route('http://x/manifest.json', lambda r: r.fulfill(json=manifest, headers={'access-control-allow-origin': '*'}))
    page.route('http://x/*.png', lambda r: r.fulfill(status=200, content_type='image/svg+xml', body='<svg xmlns="http://www.w3.org/2000/svg" width="64" height="36"/>'))
    login(page)
    pick_complex(page, complex_)
    section(page, 'Рендер')
    expect(page.get_by_text('устарел')).to_be_visible()
    expect(page.get_by_role('progressbar').nth(1)).to_have_attribute('aria-valuenow', '40')
    page.get_by_role('button', name='Смотреть').click()
    expect(page.get_by_role('list', name='Лента кадров').get_by_role('button')).to_have_count(3)
    page.keyboard.press('Escape')
    expect(page.get_by_role('dialog')).to_have_count(0)
    page.screenshot(path=str(SHOTS / 'render-jobs.png'))

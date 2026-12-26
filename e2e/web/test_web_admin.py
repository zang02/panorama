"""Админка на React (/app/admin): вход, ЖК, корпуса, квартиры, район, файлы, роли, выход."""
import re, time, pathlib, pytest
from playwright.sync_api import expect
from conftest import WEB, ADMIN, EDITOR, real_errors

ADMIN_URL = WEB + '/admin'
SHOTS = pathlib.Path('/tmp/zhk-shots/b2')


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
    row.get_by_role('button', name=f'Изменить {unit["label"]}').click()
    edit = page.get_by_role('row', name=f'Правка {unit["label"]}')
    new = round(old + 0.5, 2)
    edit.get_by_label('Цена, млн ₸').fill(str(new).replace('.', ','))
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


# ---------- Секционные корпуса (контракт 1.2) ----------

import sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2] / 'contract' / 'tools'))
import layouts as ref  # эталонный генератор contract/tools/layouts.py


def test_building_with_layout_two_sections(page, api, admin_h, complex_):
    """Корпус с шаблоном comfort-8 из двух секций разной этажности: число квартир = эталону."""
    lays = ref.load_layouts()
    spec = {'code': 'Ш', 'kind': 'residential', 'layout': 'comfort-8', 'sections': 2, 'sectionFloors': [5, 9], 'floors': 9}
    expected = ref.generate_units(spec, lays)
    login(page)
    pick_complex(page, complex_)
    section(page, 'Корпуса')
    page.get_by_role('button', name='Добавить корпус').click()
    page.get_by_label('Название').fill('Ступенчатый')
    page.get_by_label('Код (до 3 символов)').fill('Ш')
    # перед выбором шаблона — сетка
    expect(page.get_by_label('Квартир на этаже (1–60)')).to_be_visible()
    page.get_by_role('radio', name='Без шаблона (сетка)').click()
    page.locator('[data-layout="comfort-8"]').click()
    expect(page.get_by_label('Квартир на этаже (1–60)')).to_have_count(0)  # perFloor скрыт
    page.get_by_label('Секций (1–12)').fill('2')
    page.get_by_label('Этажей в секции 1').fill('5')
    page.get_by_label('Этажей в секции 2').fill('9')
    expect(page.get_by_test_id('per-floor-computed')).to_have_value('16')
    expect(page.get_by_test_id('section-plan')).to_be_visible()
    assert page.get_by_test_id('section-plan').locator('[data-testid="slot"]').count() == 8 * 2
    assert page.get_by_test_id('section-plan').locator('[data-testid="core"]').count() == 2
    expect(page.get_by_test_id('unit-count')).to_contain_text(f'всего {len(expected)}')
    page.set_viewport_size({'width': 1440, 'height': 1500})
    page.get_by_role('dialog').screenshot(path=str(SHOTS / 'building-layout-form.png'))
    page.set_viewport_size({'width': 1440, 'height': 900})
    page.get_by_role('button', name='Сохранить').click()
    expect(page.get_by_role('cell', name='Ступенчатый', exact=True)).to_be_visible()
    b = api.get(f"/complexes/{complex_['id']}").json()['buildings'][0]
    assert b['layout'] == 'comfort-8' and b['sections'] == 2 and b['sectionFloors'] == [5, 9] and b['floors'] == 9
    assert b['perFloor'] == 16 and b['geometry']['length'] == 60.0
    units = api.get(f"/complexes/{complex_['id']}/units", params={'limit': 500}).json()
    assert units['total'] == len(expected)
    assert sorted(u['number'] for u in units['items']) == sorted(u['number'] for u in expected)
    # карта: контур по geometry.length × geometry.depth и две секции с этажностью
    geo = page.get_by_test_id(f"geo-{b['id']}")
    expect(geo).to_contain_text('5 эт.')
    expect(geo).to_contain_text('9 эт.')
    box = page.get_by_test_id(f"map-building-{b['id']}").locator('rect').first.bounding_box()
    assert abs(box['width'] / box['height'] - 60.0 / 16.2) < 0.08
    page.screenshot(path=str(SHOTS / 'buildings-layout.png'))
    # редактирование: форма подхватывает шаблон и этажность секций
    page.get_by_role('button', name='Изменить Ступенчатый').click()
    expect(page.get_by_label('Этажей в секции 2')).to_have_value('9')
    expect(page.locator('[data-layout="comfort-8"]')).to_have_attribute('aria-checked', 'true')
    page.keyboard.press('Escape')
    # квартиры: колонки «Секция», «Фасад», «угловая»
    section(page, 'Квартиры')
    page.get_by_label('Категория').select_option('apartment')
    corner = next(u for u in expected if u['category'] == 'apartment' and u['corner'])
    row = page.locator(f'tr[data-unit="{corner["number"]}"]')
    page.get_by_role('combobox', name='На странице').select_option('200')
    expect(row).to_be_visible()
    expect(row.get_by_test_id('section')).to_have_text(str(corner['section']))
    expect(row.get_by_test_id('facade')).to_contain_text('угловая')
    back = next(u for u in expected if u['category'] == 'apartment' and u['side'] == 'back' and not u['corner'])
    expect(page.locator(f'tr[data-unit="{back["number"]}"]').get_by_test_id('facade')).to_contain_text('двор')
    page.screenshot(path=str(SHOTS / 'units-layout.png'))


def test_layout_validation_and_grid_still_works(page, api, admin_h, complex_):
    login(page)
    pick_complex(page, complex_)
    section(page, 'Корпуса')
    page.get_by_role('button', name='Добавить корпус').click()
    page.get_by_label('Название').fill('Плохая секция')
    page.get_by_label('Код (до 3 символов)').fill('П')
    page.locator('[data-layout="premium-2"]').click()
    page.get_by_label('Этажей в секции 1').fill('0')
    page.get_by_role('button', name='Сохранить').click()
    expect(page.get_by_text('Этажность каждой секции')).to_be_visible()
    assert api.get(f"/complexes/{complex_['id']}").json()['buildings'] == []
    page.get_by_label('Этажей в секции 1').fill('3')
    page.get_by_role('button', name='Сохранить').click()
    expect(page.get_by_role('cell', name='Плохая секция', exact=True)).to_be_visible()
    b = api.get(f"/complexes/{complex_['id']}").json()['buildings'][0]
    assert b['layout'] == 'premium-2' and b['floors'] == 3


def test_demo_units_show_section_and_side(page, api):
    cx = demo(api)
    login(page)
    section(page, 'Квартиры')
    page.get_by_label('Категория').select_option('apartment')
    expect(page.get_by_role('columnheader', name='Секция')).to_be_visible()
    expect(page.get_by_role('columnheader', name='Фасад')).to_be_visible()
    expect(page.get_by_test_id('facade').first).to_be_visible()
    section(page, 'Корпуса')
    expect(page.get_by_test_id('layout-cell').first).not_to_have_text('сетка')
    page.screenshot(path=str(SHOTS / 'buildings-demo.png'))


# ---------- Этап 4: подземный паркинг, отделки, габариты объектов района, тенге ----------
S4 = pathlib.Path('/tmp/zhk-shots/s4')


def test_underground_parking_generation(page, api, admin_h, complex_):
    """Подземный паркинг w × d: места и превью плана, пересборка, сводка с МГН."""
    S4.mkdir(parents=True, exist_ok=True)
    login(page)
    pick_complex(page, complex_)
    section(page, 'Корпуса')
    page.get_by_role('button', name='Добавить корпус').click()
    page.get_by_label('Название').fill('Подземный')
    page.get_by_label('Код (до 3 символов)').fill('P')
    page.get_by_label('Тип', exact=True).select_option('parking')
    page.get_by_label('Вид паркинга').select_option('underground')
    expect(page.get_by_test_id('parking-gen')).to_be_visible()
    page.get_by_label('Ширина паркинга w').fill('70')
    page.get_by_label('Глубина паркинга d').fill('60')
    page.get_by_label('Уровней (1–3)').fill('2')
    page.get_by_role('button', name='Сохранить').click()
    expect(page.get_by_role('cell', name='Подземный', exact=True)).to_be_visible()
    b = api.get(f"/complexes/{complex_['id']}").json()['buildings'][0]
    assert b['w'] == 70 and b['d'] == 60 and b['floors'] == 2 and b['geometry']['type'] == 'underground'
    total_all = api.get(f"/complexes/{complex_['id']}/units", params={'limit': 1}).json()['total']
    stor = api.get(f"/complexes/{complex_['id']}/units", params={'limit': 1, 'category': 'storage'}).json()['total']
    total = total_all - stor  # места без кладовых
    assert total > 50 and stor > 0
    # контур на генплане
    expect(page.get_by_test_id(f"parking-{b['id']}")).to_be_visible()
    # превью в диалоге: сводка и места
    page.get_by_role('button', name='Изменить Подземный').click()
    dlg = page.get_by_role('dialog')
    expect(dlg.get_by_test_id('parking-summary')).to_contain_text(f'всего {total}')
    expect(dlg.get_by_test_id('parking-summary')).to_contain_text('МГН')
    # число кладовых — только чтение, из расчёта
    expect(dlg.get_by_test_id('parking-storages')).to_contain_text(f'всего {stor}')
    assert dlg.get_by_test_id('parking-plan').locator('[data-storage]').count() == sum(1 for u in api.get(f"/complexes/{complex_['id']}/units", params={'category': 'storage', 'limit': 500}).json()['items'] if u['floor'] == 1)
    assert dlg.get_by_test_id('parking-plan').locator('[data-spot]').count() == b['perFloor']
    assert dlg.get_by_test_id('parking-plan').locator('[data-testid=admin-lane]').count() >= 3
    page.get_by_role('dialog').screenshot(path=str(S4 / 'adm-parking-dialog.png'))
    # пересборка не меняет число мест
    page.get_by_role('button', name='Пересобрать паркинг').click()
    page.wait_for_timeout(800)
    assert api.get(f"/complexes/{complex_['id']}/units", params={'limit': 1}).json()['total'] == total_all
    page.keyboard.press('Escape')
    page.screenshot(path=str(S4 / 'adm-buildings-parking.png'))
    # квартиры и места: тип места, уровень
    section(page, 'Квартиры')
    page.get_by_label('Уровень паркинга').select_option('2')
    expect(page.locator('[data-testid="facade"]').first).to_contain_text(re.compile('стандартное|широкое|для МГН'))
    page.screenshot(path=str(S4 / 'adm-units-parking.png'))


def test_finishes_change_prices(page, api, admin_h, complex_):
    """Отделки корпуса: порядок и состав меняют цены квартир в таблице."""
    r = api.post(f"/complexes/{complex_['id']}/buildings", headers=admin_h,
                 json={'name': 'Жилой', 'code': 'A', 'kind': 'residential', 'floors': 3, 'layout': 'comfort-8', 'sections': 1})
    r.raise_for_status()
    login(page)
    pick_complex(page, complex_)
    section(page, 'Корпуса')
    page.get_by_role('button', name='Изменить Жилой').click()
    expect(page.get_by_test_id('finishes')).to_contain_text('+35 тыс. ₸/м²')
    page.get_by_test_id('finishes').get_by_role('checkbox', name='Черновая').uncheck()
    expect(page.get_by_test_id('finishes').get_by_role('checkbox', name='Черновая')).not_to_be_checked()
    page.get_by_role('button', name='Сохранить').click()
    expect(page.get_by_role('dialog')).to_have_count(0)
    b = api.get(f"/complexes/{complex_['id']}").json()['buildings'][0]
    assert b['finishes'] == ['whitebox', 'turnkey']
    section(page, 'Квартиры')
    page.get_by_label('Категория').select_option('apartment')
    cell = page.get_by_test_id('finish-prices').first
    expect(cell).to_contain_text('Предчистовая')
    expect(cell).to_contain_text('Чистовая')
    expect(cell).not_to_contain_text('Черновая')
    expect(cell).to_contain_text('млн ₸')
    page.screenshot(path=str(S4 / 'adm-units-finishes.png'))


def test_env_object_real_size_on_map(page, api, admin_h, complex_):
    """Объект района с w/d рисуется на генплане в реальном размере; без — по каталогу."""
    login(page)
    pick_complex(page, complex_)
    section(page, 'Район')
    page.get_by_role('button', name='Добавить объект').click()
    page.get_by_label('Тип', exact=True).select_option('clinic')
    page.get_by_label('Название').fill('Поликлиника №3')
    page.get_by_label('Ширина w').fill('60')
    page.get_by_label('Глубина d').fill('20')
    page.get_by_role('button', name='Сохранить').click()
    expect(page.get_by_role('cell', name='Поликлиника №3', exact=True)).to_be_visible()
    e = api.get(f"/complexes/{complex_['id']}").json()['env'][0]
    assert e['type'] == 'clinic' and e['w'] == 60 and e['d'] == 20
    box = page.get_by_test_id(f"map-env-{e['id']}").locator('rect').first.bounding_box()
    assert abs(box['width'] / box['height'] - 3.0) < 0.1
    expect(page.get_by_test_id('env-size').first).to_contain_text('60 × 20')
    # «по каталогу»: w/d сбрасываются в null, габарит каталога 66 × 18
    page.get_by_role('button', name='Изменить Поликлиника №3').click()
    expect(page.get_by_label('Ширина w')).to_have_attribute('placeholder', '66')
    page.get_by_role('button', name='По каталогу').click()
    page.get_by_role('button', name='Сохранить').click()
    page.wait_for_timeout(800)
    e = api.get(f"/complexes/{complex_['id']}").json()['env'][0]
    assert e['w'] is None and e['d'] is None
    box = page.get_by_test_id(f"map-env-{e['id']}").locator('rect').first.bounding_box()
    assert abs(box['width'] / box['height'] - 66 / 18) < 0.1
    page.screenshot(path=str(S4 / 'adm-env-clinic.png'))


def test_gate_object_created(page, api, complex_):
    login(page)
    pick_complex(page, complex_)
    section(page, 'Район')
    page.get_by_role('button', name='Добавить объект').click()
    page.get_by_label('Название').fill('Главный въезд')
    page.get_by_label('Тип').select_option('gate')
    page.get_by_role('button', name='Сохранить').click()
    expect(page.get_by_role('cell', name='Главный въезд', exact=True)).to_be_visible()
    env = api.get(f"/complexes/{complex_['id']}").json()['env']
    assert [e['type'] for e in env] == ['gate']
    page.screenshot(path='/tmp/zhk-shots/s5/web-admin-gate.png')


# ---------- этап 6: кладовые в админке, привязка поворота ограждения ----------

def test_storage_units_in_admin_and_price_edit(page, api, admin_h):
    cx = demo(api)
    login(page)
    pick_complex(page, cx)
    section(page, 'Квартиры')
    page.get_by_label('Категория').select_option('storage')
    want = api.get(f"/complexes/{cx['id']}/units", params={'category': 'storage', 'limit': 1}).json()['total']
    assert want == 20
    expect(page.get_by_text(f'1–20 из {want}')).to_be_visible()
    rows = page.locator('tr[data-unit]')
    expect(rows.first).to_contain_text('Кладовая')
    expect(rows.first.locator('[data-testid=facade]')).to_contain_text('кладовая')
    assert rows.count() == 20
    first = rows.first.get_attribute('data-unit')
    assert '-К' in first
    old = next(u for u in api.get(f"/complexes/{cx['id']}/units", params={'category': 'storage', 'limit': 50}).json()['items'] if u['number'] == first)
    # цена правится как у места
    rows.first.get_by_role('button', name=re.compile('Изменить')).click()
    edit = page.get_by_role('row', name=f'Правка {old["label"]}')
    price = edit.get_by_label('Цена, млн ₸')
    price.fill('3.9')
    edit.get_by_role('button', name='Сохранить').click()
    try:
        page.wait_for_function("(n) => !document.querySelector(`tr[aria-label=\"Правка ${n}\"]`)", arg=old['label'], timeout=10_000)
        got = next(u for u in api.get(f"/complexes/{cx['id']}/units", params={'category': 'storage', 'limit': 50}).json()['items'] if u['number'] == first)
        assert got['price'] == 3.9
    finally:  # вернуть цену демо
        api.patch(f"/units/{old['id']}", json={'price': old['price']}, headers=admin_h)
    page.screenshot(path='/tmp/zhk-shots/s6/web-admin-storage.png')


def test_map_rotation_snaps_for_fence(page, api, admin_h, complex_):
    f = api.post(f"/complexes/{complex_['id']}/env", headers=admin_h,
                 json={'type': 'fence', 'name': 'Ограждение', 'x': 0, 'z': 0, 'rot': 0, 'w': 20, 'd': 0.4}).json()
    login(page)
    pick_complex(page, complex_)
    section(page, 'Район')
    it = page.get_by_test_id(f"map-env-{f['id']}")
    it.locator('rect').first.click(force=True)
    handle = page.get_by_test_id('rot-handle')
    expect(handle).to_be_visible()
    hb = handle.bounding_box()
    box = it.locator('rect').first.bounding_box()
    cx, cy = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
    # тянем ручку почти на восток (угол ≈ 80°): без привязки вышло бы 80°, с привязкой — 90°
    page.mouse.move(hb['x'] + hb['width'] / 2, hb['y'] + hb['height'] / 2)
    page.mouse.down()
    page.mouse.move(cx + 120, cy + 20, steps=8)
    page.mouse.up()
    page.wait_for_timeout(800)
    got = next(e for e in api.get(f"/complexes/{complex_['id']}").json()['env'] if e['id'] == f['id'])
    assert got['rot'] in (0, 90, 180, 270) and got['rot'] != 0


def test_corner_section_in_form(page, api, admin_h, complex_):
    """Примыкание корпуса со стороны двора (контракт 1.15): план показывает угловую секцию, счётчик и сервер дают одно число квартир."""
    cid = complex_['id']
    r = api.post(f'/complexes/{cid}/buildings', headers=admin_h, json={'name': 'Угловой', 'code': 'У', 'kind': 'residential', 'layout': 'arena-lite-6', 'sections': 2, 'floors': 6})
    assert r.status_code == 201, r.text
    b = r.json()
    was = api.get(f'/complexes/{cid}/units', params={'buildingId': b['id'], 'category': 'apartment', 'limit': 1}).json()['total']
    login(page)
    pick_complex(page, complex_)
    section(page, 'Корпуса')
    page.get_by_role('button', name='Изменить Угловой').click()
    page.get_by_test_id('jointEnd').select_option('yard')
    expect(page.get_by_test_id('corner-section')).to_have_count(1)
    n = int(page.get_by_test_id('unit-count').inner_text().split('создано: ')[1].split(' ')[0])
    assert n == was - 2

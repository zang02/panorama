"""Витрина (index.html) на данных API: загрузка, фильтры, карточка, заявка."""
import time
from conftest import ADMIN, real_errors
from proto_helpers import (open_page, admin_login, pick_unit, cx, all_units, programs)  # noqa: F401


def test_showcase_loads_from_api(page, all_units, cx):
    open_page(page, 'index.html')
    assert page.get_attribute('#mode-badge', 'data-mode') == 'api'
    assert 'API' in page.inner_text('#mode-badge')
    total = len(all_units)
    assert total == cx['unitCount'] and total > 0
    assert int(page.inner_text('#f-count')) == total
    legend = sum(int(page.inner_text(i)) for i in ('#lg-free', '#lg-res', '#lg-sold'))
    assert legend == total
    # WebGL-canvas с ненулевым размером и контекстом
    assert page.evaluate("""() => { const c = document.querySelector('#stage canvas');
        return !!c && c.width > 0 && c.height > 0 && !!(c.getContext('webgl2') || c.getContext('webgl')); }""")
    assert real_errors(page.errors) == []


def _expected(units, **f):
    def ok(u):
        return (u['price'] >= f.get('pmin', 0) and u['price'] <= f.get('pmax', 1e9)
                and u['area'] >= f.get('amin', 0) and u['area'] <= f.get('amax', 1e9))
    return sum(1 for u in units if ok(u))


def test_manual_price_and_area_filters(page, all_units):
    open_page(page, 'index.html')
    page.fill('#f-pmin', '30')
    page.fill('#f-pmax', '45')
    assert int(page.inner_text('#f-count')) == _expected(all_units, pmin=30, pmax=45)
    page.fill('#f-amin', '50')
    page.fill('#f-amax', '90')
    assert int(page.inner_text('#f-count')) == _expected(all_units, pmin=30, pmax=45, amin=50, amax=90)
    assert 0 < int(page.inner_text('#f-count')) < len(all_units)
    page.click('text=Сбросить')
    assert int(page.inner_text('#f-count')) == len(all_units)


def test_unit_card_with_mortgage_programs(page, all_units, programs):
    u = pick_unit(all_units, category='apartment', status='free')
    assert len(u['mortgage']) >= 2
    open_page(page, 'index.html')
    page.evaluate('id => selectUnit(id)', u['id'])
    card = page.locator('#card')
    card.wait_for(state='visible')
    text = card.text_content()
    assert (u.get('label') or u['number']) in text  # с 1.10 на карточке реальный номер: «кв. 45»
    assert 'Способы покупки' in text  # этап 10: вместо списка программ v1.3 — блок «Способы покупки»
    assert card.locator('[data-buy-tab]').count() >= 2
    assert f"{u['area']} м²" in text.replace('\xa0', ' ')
    assert card.locator('svg').count() >= 2  # планировка и локатор


def test_lead_form_creates_lead(page, api, all_units, admin_h):
    u = pick_unit(all_units, category='apartment', status='free')
    name = f'Тест {int(time.time())}'
    open_page(page, 'index.html')
    page.evaluate('id => selectUnit(id)', u['id'])
    page.fill('#lead-form [name=name]', name)
    page.fill('#lead-form [name=phone]', '+7 900 111-22-33')
    page.fill('#lead-form [name=comment]', 'Позвоните после 18:00')
    page.click('#lead-form button[type=submit]')
    page.wait_for_selector('#lead-ok')
    leads = api.get('/leads', params={'complexId': u['complexId']}, headers=admin_h).json()
    mine = [x for x in leads if x['name'] == name]
    assert len(mine) == 1
    assert mine[0]['unitId'] == u['id'] and mine[0]['phone'] == '+7 900 111-22-33'
    assert mine[0]['comment'] == 'Позвоните после 18:00'


def test_lead_form_errors(page, all_units):
    u = pick_unit(all_units, category='apartment', status='free')
    open_page(page, 'index.html')
    page.evaluate('id => selectUnit(id)', u['id'])
    # 422: пустые поля — сервер отвечает ошибкой проверки, поля подсвечены
    page.click('#lead-form button[type=submit]')
    page.wait_for_selector('#lead-err:not(.hidden)')
    assert 'border-rose-500' in page.get_attribute('#lead-form [name=name]', 'class')
    assert 'border-rose-500' in page.get_attribute('#lead-form [name=phone]', 'class')
    assert 'border-rose-500' not in page.get_attribute('#lead-form [name=comment]', 'class')
    # 429: ограничение частоты (ответ сервера подменён)
    page.route('**/api/v1/leads', lambda r: r.fulfill(
        status=429, content_type='application/json',
        body='{"error":{"code":"rate_limited","message":"Too many"}}') if r.request.method == 'POST' else r.continue_())
    page.fill('#lead-form [name=name]', 'Иван')
    page.fill('#lead-form [name=phone]', '+7 900 000-00-00')
    page.click('#lead-form button[type=submit]')
    page.wait_for_function("document.getElementById('lead-err').textContent.includes('Слишком много заявок')")
    assert page.is_visible('#lead-err')


def test_view_filter_by_side_and_corner(page, all_units):
    """Фильтр «Вид» (двор, улица, угловая) работает по полям side и corner квартир."""
    apts = [u for u in all_units if u['category'] == 'apartment']
    court = sum(1 for u in apts if u.get('side') in ('back', 'through'))
    street = sum(1 for u in apts if u.get('side') in ('front', 'through'))
    corner = sum(1 for u in apts if u.get('corner'))
    if not court:
        import pytest
        pytest.skip('в данных нет квартир с side (корпуса-сетки)')
    open_page(page, 'index.html')
    total = int(page.inner_text('#f-count'))
    for v, n in (('court', court), ('street', street), ('corner', corner)):
        page.click(f'.vw-b[data-v={v}]')
        assert int(page.inner_text('#f-count')) == n, v
        assert 0 < n < total
    page.click('.vw-b[data-v=all]')
    assert int(page.inner_text('#f-count')) == total

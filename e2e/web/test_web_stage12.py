"""Этап 12 в React: черновая без перегородок, террасы в карточке, плане, 3D-виде, фильтре и админке (контракт 1.11). Сид — showcase.json."""
import re

import pytest
from playwright.sync_api import expect

from conftest import ADMIN, token
from test_web_admin import login, section
from test_web_stage11 import all_units, open_card, pick3, world  # noqa: F401


def by_kind(w, key, kind):
    return next(u for u in w[key]['apts'] if u['terrace'] and u['terrace']['kind'] == kind)


def test_rough_open_plan(page, world):
    open_card(page, world, 'aurora', pick3(world, 3))
    page.click('[data-testid=card-3d-view]')
    v = page.get_by_test_id('interior-view')
    page.click('[data-testid=interior-finish-rough]')
    page.wait_for_function("document.querySelector('[data-testid=interior-view]').dataset.finish==='rough'")
    page.wait_for_function("()=>window.__interior.group.userData.layout.edges.length===0")
    expect(v).to_have_attribute('data-doors', '0')
    expect(page.get_by_test_id('interior-furniture')).to_have_count(0)
    expect(page.get_by_test_id('interior-rough-note')).to_be_visible()
    page.click('[data-testid=interior-close]')
    plan = page.get_by_test_id('plan-real').first
    expect(plan).to_contain_text('Без перегородок')
    expect(plan.locator('[data-door]')).to_have_count(0)


@pytest.mark.parametrize('kind', ['garden', 'setback', 'roof', 'cantilever'])
def test_terrace_card(page, world, kind):
    u = by_kind(world, 'aurora', kind)
    open_card(page, world, 'aurora', u)
    expect(page.get_by_test_id('card-terrace')).to_have_attribute('data-kind', kind)
    expect(page.get_by_test_id('plan-terrace')).to_have_count(0 if kind == 'roof' else 1)
    page.click('[data-testid=card-3d-view]')
    page.wait_for_function("()=>window.__interior&&(()=>{let n=0;window.__interior.group.traverse(o=>{if(o.userData.kind==='terrace')n++});return n===1})()", timeout=60_000)


def test_filter(page, api, world):
    cid = world['park']['c']['id']
    from test_web_showcase import open_showcase
    open_showcase(page, f'/?complex={cid}')
    page.get_by_test_id('filter-terrace-garden').first.check()
    want = api.get(f'/complexes/{cid}/units', params={'terrace': 'garden', 'status': 'free', 'limit': 1}).json()['total']
    assert want > 0
    page.wait_for_function("n=>+document.querySelector('[data-testid=results-count-value]').innerText===n", arg=want)


def test_admin_set_and_remove(page, api, world):
    w = world['aurora']
    top = {b['id']: (b['sectionFloors'] or [b['floors']] * b['sections']) for b in w['b'].values() if b['layout']}
    u = next(x for x in w['apts'] if x['floor'] > 1 and x['floor'] == top[x['buildingId']][x['section'] - 1] and not x['terrace'])
    h = {'Authorization': 'Bearer ' + token(api, ADMIN)}
    before = api.get(f"/buildings/{u['buildingId']}").json() if False else w['b'][u['buildingId']]
    login(page)
    page.get_by_label('Текущий ЖК').select_option(w['c']['id'])
    section(page, 'Квартиры')
    page.get_by_test_id('admin-search').fill(str(u['no']))
    page.get_by_label('Категория').select_option('apartment')
    row = page.locator(f'tr[data-unit="{u["number"]}"]')
    row.get_by_role('button', name=re.compile('Изменить')).click()
    page.get_by_label('Терраса').select_option('roof')
    page.get_by_role('button', name='Сохранить').click()
    expect(page.get_by_text('Сохранено')).to_be_visible()
    try:
        got = api.get(f"/units/{u['id']}").json()
        assert got['terrace']['kind'] == 'roof' and got['price'] > u['price'] and got['area'] == u['area']
        expect(row.get_by_test_id('unit-terrace')).to_be_visible()
    finally:
        body = {k: v for k, v in before.items() if k not in ('id', 'complexId', 'geometry')}
        assert api.put(f"/buildings/{u['buildingId']}", json=body, headers=h).status_code == 200
    now = api.get(f"/units/{u['id']}").json()
    assert now['terrace'] is None and now['price'] == u['price']


def test_multi_choice_filters(page, api, world):
    """Раздел «Дополнительно»: внутри группы — любой из выбранных, между группами — все; счёт совпадает с API."""
    from test_web_showcase import open_showcase
    cid = world['aurora']['c']['id']
    open_showcase(page, f'/?complex={cid}')
    count = lambda **q: api.get(f'/complexes/{cid}/units', params={'status': 'free', 'category': 'apartment', 'limit': 1, **q}).json()['total']
    shown = lambda n: page.wait_for_function("n=>+document.querySelector('[data-testid=results-count-value]').innerText===n", arg=n)
    page.get_by_test_id('filter-plan-through').first.check()
    assert count(plan='through') > 0
    shown(count(plan='through'))
    page.get_by_test_id('filter-plan-corner').first.check()
    shown(count(plan='through,corner'))
    page.get_by_test_id('filter-finish-rough').first.check()
    page.get_by_test_id('filter-finish-whitebox').first.check()
    shown(count(plan='through,corner', finish='rough,whitebox'))
    expect(page.get_by_test_id('filter-extra-count').first).to_have_text('4')
    page.get_by_test_id('filter-reset').first.click()
    shown(count())

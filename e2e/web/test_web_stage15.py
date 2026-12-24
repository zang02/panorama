"""Этап 15 в React (контракт 1.13): независимые условия квартир и коммерции, числа на флажках, метки, виды, горы, движение, проходимость. Сид — showcase.json."""
from playwright.sync_api import expect

from test_web_admin import login, section
from test_web_showcase import open_showcase
from test_web_stage11 import world  # noqa: F401
from test_web_stage14 import COUNT, total


CHIP = "[data-testid=filter-extra] input[type=checkbox]"


def found(page):
    return int(''.join(ch for ch in page.get_by_test_id('results-count-value').inner_text() if ch.isdigit()))


def test_chip_number_equals_found(page, api, world):
    """Число на флажке равно «Найдено» после нажатия; «+N» — прибавка; условие другого типа переключает категорию."""
    cid = world['park']['c']['id']
    open_showcase(page, f'/?complex={cid}')
    page.get_by_test_id('filter-category').get_by_text('Все', exact=True).first.click()
    every = found(page)
    for path in (('filter-terrace-garden', 'filter-liquid-commercial', 'filter-line-alley'), ('filter-line-first', 'filter-line-alley', 'filter-liquid-apartment', 'filter-sight-mountains', 'filter-sight-city'),
                 ('filter-terrace-garden', 'filter-plan-single', 'filter-plan-corner')):
        for tid in path:
            box = page.get_by_test_id(tid).first
            if box.is_disabled():
                assert page.get_by_test_id(tid + '-n').inner_text() in ('0', '+0')
                continue
            was, t = found(page), page.get_by_test_id(tid + '-n').inner_text()
            box.check()
            page.wait_for_function(COUNT, arg=was + int(t[1:]) if t[0] == '+' else int(t))
        while page.locator(CHIP + ':checked').count():
            page.locator(CHIP + ':checked').first.uncheck()
        page.wait_for_function(COUNT, arg=every)                             # категория вернулась к «Все»
    page.get_by_test_id('filter-terrace-garden').first.check()
    page.wait_for_function(COUNT, arg=total(api, cid, terrace='garden'))
    assert page.get_by_test_id('filter-liquid-apartment').first.is_disabled(), 'ликвидных садов в Arena City нет: вид во двор'


def test_sights_pins_and_card(page, api, world):
    c = next(x for x in api.get('/complexes').json() if 'Arena City Life' in x['name'])
    cid = c['id']
    n = total(api, cid, views='mountains')
    assert n > 0
    open_showcase(page, f'/?complex={cid}')
    expect(page.get_by_test_id('filter-sight-mountains-n')).to_have_text(str(n))
    page.get_by_test_id('filter-sight-mountains').first.check()
    page.wait_for_function(COUNT, arg=n)
    page.wait_for_function("n=>window.__pins&&window.__pins.userData.items.reduce((s,p)=>s+p.n,0)===n", arg=n, timeout=60_000)
    page.get_by_test_id('result-row').first.click()
    expect(page.get_by_test_id('card-views')).to_contain_text('на горы')


def test_lake_in_scene_and_filter(page, api, world):
    cid = world['aurora']['c']['id']
    n = total(api, cid, views='lake')
    assert n > 0
    open_showcase(page, f'/?complex={cid}')
    page.get_by_test_id('filter-sight-lake').first.check()
    page.wait_for_function(COUNT, arg=n)
    page.wait_for_function("()=>{let m=false;window.__scene&&window.__scene.traverse(o=>{if(o.name==='env-lake_park')m=true});return m}", timeout=120_000)


def test_scene_tools(page, api, world):
    open_showcase(page, f"/?complex={world['park']['c']['id']}")
    page.wait_for_function("()=>window.__traffic&&window.__traffic.stats.cars>100", timeout=120_000)
    assert page.evaluate("()=>{let m=null;window.__scene.traverse(o=>{if(o.name==='mountains')m=o});return !!m&&window.__cam().far>m.userData.outer}")
    page.get_by_test_id('cam-mountains').click()
    page.wait_for_function("()=>{const c=window.__cam();return c.target[2]>c.pos[2]+50}", timeout=120_000)
    page.get_by_test_id('tool-footfall').click()
    expect(page.get_by_test_id('foot-legend')).to_contain_text('не замер')
    page.get_by_test_id('tool-traffic').click()
    page.wait_for_function("()=>window.__showcase.getState().traffic==='on'")
    a = page.evaluate("()=>window.__traffic.cars.map(c=>c.x+c.z)")
    page.wait_for_function("a=>window.__traffic.cars.some((c,i)=>Math.abs(c.x+c.z-a[i])>1)", arg=a, timeout=120_000)
    page.get_by_test_id('tool-traffic').click()


def test_commercial_card(page, api, world):
    cid = world['park']['c']['id']
    u = api.get(f'/complexes/{cid}/units', params={'line': 'first', 'limit': 1}).json()['items'][0]
    open_showcase(page, f"/?complex={cid}&unit={u['id']}")
    expect(page.get_by_test_id('card-footfall')).to_contain_text('Высокая')
    expect(page.get_by_test_id('card-shop-parking')).to_be_visible()


def test_admin_mountains_field(page, api, world):
    login(page)
    name = world['park']['c']['name']
    page.get_by_label('Текущий ЖК').select_option(world['park']['c']['id'])
    section(page, 'ЖК')
    page.get_by_role('button', name=f'Переименовать {name}').click()
    expect(page.get_by_test_id('geo-mountains')).to_have_value('180')

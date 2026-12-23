"""Этап 14 в React (контракт 1.12): фильтры кухни-студии, ликвидных и линий, карточка, подсветка террас, линия в админке. Сид — showcase.json."""
import pytest
from playwright.sync_api import expect

from conftest import ADMIN, token
from test_web_admin import login, section
from test_web_showcase import open_showcase
from test_web_stage11 import open_card, world  # noqa: F401

COUNT = "n=>+document.querySelector('[data-testid=results-count-value]').innerText.replace(/\\D/g,'')===n"


def total(api, cid, **q):
    return api.get(f'/complexes/{cid}/units', params={'status': 'free', 'limit': 1, **q}).json()['total']


@pytest.mark.parametrize('key', ['aurora', 'park'])
def test_filters_match_api(page, api, world, key):
    cid = world[key]['c']['id']
    open_showcase(page, f'/?complex={cid}')
    for tid, q in (('filter-plan-through', {'plan': 'through'}), ('filter-kitchen-studio', {'kitchen': 'studio'}), ('filter-liquid-apartment', {'liquid': 'true', 'category': 'apartment'})):
        n = total(api, cid, **{'category': 'apartment', **q})
        assert n > 0, tid
        page.get_by_test_id(tid).first.check()
        page.wait_for_function(COUNT, arg=n)
        page.get_by_test_id(tid).first.uncheck()
    expect(page.get_by_test_id('filter-line')).to_have_count(0)
    page.get_by_test_id('filter-category').get_by_text('Коммерция').first.click()
    expect(page.get_by_test_id('filter-kitchen')).to_have_count(0)
    page.get_by_test_id('filter-line-first').first.check()
    page.wait_for_function(COUNT, arg=total(api, cid, line='first'))
    page.get_by_test_id('filter-liquid-commercial').first.check()
    page.wait_for_function(COUNT, arg=total(api, cid, liquid='true', category='commercial'))


def test_card_shows_line_and_liquid(page, api, world):
    cid = world['park']['c']['id']
    u = api.get(f'/complexes/{cid}/units', params={'liquid': 'true', 'category': 'commercial', 'limit': 1}).json()['items'][0]
    open_showcase(page, f"/?complex={cid}&unit={u['id']}")
    expect(page.get_by_test_id('card-line')).to_contain_text('Первая линия')
    expect(page.get_by_test_id('card-liquid')).to_be_visible()
    s = next(x for x in world['park']['apts'] if x['kitchen'] == 'studio')
    open_card(page, world, 'park', s)
    expect(page.get_by_test_id('card-kitchen')).to_contain_text('Кухня-студия')
    expect(page.get_by_test_id('plan-real').first).to_contain_text('ух')


def test_terraces_light_up(page, api, world):
    cid = world['aurora']['c']['id']
    open_showcase(page, f'/?complex={cid}')
    marks = """()=>{let all=0,on=0;window.__scene&&window.__scene.traverse(o=>{if(o.userData&&o.userData.terraceOf){all++;if(o.material.visible)on++;}});return [all,on]}"""
    page.wait_for_function(f"()=>({marks})()[0]>0", timeout=120_000)
    want = api.get(f'/complexes/{cid}/units', params={'terrace': 'any', 'limit': 1}).json()['total']
    assert page.evaluate(marks) == [want, 0]
    page.get_by_test_id('filter-status').get_by_text('Любой').first.click()
    for k in ('garden', 'setback', 'roof', 'cantilever'):
        page.get_by_test_id(f'filter-terrace-{k}').first.check()
    page.wait_for_function(f"()=>(([a,b])=>a===b)(({marks})())", timeout=60_000)


def test_admin_line_reprices(page, api, world):
    b = next(x for x in world['park']['b'].values() if x.get('line') == 'inner')
    h = {'Authorization': 'Bearer ' + token(api, ADMIN)}
    before = {u['id']: u['price'] for u in api.get(f"/complexes/{b['complexId']}/units", params={'buildingId': b['id'], 'category': 'commercial'}).json()['items']}
    login(page)
    page.get_by_label('Текущий ЖК').select_option(b['complexId'])
    section(page, 'Корпуса')
    page.get_by_role('button', name=f"Изменить {b['name']}", exact=True).click()
    page.get_by_test_id('building-line').select_option('first')
    page.get_by_role('button', name='Сохранить').click()
    try:
        page.wait_for_function("()=>!document.querySelector('[data-testid=building-line]')", timeout=60_000)
        now = {u['id']: u['price'] for u in api.get(f"/complexes/{b['complexId']}/units", params={'buildingId': b['id'], 'line': 'first'}).json()['items']}
        assert now.keys() == before.keys() and all(now[k] > before[k] for k in now)
    finally:
        body = {k: v for k, v in b.items() if k not in ('id', 'complexId', 'geometry')}
        assert api.put(f"/buildings/{b['id']}", json=body, headers=h).status_code == 200

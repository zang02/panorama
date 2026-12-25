"""Этап 16 в React: исключение условий, потолок, стороны света, технические данные, вид из окна — на компьютере и телефоне. Сид — showcase.json."""
import pytest
from playwright.sync_api import expect

from test_web_showcase import open_showcase
from test_web_stage11 import world  # noqa: F401
from test_web_stage14 import COUNT
from test_web_stage15 import found


def n_of(page, tid):
    return int(page.get_by_test_id(tid + '-n').first.inner_text().replace('−', '-').replace('+', ''))


def test_exclude_ceiling_sides(page, api, world):
    cid = world['park']['c']['id']
    open_showcase(page, f'/?complex={cid}')
    every = found(page)
    page.get_by_test_id('filter-mode-exclude').click()
    for tid in ('filter-side-n', 'filter-edge-last', 'filter-plan-corner'):
        was, d = found(page), n_of(page, tid)
        assert d < 0
        page.get_by_test_id(tid).first.check()
        page.wait_for_function(COUNT, arg=was + d)
    expect(page.get_by_test_id('filter-extra-count')).to_have_text('3')
    assert page.evaluate("()=>{const s=__showcase.getState();return s.units.some(u=>s.matchIds.has(u.id)&&u.corner)}") is False
    # чистовые и предчистовые исключены — пусто; подсказка возвращает
    page.get_by_test_id('filter-finish-whitebox').first.check()
    page.get_by_test_id('filter-finish-turnkey').first.check()
    page.wait_for_function(COUNT, arg=0)
    page.get_by_test_id('filter-ceil-min').fill('2')
    page.get_by_test_id('filter-drop-excl').click()
    page.wait_for_function(COUNT, arg=every)
    # выбрать, затем «Исключить выбранное»
    page.get_by_test_id('filter-mode-show').click()
    s = n_of(page, 'filter-side-s')
    page.get_by_test_id('filter-side-s').first.check()
    page.wait_for_function(COUNT, arg=s)
    page.get_by_test_id('filter-mode-exclude').click()
    page.get_by_test_id('filter-invert').click()
    page.wait_for_function(COUNT, arg=every - s)
    page.get_by_test_id('filter-side-s').first.uncheck()
    page.wait_for_function(COUNT, arg=every)
    # потолок — ручной ввод, запятая тоже подходит
    page.get_by_test_id('filter-ceil-min').fill('3,2')
    page.get_by_test_id('filter-ceil-max').fill('3.5')
    want = page.evaluate("()=>__showcase.getState().units.filter(u=>u.category==='apartment'&&u.status==='free'&&u.ceiling>=3.2&&u.ceiling<=3.5).length")
    assert 0 < want < every
    page.wait_for_function(COUNT, arg=want)


def pick(page):
    return page.evaluate("()=>{const s=__showcase.getState();const u=s.units.find(u=>u.category==='apartment'&&u.floor===5&&u.side==='front'&&u.rooms===3);s.select(u.id);return u.id}")


@pytest.mark.parametrize('layout', ['desktop', 'mobile'])
def test_window_view_and_tech(page, api, world, layout):
    if layout == 'mobile':
        page.set_viewport_size({'width': 390, 'height': 844})
    open_showcase(page, f"/?complex={world['park']['c']['id']}")
    pick(page)
    page.get_by_test_id('card-window-view').click()
    page.wait_for_selector('.wv', timeout=60_000)
    s = page.evaluate("()=>{const c=__camera,w=__windowView;return {p:c.position.toArray(),q:w.list[0].pos,n:w.list.length,view:c.view&&c.view.enabled}}")
    assert s['n'] >= 1 and max(abs(a - b) for a, b in zip(s['p'], s['q'])) < 1e-3 and not s['view']
    box = page.locator('[data-wv-close]').bounding_box()
    assert box['height'] >= 44 and box['x'] + box['width'] <= page.viewport_size['width']
    assert page.evaluate("getComputedStyle(document.querySelector('[data-testid=labels]')).visibility") == 'hidden'
    page.locator('[data-wv-close]').click()
    expect(page.get_by_test_id('unit-card')).to_be_visible()
    assert page.evaluate('__showcase.getState().windowView') is None
    page.get_by_test_id('card-3d-view').click()
    page.wait_for_function('window.__interior', timeout=60_000)
    page.get_by_test_id('interior-tech').check()
    expect(page.get_by_test_id('interior-view')).to_have_attribute('data-tech', 'dims')
    page.get_by_test_id('interior-layer-electro').click()
    page.wait_for_function('__interior.group.userData.tech&&__interior.group.userData.tech.sockets>5')
    expect(page.get_by_test_id('interior-spec-electro')).to_contain_text('медный')
    page.get_by_test_id('interior-window').click()
    page.wait_for_selector('.wv', timeout=60_000)
    page.keyboard.press('Escape')
    expect(page.get_by_test_id('interior-view')).to_have_count(0)
    expect(page.get_by_test_id('unit-card')).to_be_visible()

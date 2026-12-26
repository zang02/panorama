"""Этап 17 в React: угловые секции, карта города с ориентирами на компьютере и телефоне, город вокруг района, примыкания в админке. Сид — showcase.json."""
import pytest
from playwright.sync_api import expect

from test_web_showcase import open_showcase
from test_web_stage11 import world  # noqa: F401


def open_map(page):
    page.get_by_test_id('open-map').first.click()
    page.wait_for_function("()=>window.__cityMap&&window.__cityMap.state.ready", timeout=60000)


@pytest.mark.parametrize('layout', ['desktop', 'mobile'])
def test_map(page, api, world, layout):
    if layout == 'mobile':
        page.set_viewport_size({'width': 390, 'height': 844})
    open_showcase(page, f"/?complex={world['park']['c']['id']}")
    open_map(page)
    page.locator('[data-cm-kind="sport"]').click()
    first = page.locator('.cm-l button').first
    assert 'Алматы Арена' in first.inner_text()
    first.click()
    card = page.locator('[data-cm-card="landmark"]')
    expect(card).to_contain_text('По дорогам')
    page.keyboard.press('Escape')
    expect(page.locator('.cm')).to_have_count(0)
    assert page.evaluate("()=>__showcase.getState().cityMap") is None
    # из карточки квартиры — с направлением окон
    uid = page.evaluate("()=>{const s=__showcase.getState(),u=s.units.find(u=>u.side==='start'&&u.floor===4);s.select(u.id);return u.id}")
    page.get_by_test_id('card-map').click()
    page.wait_for_function("()=>window.__cityMap&&window.__cityMap.state.ready", timeout=60000)
    n, near = page.evaluate("""id=>{const u=__showcase.getState().units.find(x=>x.id===id),b=__showcase.getState().buildings.find(b=>b.id===u.buildingId),w=__cityMap.windows(),a=b.rot*Math.PI/180;
      const az=((Math.atan2(-Math.cos(a),-Math.sin(a))*180/Math.PI)+360)%360;return [w.length,Math.abs((w[0].az-az+540)%360-180)]}""", uid)
    assert n == 1 and near < 1
    page.locator('[data-cm-close]').click()


def test_city_model_and_corner_floor(page, api, world):
    open_showcase(page, f"/?complex={world['park']['c']['id']}")
    page.wait_for_function("()=>window.__city&&window.__city.houses>1000", timeout=90000)
    u = page.evaluate("()=>{const s=__showcase.getState(),u=s.units.find(u=>u.side==='end'&&u.floor===3);s.set({mode:'floor',floorBuildingId:u.buildingId,floorN:3});return u}")
    page.wait_for_selector('[data-testid=floor-gap][data-kind=hall]')
    assert page.locator('[data-testid=floor-gap]').count() >= 1
    page.evaluate("b=>__showcase.getState().set({floorBuildingId:b,floorN:1})", u['buildingId'])
    page.wait_for_selector('[data-testid=floor-gap][data-kind=lobby]')

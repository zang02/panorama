"""Этап 12 в прототипе, режим файла: черновая без перегородок, террасы (контракт 1.11) в 3D-виде, на плане, в карточке, фильтре и сцене."""
import pytest
from test_stage10 import open_file, to_cx, select
from test_stage11 import kinds, open_view, three


def ter(page, kind):
    return page.evaluate("k=>active.units.find(u=>u.terrace&&u.terrace.kind===k).id", kind)


def test_rough_has_no_partitions(page):
    open_file(page)
    open_view(page, three(page, 3))
    page.click('[data-itr-fin="rough"]')
    page.wait_for_timeout(400)
    r = page.evaluate("()=>{const L=__itr.group.userData.layout;return [L.rooms.length,L.edges.length,L.doors.length,L.windows.length,!!L.entrance]}")
    assert r[:3] == [1, 0, 0] and r[3] >= 3 and r[4]
    assert not page.is_visible('[data-itr-furn]')
    k = kinds(page)
    assert set(k) <= {'window', 'entrance', 'labels'}, k
    page.click('[data-itr-fin="whitebox"]')
    page.wait_for_timeout(400)
    assert page.evaluate("__itr.group.userData.layout.edges.length") > 3
    page.click('[data-itr-fin="rough"]')
    page.keyboard.press('Escape')
    assert page.locator('#plan-box [data-open-plan]').count() == 1, 'план в карточке — тоже без перегородок'


@pytest.mark.parametrize('kind', ['garden', 'setback', 'roof', 'cantilever'])
def test_terrace_in_card_plan_and_3d(page, kind):
    open_file(page)
    uid = ter(page, kind)
    open_view(page, uid)
    k = kinds(page)
    rough = page.evaluate("__itr.state.finish==='rough'")  # в черновой лестницы нет: только стены, окна и вход
    assert k['terrace'] == 1 and bool(k.get('stair')) == (kind == 'roof' and not rough)
    if kind == 'roof' and rough:
        page.click('[data-itr-fin]:not([data-itr-fin=rough])')
        page.wait_for_timeout(400)
        assert kinds(page)['stair'] == 1
    doors = page.evaluate("__itr.group.userData.layout.windows.filter(w=>w.door).length")
    assert doors == (0 if kind == 'roof' else 1)
    page.keyboard.press('Escape')
    assert page.evaluate("APP.InteriorView.lastLeft") == 0
    assert page.locator(f'[data-terrace-card="{kind}"]').count() == 1
    assert page.locator(f'#plan-box [data-terrace="{kind}"]').count() == (0 if kind == 'roof' else 1)


def test_filter_and_arena_only_ground(page):
    open_file(page)
    page.check('[data-extra="terraces:roof"]')
    page.check('[data-extra="terraces:garden"]')
    assert set(page.evaluate("active.units.filter(matches).map(u=>u.terrace.kind)")) == {'roof', 'garden'}, 'внутри группы — любой из выбранных'
    page.check('[data-extra="fins:rough"]')
    assert page.evaluate("active.units.filter(matches).every(u=>u.terrace&&u.finishPrices.rough!=null)"), 'между группами — все условия'
    assert page.inner_text('#f-extra-n') == '3'
    page.evaluate("resetFilters()")
    page.check('[data-extra="plans:through"]')
    assert page.evaluate("(l=>l.length>10&&l.every(u=>u.side==='through'))(active.units.filter(matches))")
    to_cx(page, 'ЖК «Arena City Park»')
    r = page.evaluate("()=>{const a=active.units.filter(u=>u.terrace);return [a.length,[...new Set(a.map(u=>u.terrace.kind+u.floor))],active.units.filter(u=>u.category==='apartment'&&u.floor===1).length,active.units.filter(u=>u.category==='commercial'&&u.side==='back').length]}")
    assert r[0] > 0 and r[1] == ['garden1'] and r[0] < r[2] and r[3] == 0
    assert page.evaluate("filters.terraces.length+filters.plans.length") == 0
    assert page.locator('[data-extra="plans:through"]').count() == 0, 'в Arena сквозных нет — варианта в списке нет'
    assert page.locator('[data-extra="terraces:roof"]').count() == 0


def test_through_plan_mirrors_entrance(page):
    """Распашонка: окна на обе стороны, вход — со стороны лестницы (у левой квартиры справа, у правой слева)."""
    open_file(page)
    r = page.evaluate("""()=>active.units.filter(u=>u.side==='through'&&u.floor===5).map(u=>{const L=ZHK3D.interior.layout(u,null,'turnkey');
      return [u.facade.map(f=>f.side),L.entrance.wall,new Set(L.windows.map(w=>w.wall)).size,L.rooms.map(q=>q.name)]})""")
    assert len(r) == 2
    for sides, wall, walls, rooms in r:
        assert wall == ('x1' if 'start' in sides else 'x0') and walls == 3
        assert {'Гостиная', 'Кухня', 'Коридор', 'С/у'} <= set(rooms)

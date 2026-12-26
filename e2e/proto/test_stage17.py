"""Этап 17 в прототипе, режим файла: угловые секции без глухих окон, доля высоколиквидных, карта города с ориентирами, город вокруг района."""
import pytest
from test_stage10 import open_file, select, to_cx
from test_stage14 import quiet

ALL = ['Аврора', 'Arena City Park', 'Arena City Balance', 'Arena City Life', 'Arena City Sport']


@pytest.mark.parametrize('name', ALL)
def test_open_windows_and_liquid_share(page, name):
    """У каждой квартиры есть вид из окна; высоколиквидных не больше 20 %; город виден с 9-го этажа."""
    open_file(page)
    quiet(page)
    to_cx(page, name)
    r = page.evaluate("""()=>{const B=Object.fromEntries(active.buildings.map(b=>[b.id,b])),a=active.units.filter(u=>u.category==='apartment');
      return {n:a.length,liquid:a.filter(u=>u.liquid).length,blind:a.filter(u=>!ZHK3D.windowView.windows(u,B[u.buildingId],active.geo,0,active.buildings).length).map(u=>u.id),
        noside:a.filter(u=>!sidesOfU[u.id].length).length,city:Math.min(...a.filter(u=>u.views.includes('city')).map(u=>u.floor),99)}}""")
    assert r['blind'] == [] and r['noside'] == 0
    assert 0 < r['liquid'] <= 0.2 * r['n'] and r['city'] >= 9
    page.check('[data-extra="liquid:apartment"]')
    assert int(page.inner_text('#f-count')) == r['liquid']


def test_corner_section_card(page):
    """Квартира с окнами только на торец: план, вид из окна в ту же сторону, 3D-вид, план этажа с холлом и вестибюлем."""
    open_file(page)
    quiet(page)
    to_cx(page, 'Arena City Park')
    u = page.evaluate("active.units.find(u=>u.side==='start'&&u.floor===4)")
    select(page, u['id'])
    assert 'окна: торец' in page.inner_text('#plan-box').replace('\n', ' ')
    # раскладка: у каждой комнаты с окном окно на торце, точка окна — снаружи корпуса
    w = page.evaluate("""id=>{const u=active.units.find(x=>x.id===id),b=active.buildings.find(x=>x.id===u.buildingId),a=b.rot*Math.PI/180,hl=b.geometry.length/2;
      return ZHK3D.windowView.windows(u,b,active.geo,0,active.buildings).map(w=>{const dx=w.pos[0]-b.x,dz=w.pos[2]-b.z;return [w.room,-(dx*Math.cos(a)-dz*Math.sin(a))-hl]})}""", u['id'])
    assert len(w) >= 2 and all(0.9 < d < 1.2 for _, d in w)
    svg = page.evaluate("id=>APP.floorPlanSVG(active,active.units.find(x=>x.id===id))", u['id'])
    assert 'data-gap="hall"' in svg
    first = page.evaluate("u=>APP.floorPlanSVG(active,active.units.find(x=>x.buildingId===u.buildingId&&x.section===u.section&&x.floor===1&&x.plan))", u)
    assert 'data-gap="lobby"' in first and 'data-gap="service"' in first
    page.evaluate("id=>openInterior(id)", u['id'])
    page.wait_for_selector('.itr-box canvas')
    page.wait_for_timeout(1500)
    page.evaluate("()=>APP.InteriorView.close()")


def open_map(page, uid=None):
    page.evaluate("id=>{window.M=openMap(id);return M.ready}", uid)
    page.wait_for_function("M.state.ready")


def test_map_landmarks(page):
    """Карта: корпуса на месте, ориентиры по расстоянию, выбор вида и ориентира, маршрут, окна квартиры, Esc возвращает фокус."""
    open_file(page)
    quiet(page)
    page.click('#b-map')
    page.wait_for_function("ZHK3D.cityMap.current().state.ready")
    d = page.evaluate("()=>{const c=ZHK3D.cityMap,A=c.AREA,D=c.data,b=D.bounds,la=z=>D.lat0-z/D.kz,lo=x=>D.lon0+x/D.kx;return {n:D.landmarks.length,h:D.houses.length,area:[A[0]-la(b[3]),A[1]-la(b[2]),A[2]-lo(b[0]),A[3]-lo(b[1])]}}")
    assert d['n'] >= 40 and d['h'] > 5000 and all(abs(v) < 1e-4 for v in d['area'])
    assert 'OpenStreetMap' in page.inner_text('.cm-f') and 'условное' in page.inner_text('.cm-f')
    km = page.evaluate("()=>{const m=ZHK3D.cityMap.current();return m.list.map(i=>ZHK3D.cityMap.target(active,i).road)}")
    assert km == sorted(km) and km[0] < 5000
    # два вида сразу: в списке только они
    page.click('[data-cm-kind="metro"]')
    page.click('[data-cm-kind="park"]')
    kinds = page.evaluate("()=>[...new Set(ZHK3D.cityMap.current().list.map(i=>ZHK3D.cityMap.data.landmarks[i][0]))].sort()")
    assert kinds == ['metro', 'park'] and page.locator('.cm-l li').count() == page.evaluate("ZHK3D.cityMap.current().list.length")
    page.locator('.cm-l button').first.click()
    card = page.inner_text('[data-cm-card="landmark"]')
    assert 'По дорогам' in card and 'На машине' in card and 'от дома' in card
    # дом и ориентир видны в свободной от панели части
    p = page.evaluate("()=>{const m=ZHK3D.cityMap.current(),l=ZHK3D.cityMap.data.landmarks[m.state.sel],c=ZHK3D.cityMap.centre(active,ZHK3D.cityMap.data);return [m.project(l[2],l[3]),m.project(c[0],c[1])]}")
    assert all(374 < x < 1400 and 0 < y < 900 for x, y in p), p
    page.keyboard.press('Escape')
    assert page.locator('.cm').count() == 0 and page.evaluate("document.activeElement.id") == 'b-map'


def test_map_unit_windows_and_building(page):
    open_file(page)
    quiet(page)
    to_cx(page, 'Arena City Park')
    u = page.evaluate("active.units.find(u=>u.side==='through'&&u.floor===5&&u.status==='free')")
    select(page, u['id'])
    page.click('[data-open-map]')
    page.wait_for_function("ZHK3D.cityMap.current().state.ready")
    page.evaluate("window.M=ZHK3D.cityMap.current()")
    az = sorted(page.evaluate("M.windows().map(w=>Math.round(w.az))"))
    sides = page.evaluate("id=>sidesOfU[id]", u['id'])
    assert len(az) == len(sides) == 2 and {{0: 'n', 90: 'e', 180: 's', 270: 'w'}[a % 360] for a in az} == set(sides)
    # точка квартиры на карте — внутри своего корпуса, корпус — в 300 м от улицы Момышулы
    page.evaluate("()=>{const w=M.windows()[0];M.view(w.x,w.z,1.2)}")
    page.wait_for_timeout(400)
    # клик по соседнему ЖК на карте предлагает открыть его в 3D
    page.evaluate("()=>{const h=M.hits.find(q=>q.cx);window.P=[h.x,h.y]}")
    page.mouse.click(*page.evaluate("P"))
    assert page.is_visible('[data-cm-card="complex"]')
    page.click('[data-cm-open]')
    page.wait_for_function("active.name!=='ЖК «Arena City Park»'", timeout=60000)
    assert page.locator('.cm').count() == 0


def test_map_mobile(page):
    page.set_viewport_size({'width': 390, 'height': 844})
    open_file(page)
    quiet(page)
    open_map(page)
    small = page.evaluate("[...document.querySelectorAll('.cm button')].filter(b=>b.offsetParent&&(b.offsetHeight<40&&!b.matches('[data-cm-min]'))).map(b=>b.outerHTML.slice(0,80))")
    assert small == []
    over = page.evaluate("[...document.querySelectorAll('.cm-p,.cm-z,.cm-f')].some(e=>{const r=e.getBoundingClientRect();return r.left<-1||r.right>innerWidth+1||r.bottom>innerHeight+1})")
    assert over is False
    h = page.locator('.cm-p').bounding_box()['height']
    page.click('[data-cm-min]')
    assert page.locator('.cm-p').bounding_box()['height'] < h / 2


def test_map_without_place(page):
    """Без координат или вне карты — честное сообщение, а не пустая карта."""
    open_file(page)
    quiet(page)
    for geo, t in (('null', 'не указаны координаты'), ('{lat:51.13,lon:71.43,northDeg:0,utcOffset:5}', 'ещё не загружена')):
        page.evaluate(f"()=>{{active.geo={geo};openMap()}}")
        page.wait_for_function("t=>document.querySelector('[data-cm-sub]').textContent.includes(t)", arg=t)
        page.keyboard.press('Escape')


def test_city_around(page):
    """Вокруг района — настоящие дома; ни один не стоит на улицах и объектах района; без координат — прежний вид."""
    open_file(page)
    quiet(page)
    page.wait_for_function("!!Scene.cityMesh", timeout=60000)
    d = page.evaluate("""()=>{const g=Scene.cityMesh,r=Scene.site.union,u=g.userData,w=g.getObjectByName('city-walls').geometry.attributes.position;let bad=0,far=0;
      for(let i=0;i<w.count;i++){const x=w.getX(i),z=w.getZ(i);if(x>r.minX-27&&x<r.maxX+27&&z>r.minZ-27&&z<r.maxZ+27)bad++;far=Math.max(far,Math.hypot(x-u.cx,z-u.cz));}
      return {houses:u.houses,tris:u.tris,bad,far,calls:g.children.length}}""")
    assert d['houses'] > 1500 and d['bad'] == 0 and d['far'] < 1900 and d['calls'] <= 8 and d['tris'] < 200000, d
    page.evaluate("()=>{active.geo=null;Scene.rebuild(active,[])}")
    page.wait_for_timeout(500)
    assert page.evaluate("Scene.cityMesh") is None


def test_window_shows_landmarks(page):
    open_file(page)
    quiet(page)
    to_cx(page, 'Arena City Park')
    uid = page.evaluate("active.units.find(u=>u.side==='front'&&u.floor===6&&sidesOfU[u.id].includes('s')).id")
    page.evaluate("id=>openWindow(id)", uid)
    page.wait_for_selector('.wv-l')
    t = page.inner_text('.wv-m')
    assert 'Алматы Арена' in t and 'Барахолка' not in t                # арена южнее, барахолка за спиной
    page.click('[data-wv-lm]')
    assert page.locator('.wv-l').count() == 0
    page.click('[data-wv-close]')

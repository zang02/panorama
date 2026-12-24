"""Этап 15 в прототипе, режим файла (контракт 1.13): террасы и коммерция находятся при любых сочетаниях условий, метки сквозь дома, виды из окон,
горы, машины и пешеходы, проходимость, гостевые парковки у коммерции."""
import pytest
from test_stage10 import open_file, select, to_cx
from test_stage14 import quiet

CXS = ['Аврора', 'Arena City Park', 'Arena City Life']


@pytest.mark.parametrize('name', CXS)
def test_combined_conditions_never_dead_end(page, name):
    """Баг: «Терраса» или коммерция вместе с «Высоколиквидными» давали пустой список без объяснения."""
    open_file(page)
    quiet(page)
    to_cx(page, name)
    m = 'active.units.filter(matches)'
    kinds = page.evaluate("[...new Set(active.units.filter(u=>u.terrace).map(u=>u.terrace.kind))]")
    for k in kinds:                                                    # любая терраса и ликвидная коммерция: видны обе группы
        page.check(f'[data-extra="terraces:{k}"]')
        page.check('[data-extra="liquid:commercial"]')
        got = page.evaluate(f"{m}.map(u=>u.category+(u.terrace?u.terrace.kind:'')+(u.category==='commercial'?u.liquid:''))")
        assert set(got) == {'apartment' + k, 'commercialtrue'}, (name, k)
        page.uncheck(f'[data-extra="terraces:{k}"]')
        page.uncheck('[data-extra="liquid:commercial"]')
    # число на флажке — столько и найдётся
    page.check(f'[data-extra="terraces:{kinds[0]}"]')
    for key in ('fins:turnkey', 'plans:single', 'lines:first'):
        n = int(page.inner_text(f'[data-n="{key}"]'))
        page.check(f'[data-extra="{key}"]')
        cat = 'commercial' if key.startswith('lines') else 'apartment'
        assert page.evaluate(f"c=>{m}.filter(u=>u.category===c).length", cat) == n, key
        page.uncheck(f'[data-extra="{key}"]')
    # пустой итог объясняется и снимается одной кнопкой
    if page.evaluate("countWith({liquid:['apartment']})") == 0:
        page.check('[data-extra="liquid:apartment"]')
        assert page.inner_text('#f-count') == '0' and page.is_visible('#f-none')
        page.click('#f-none [data-drop="liquid"]')
        assert int(page.inner_text('#f-count')) > 0 and not page.is_visible('#f-none')
    page.fill('#f-fmin', '3')
    page.evaluate("()=>{filters.terraces=['garden'];renderExtra();Scene.refresh()}")
    if 'garden' in kinds:
        assert page.is_visible('#f-none [data-drop="rest"]')
        page.click('#f-none [data-drop="rest"]')
        assert int(page.inner_text('#f-count')) > 0


def test_pins_show_hidden_units(page):
    """Террасы во дворе не видны с общего вида — на модели стоят метки, клик открывает карточку."""
    open_file(page)
    quiet(page)
    assert page.evaluate("Scene.pinGroup.userData.items.length") == 0
    page.check('[data-extra="terraces:garden"]')
    n = int(page.inner_text('#f-count'))
    assert page.evaluate("[Scene.pinGroup.userData.mode,Scene.pinGroup.userData.items.length]") == ['unit', n]
    x, y, uid = page.evaluate("""()=>{Scene.camera.updateMatrixWorld();const free=(x,y)=>document.elementFromPoint(x,y)===Scene.renderer.domElement;
      for(const p of Scene.pinGroup.userData.items){const v=new THREE.Vector3(p.x,p.y,p.z).project(Scene.camera),x=(v.x/2+.5)*innerWidth,y=(-v.y/2+.5)*innerHeight;if(free(x,y))return [x,y,Scene._pinAt({clientX:x,clientY:y}).id];}}""")
    page.mouse.click(x, y)
    assert page.evaluate('selectedId') == uid and page.is_visible('#card')
    page.evaluate('deselect()')
    page.uncheck('[data-extra="terraces:garden"]')
    page.check('[data-extra="plans:single"]')                          # много вариантов — счётчики над корпусами, сумма сходится
    assert page.evaluate("Scene.pinGroup.userData.mode") == 'building'
    assert page.evaluate("Scene.pinGroup.userData.items.reduce((s,p)=>s+p.n,0)") == int(page.inner_text('#f-count'))


def test_views_filter_and_liquidity(page):
    open_file(page)
    quiet(page)
    to_cx(page, 'Arena City Life')
    page.check('[data-extra="views:mountains"]')
    r = page.evaluate("active.units.filter(matches).map(u=>[u.views.includes('mountains'),u.liquid])")
    assert len(r) > 50 and all(a for a, _ in r) and sum(b for _, b in r) > len(r) / 2, 'квартиры с видом на горы — в основном ликвидные'
    select(page, page.evaluate("active.units.find(u=>u.liquid&&u.views.includes('mountains')).id"))
    assert 'на горы' in page.inner_text('[data-views]') and 'вид на горы' in page.inner_text('[data-liquid]')
    assert page.evaluate("active.units.filter(u=>u.liquid&&u.category==='apartment').every(u=>u.views.length)")


def test_mountains_only_for_arena(page):
    open_file(page)
    quiet(page)
    assert not page.is_visible('#b-mount') and page.evaluate('Scene.mountainMesh') is None
    to_cx(page, 'Arena City Sport')
    assert page.is_visible('#b-mount')
    far, outer, d = page.evaluate("[Scene.camera.far,Scene.mountainMesh.userData.outer,Scene.mountainMesh.userData.dir.map(Math.round)]")
    assert far > outer and d == [0, 1], 'горы на юге и не обрезаны дальней плоскостью'
    page.evaluate("Scene.cam('mountains',true)")
    assert page.evaluate("Scene.controls.target.z>Scene.camera.position.z"), 'камера смотрит на юг'


def test_traffic_and_footfall(page):
    """Из файла GLB не загрузить: машины берутся из встроенных данных. Людей у первой линии больше, чем у внутренней улицы."""
    open_file(page)
    quiet(page)
    page.wait_for_function("Scene.carGroup.children.length>10")
    s = page.evaluate('Scene.traffic.stats')
    assert s['cars'] > 20 and s['people'] > 15
    to_cx(page, 'Arena City Balance')
    s = page.evaluate('Scene.traffic.stats')
    assert s['cars'] > 150 and set(s['byLine']) == {'first', 'alley', 'inner'}
    L = page.evaluate('ZHK3D.traffic.LEVEL')
    assert L['first']['people'] > 2 * L['alley']['people'] > 2 * L['inner']['people']
    # минута движения: машины не наезжают друг на друга и не стоят в вечном заторе
    r = page.evaluate("""()=>{const t=Scene.traffic,c=t.cars,p0=c.map(q=>q.s+q.x);let hit=0;for(let i=0;i<1200;i++){t.update(.05);if(i%20)continue;
      for(let a=0;a<c.length;a++)for(let b=a+1;b<c.length;b++){const dx=c[a].x-c[b].x,dz=c[a].z-c[b].z;if(dx*dx+dz*dz<9&&c[a].hx*c[b].hx+c[a].hz*c[b].hz>0.5)hit++;}}
      return [hit,c.filter(q=>q.v<0.2).length/c.length]}""")
    assert r[0] <= 3 and r[1] < 0.1, r
    page.click('#b-foot')
    assert page.is_visible('#foot-legend') and 'не замер' in page.inner_text('#foot-legend')
    assert page.evaluate("Scene.traffic.group.children.find(m=>m.name==='footfall').visible")
    page.click('#b-foot')
    assert not page.is_visible('#foot-legend')


def test_shop_parking(page):
    open_file(page)
    quiet(page)
    for name in ('Аврора', 'Arena City Park', 'Arena City Sport'):
        to_cx(page, name)
        uid, spots = page.evaluate("""()=>{for(const u of active.units.filter(u=>u.category==='commercial')){const p=ZHK3D.market.parkingNear(u,active.buildings.find(b=>b.id===u.buildingId),active.env,APP.envCatalog);if(p&&p.distance<6)return [u.id,p.spots];}return [null,0]}""")
        assert uid and spots in (12, 16), name
        select(page, uid)
        t = page.inner_text('[data-foot]')
        assert 'Проходимость' in t and f'{spots} гостевых мест у входа' in t and 'не замер' in t
        # места не заходят на корпуса и на тротуар у витрин
        assert page.evaluate("""()=>active.env.filter(e=>e.type==='guest_parking'&&e.d<10).every(e=>active.buildings.filter(b=>b.kind==='residential').every(b=>{
          const f=ZHK3D.footprint(e,APP.envCatalog),g=b.geometry,c=q=>Math.abs(Math.cos(q*Math.PI/180)),s=q=>Math.abs(Math.sin(q*Math.PI/180));
          const ex=f.w/2*c(e.rot||0)+f.d/2*s(e.rot||0),ez=f.w/2*s(e.rot||0)+f.d/2*c(e.rot||0),bx=g.length/2*c(b.rot)+g.depth/2*s(b.rot),bz=g.length/2*s(b.rot)+g.depth/2*c(b.rot);
          return Math.max(Math.abs(e.x-b.x)-ex-bx,Math.abs(e.z-b.z)-ez-bz)>1.5;}))""")


def test_textures_embedded_for_file(page):
    """Из файла улицы были белыми после смены ЖК: текстуры теперь встроены."""
    open_file(page)
    quiet(page)
    to_cx(page, 'Arena City Life')
    page.wait_for_timeout(1500)
    assert page.evaluate("()=>{let w=[];Scene.siteGroup.traverse(o=>{if(o.isMesh&&o.material.map)w.push(o.material.map.image.width)});return w.length>0&&w.every(x=>x>1)}")

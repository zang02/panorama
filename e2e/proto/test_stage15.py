"""Этап 15 в прототипе, режим файла (контракт 1.13): террасы и коммерция находятся при любых сочетаниях условий, метки сквозь дома, виды из окон,
горы, машины и пешеходы, проходимость, гостевые парковки у коммерции."""
import random

import pytest
from test_stage10 import open_file, select, to_cx
from test_stage14 import quiet

CXS = ['Аврора', 'Arena City Park', 'Arena City Life']


STATE = """()=>[...document.querySelectorAll('[data-extra]')].map(e=>({k:e.dataset.extra,on:e.checked,off:e.disabled,n:document.querySelector(`[data-n="${e.dataset.extra}"]`).textContent}))"""


@pytest.mark.parametrize('name', CXS)
def test_chip_number_equals_found(page, name):
    """Число на флажке — ровно столько и найдётся после нажатия: терраса, затем ликвидные, коммерция и всё остальное, в любом порядке."""
    open_file(page)
    quiet(page)
    to_cx(page, name)
    rnd = random.Random(name)
    found = lambda: int(page.inner_text('#f-count'))  # noqa: E731
    def click(c):
        was = found()
        page.click(f'[data-extra="{c["k"]}"]')
        want = was + int(c['n'][1:]) if c['n'][0] == '+' else int(c['n'])
        assert found() == want == page.evaluate('active.units.filter(matches).length'), (name, c, was)
        assert page.evaluate("Scene.pinGroup.userData.items.reduce((s,p)=>s+p.n,0)") == want, 'на модели столько же меток'
        assert page.evaluate("new Set(active.units.filter(matches).map(u=>u.category)).size") == 1, 'квартиры и коммерция не смешиваются'
    for first in [c for c in page.evaluate(STATE) if c['k'].startswith(('terraces:', 'lines:'))]:
        for typ in ('liquid:apartment', 'liquid:commercial'):              # сценарий из замечания: терраса или коммерция, затем «Высоколиквидные»
            page.evaluate('resetFilters()')
            click(first)
            c = next(x for x in page.evaluate(STATE) if x['k'] == typ)
            if c['off']:
                assert c['n'] == '0'
            else:
                click(c)
    for _ in range(4):
        page.evaluate('resetFilters()')
        for _ in range(4):
            free = [c for c in page.evaluate(STATE) if not c['on'] and not c['off']]
            if not free:
                break
            click(rnd.choice(free))
    # тип объекта кнопкой числа не меняет, а последнее снятое условие возвращает «Все»
    page.evaluate('resetFilters()')
    every = found()
    t = next(c for c in page.evaluate(STATE) if c['k'].startswith('terraces:'))
    click(t)
    n = found()
    page.click('#f-cat [data-c="apartment"]')
    assert found() == n
    page.evaluate('resetFilters()')
    page.click(f'[data-extra="{t["k"]}"]')
    page.click(f'[data-extra="{t["k"]}"]')
    assert found() == every and page.evaluate('filters.cat') == 'all'
    # этаж исключает сады: объяснение и кнопка
    if t['k'] == 'terraces:garden':
        page.click('[data-extra="terraces:garden"]')
        page.fill('#f-fmin', '3')
        assert page.is_visible('#f-none [data-drop="rest"]')
        page.click('#f-none [data-drop="rest"]')
        assert found() == int(t['n'])


def test_aurora_lake_park(page):
    """Парк с озером через улицу от корпуса A: вид на него делает квартиру ликвидной, коммерция корпуса A смотрит на парк."""
    open_file(page)
    quiet(page)
    assert page.evaluate("active.env.filter(e=>e.type==='lake_park').length") == 1
    page.check('[data-extra="views:lake"]')
    r = page.evaluate("active.units.filter(matches).map(u=>[u.floor,u.liquid])")
    assert len(r) > 100 and min(f for f, _ in r) == 3 and any(x for _, x in r) and not any(x for f, x in r if f == 14)
    select(page, page.evaluate("active.units.find(u=>u.liquid&&u.views.includes('lake')).id"))
    assert 'на парк с озером' in page.inner_text('[data-views]')
    # озеро не пересекает улицы, дома и другие объекты
    assert page.evaluate("""()=>{const l=active.env.find(e=>e.type==='lake_park'),f=ZHK3D.footprint(l,APP.envCatalog),hit=(x,z,w,d)=>Math.abs(x-l.x)<(w+f.w)/2&&Math.abs(z-l.z)<(d+f.d)/2;
      return Scene.site.roads.some(r=>hit((r.x0+r.x1)/2,(r.z0+r.z1)/2,r.x1-r.x0,r.z1-r.z0))||active.env.some(e=>{if(e===l||e.type==='courtyard')return false;const g=ZHK3D.footprint(e,APP.envCatalog),q=Math.abs((e.rot||0)%180)===90;return hit(e.x,e.z,q?g.d:g.w,q?g.w:g.d);});}""") is False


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
    assert len(r) > 50 and all(a for a, _ in r) and 0 < sum(b for _, b in r) < len(r)
    select(page, page.evaluate("active.units.find(u=>u.liquid&&u.views.includes('mountains')).id"))
    assert 'на горы' in page.inner_text('[data-views]') and 'из гостиной вид' in page.inner_text('[data-liquid]')
    assert page.evaluate("active.units.filter(u=>u.liquid&&u.category==='apartment').every(u=>u.views.length)")


def test_mountains_need_geo(page):
    """Горы — у ЖК с Geo.mountainsDeg; без координат их нет."""
    open_file(page)
    quiet(page)
    assert page.is_visible('#b-mount') and page.evaluate('!!Scene.mountainMesh')
    page.evaluate("()=>{active.geo=null;Scene.rebuild(active,[])}")
    assert page.evaluate('Scene.mountainMesh') is None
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

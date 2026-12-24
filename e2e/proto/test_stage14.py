"""Этап 14 в прототипе, режим файла (контракт 1.12): террасы светятся и нажимаются, фильтры сквозных, кухни-студии, ликвидных и линий коммерции,
показ по очереди, линия в админке, обновление прежнего сохранения браузера."""
import json

import pytest
from test_stage10 import FILE, open_file, to_cx, select

def quiet(page):
    """Проверяем данные, а не картинку: без видеокарты кадр района рисуется секунды, поэтому отрисовку останавливаем."""
    page.evaluate("Scene.renderer.render=()=>{}")


CXS = ['Аврора', 'Arena City Park', 'Arena City Balance', 'Arena City Life', 'Arena City Sport']


def test_every_terrace_lights_and_picks(page):
    open_file(page)
    quiet(page)
    kinds = page.evaluate("[...new Set(active.units.filter(u=>u.terrace).map(u=>u.terrace.kind))]")
    assert set(kinds) == {'garden', 'setback', 'roof', 'cantilever'}
    lit = "active.units.filter(u=>u.terrace).filter(u=>Scene.unitMeshes.get(u.id).ter.g.visible).map(u=>u.terrace.kind)"
    assert page.evaluate(lit) == []
    for k in kinds:
        page.check(f'[data-extra="terraces:{k}"]')
        n = page.evaluate("k=>active.units.filter(u=>u.terrace&&u.terrace.kind===k).length", k)
        assert page.evaluate(lit) == [k] * n, 'светятся все террасы вида, любого статуса'
        page.uncheck(f'[data-extra="terraces:{k}"]')
    # луч сверху в центр террасы попадает в её квартиру
    bad = page.evaluate("""()=>{const T=THREE,ray=new T.Raycaster(),out=[];Scene.scene.updateMatrixWorld(true);
      Scene.hitboxes.filter(h=>h.userData.terrace).forEach(h=>{const p=h.getWorldPosition(new T.Vector3()),n=new T.Vector3(...h.userData.nrm).transformDirection(h.matrixWorld),c=p.clone().addScaledVector(n,14).add(new T.Vector3(0,9,0));
        ray.set(c,p.clone().sub(c).normalize());const r=Scene._pick(ray);if(!r.length||r[0].object.userData.id!==h.userData.id)out.push(h.userData.id);});return out;}""")
    assert bad == []


def test_railing_does_not_hide_windows(page):
    """Стекло ограждений не пишет глубину: окна за ним видны в цвете статуса."""
    open_file(page)
    assert page.evaluate("""()=>{let n=0,bad=0;Scene.buildingGroup.traverse(o=>{if(o.isMesh&&o.material&&o.material.name==='glass'){n++;if(o.material.depthWrite)bad++;}});return [n>0,bad]}""") == [True, 0]


@pytest.mark.parametrize('name', CXS)
def test_filters_in_every_complex(page, name):
    open_file(page)
    quiet(page)
    to_cx(page, name)
    m = "active.units.filter(matches)"
    for key, cond in (('plans:through', "u.side==='through'"), ('kitchens:studio', "u.kitchen==='studio'"), ('liquid:apartment', "u.liquid&&u.category==='apartment'"),
                      ('liquid:commercial', "u.liquid&&u.line==='first'"), ('lines:first', "u.line==='first'")):
        page.check(f'[data-extra="{key}"]')
        n, ok = page.evaluate(f"(l=>[l.length,l.every(u=>{cond})])({m})")
        assert n > 0 and ok and int(page.inner_text('#f-count')) == n, (name, key, n)
        page.uncheck(f'[data-extra="{key}"]')
    # условие коммерции после условия квартир переключает тип, а не складывает списки
    page.check('[data-extra="plans:through"]')
    page.check('[data-extra="lines:first"]')
    assert set(page.evaluate(f"{m}.map(u=>u.category+(u.line||''))")) == {'commercialfirst'}
    page.evaluate("setCat('commercial')")
    assert page.locator('[data-extra^="plans:"]').count() == 0 and page.evaluate("filters.plans.length") == 0
    assert set(page.evaluate(f"{m}.map(u=>u.line)")) == {'first'}


def test_first_line_costs_more(page):
    open_file(page)
    quiet(page)
    to_cx(page, 'Arena City Sport')
    r = page.evaluate("()=>{const o={};active.units.filter(u=>u.line).forEach(u=>{(o[u.line]=o[u.line]||[]).push(u.price/u.area)});return Object.fromEntries(Object.entries(o).map(([k,v])=>[k,[Math.min(...v),Math.max(...v)]]))}")
    assert r['first'][0] > r['alley'][1] > r['alley'][0] - 1e-9 > r['inner'][1]
    select(page, page.evaluate("active.units.find(u=>u.liquid&&u.category==='commercial').id"))
    t = page.inner_text('#card')
    assert 'Первая линия' in t and 'Высоколиквидный вариант' in t and 'null' not in t


def test_show_one_by_one(page):
    open_file(page)
    quiet(page)
    assert not page.is_visible('#f-show')
    page.check('[data-extra="terraces:roof"]')
    n = int(page.inner_text('#f-count'))
    seen = []
    for i in range(n):
        page.click('#f-show-t')
        assert page.inner_text('#f-show-t') == f'{i + 1} из {n}'
        seen.append(page.evaluate('selectedId'))
    assert len(set(seen)) == n


def test_kitchen_studio_rooms(page):
    open_file(page)
    quiet(page)
    rooms = page.evaluate("""()=>active.units.filter(u=>u.kitchen==='studio').slice(0,40).map(u=>{const L=ZHK3D.interior.layout(u,null,'turnkey');return [u.rooms,L.rooms.map(r=>r.name)]})""")
    for n, r in rooms:
        assert 'Кухня-гостиная' in r and 'Кухня' not in r and 'Спальня' in r, (n, r)


def test_file_mode_finish_names(page):
    open_file(page)
    select(page, page.evaluate("active.units.find(u=>u.finishPrices&&Object.keys(u.finishPrices).length>1).id"))
    t = page.inner_text('#price-block')
    assert 'Черновая' in t and 'rough' not in t


def test_stale_save_offers_update(page):
    """Сохранение прежней версии: само не заменяется, по кнопке обновляется, статусы переносятся."""
    open_file(page)
    page.evaluate("""()=>{const c=JSON.parse(JSON.stringify(state.complexes.find(c=>c.name.includes('Arena City Park'))));delete c.seedRev;delete c.edited;
      c.units=c.units.filter(u=>u.side!=='through');c.units.find(u=>u.number==='A1-К1').status='sold';window.__n=c.units.length;
      localStorage.setItem(APP.STORE,JSON.stringify({v:3,activeId:c.id,complexes:[c]}));}""")
    open_file(page)
    assert page.is_visible('#stale') and 'Arena City Park' in page.inner_text('#stale-n')
    assert not page.evaluate("active.units.some(u=>u.side==='through')")
    page.click('#stale button:has-text("Обновить")')
    assert not page.is_visible('#stale')
    assert page.evaluate("[active.units.some(u=>u.side==='through'),active.units.find(u=>u.number==='A1-К1').status]") == [True, 'sold']
    open_file(page)
    assert not page.is_visible('#stale')
    assert page.evaluate("active.units.find(u=>u.number==='A1-К1').status") == 'sold'


def test_admin_line_reprices(page):
    open_file(page, 'admin.html')
    page.evaluate("()=>{const b=active.buildings.find(b=>b.line==='inner');designBld=b.id;setLine('first')}")
    page.wait_for_function("active.buildings.find(b=>b.id===designBld).line==='first'")
    r = page.evaluate("active.units.filter(u=>u.buildingId===designBld&&u.category==='commercial').map(u=>[u.line,+(u.price/u.area).toFixed(2)])")
    assert r and all(x == ['first', 1.15] for x in r)

"""Этап 11 в прототипе, режим файла (file://): реальная нумерация, поиск по номеру, взнос по отделке, 3D-вид квартиры в отделке."""
import json, pathlib, sys
import pytest
from conftest import real_errors
from test_stage10 import open_file, to_cx, select, mortgage_tab

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'contract/tools'))
import numbering as REF  # noqa: E402
SHOW = json.loads((ROOT / 'contract/seed/showcase.json').read_text(encoding='utf8'))


def three(page, rooms=2):
    return page.evaluate("r=>active.units.find(u=>u.category==='apartment'&&u.status==='free'&&u.rooms===r&&Object.keys(u.finishPrices||{}).length===3).id", rooms)


def open_view(page, uid):
    select(page, uid)
    page.click('[data-open-interior]')
    page.wait_for_selector('#itr canvas')
    page.wait_for_timeout(1500)


def kinds(page):
    return page.evaluate("()=>{const q={};__itr.group.traverse(o=>{const k=o.userData.kind;if(k)q[k]=(q[k]||0)+1});return q}")


@pytest.mark.parametrize('i', [0, 1])
def test_numbering_matches_reference(page, i):
    c = SHOW['complexes'][i]
    open_file(page)
    if i:
        to_cx(page, c['name'])
    ref = {u['number']: REF.number_units(c['buildings'], c['units'])[u['id']]['label'] for u in c['units'][:1]}
    allref = REF.number_units(c['buildings'], c['units'])
    got = page.evaluate("()=>Object.fromEntries(active.units.map(u=>[u.id,lab(u)]))")
    assert ref and len(got) == len(allref)
    assert {k: v['label'] for k, v in allref.items()} == got


def test_card_label_and_search(page):
    open_file(page)
    uid = page.evaluate("active.units.find(u=>u.category==='apartment'&&lab(u)==='кв. 5').id")
    select(page, uid)
    assert 'кв. 5' in page.inner_text('body')
    page.evaluate("()=>{const e=document.getElementById('f-num');e.value='паркинг 3';numSearch();}")
    page.wait_for_function("document.getElementById('f-num-res').textContent.includes('Машино-место № 3 (')")



def test_nauryz_down_payment_by_finish(page):
    open_file(page)
    r = page.evaluate("()=>{const F=ZHK3D.finance,p=APP.finCatalog.programs.find(x=>x.id==='otbasy-nauryz');return ['rough','whitebox','turnkey'].map(f=>F.dp_min_for(p,'confirmed',f))}")
    assert r == [0.2, 0.2, 0.1]


def test_interior_view_finishes_furniture_dispose(page):
    open_file(page)
    open_view(page, three(page))
    seen = {}
    for f in ('rough', 'whitebox', 'turnkey'):
        page.click(f'[data-itr-fin="{f}"]')
        page.wait_for_timeout(400)
        seen[f] = kinds(page)
    assert seen['turnkey'].get('toilet') and (seen['turnkey'].get('bath') or seen['turnkey'].get('shower'))
    assert not seen['rough'].get('toilet') and not seen['whitebox'].get('toilet')
    assert all(s['window'] > 0 for s in seen.values())
    page.check('[data-itr-furn]')
    page.wait_for_timeout(1000)
    k = kinds(page)
    assert k['kitchenRun'] == 1 and k['bed'] == 1
    # встроенные материалы работают и без сервера
    assert page.evaluate("ZHK3D.interiorAssets.textures.laminate.img.naturalWidth") == 1024
    page.screenshot(path='/home/claude/shots/s11/eng-interior-window.png')
    page.keyboard.press('Escape')
    assert page.locator('#itr').count() == 0 and page.evaluate('APP.InteriorView.lastLeft') == 0


def test_interior_mobile(page):
    page.set_viewport_size({'width': 390, 'height': 844})
    open_file(page)
    page.evaluate("id=>openInterior(id)", three(page))
    page.wait_for_selector('#itr canvas')
    page.wait_for_timeout(1200)
    b = page.locator('#itr canvas').bounding_box()
    assert b['width'] >= 340 and b['height'] >= 300
    page.screenshot(path='/home/claude/shots/s11/eng-interior-mobile.png')


def test_every_room_opens_from_corridor(page):
    """Во всех квартирах есть коридор; в каждую комнату ведёт ровно одна дверь — из коридора или прихожей, проходных комнат нет."""
    open_file(page)
    bad = page.evaluate("""()=>{const R=ZHK3D.roomLayout,bad=[],pass=n=>['Коридор','Прихожая','Холл'].includes(n),seen=new Set();
      const check=(tag,rooms)=>{const ds=R.doorsFor(rooms);if(!rooms.some(r=>r[4]==='Коридор'))bad.push(tag+': нет коридора');
        rooms.forEach((r,i)=>{if(r[4]==='Коридор')return;const d=ds.filter(d=>d.b===i);if(d.length!==1||!pass(rooms[d[0].a][4]))bad.push(tag+': '+r[4]);});};
      state.complexes.forEach(c=>(c.units||[]).filter(u=>u.category==='apartment'&&u.plan).forEach(u=>{const xs=u.plan.map(p=>p[0]),zs=u.plan.map(p=>p[1]),W=Math.max(...xs)-Math.min(...xs),D=Math.max(...zs)-Math.min(...zs),k=[u.rooms,u.side,W.toFixed(1),D.toFixed(1)].join();
        if(!seen.has(k)){seen.add(k);check(k,R.roomsFor(u,W,D));}}));
      for(const W of [10,12,14])check('сквозная '+W,R.roomsFor({rooms:4,side:'through',category:'apartment'},W,14.4));
      return bad;}""")
    assert bad == []

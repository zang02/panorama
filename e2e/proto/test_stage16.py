"""Этап 16 в прототипе, режим файла: исключение условий, высота потолка, стороны света окон, технические данные квартиры, вид из окна."""
import random

import pytest
from test_stage10 import open_file, to_cx
from test_stage14 import quiet
from test_stage15 import STATE

FOUND = "+document.getElementById('f-count').textContent"


def num(t):
    return int(t.replace('−', '-').replace('+', ''))


@pytest.mark.parametrize('name', ['Аврора', 'Arena City Sport'])
def test_exclude_counts(page, name):
    """«−N» на флажке — ровно столько вариантов уходит; повторное нажатие возвращает; число «Найдено» совпадает с фильтром."""
    open_file(page)
    quiet(page)
    to_cx(page, name)
    page.click('#x-exc')
    rnd = random.Random(name)
    every = page.evaluate(FOUND)
    done = []
    for _ in range(5):
        free = [c for c in page.evaluate(STATE) if not c['on'] and not c['off']]
        if not free:
            break
        c = rnd.choice(free)
        assert c['n'][0] == '−'
        was = page.evaluate(FOUND)
        page.click(f'[data-extra="{c["k"]}"]')
        assert page.evaluate(FOUND) == was + num(c['n']) == page.evaluate('active.units.filter(matches).length'), c
        assert page.locator(f'label[data-excluded] [data-extra="{c["k"]}"]').count() == 1
        done.append(c['k'])
        key, k = c['k'].split(':')
        if key != 'fins':
            assert page.evaluate("([a,k])=>active.units.filter(matches).some(u=>EX_TEST[a+':'+k](u,k))", [key, k]) is False
    assert page.evaluate('extraN()') == len(done) == int(page.inner_text('#f-extra-n'))
    for k in done:
        page.click(f'[data-extra="{k}"]')
    assert page.evaluate(FOUND) == every and page.evaluate('filters.cat') == 'all'


def test_exclude_chosen_and_both(page):
    """«Исключить выбранное» переворачивает выбор; показ и исключение работают вместе; сброс убирает всё."""
    open_file(page)
    quiet(page)
    to_cx(page, 'Arena City Park')
    page.click('[data-extra="sides:n"]')
    n = page.evaluate(FOUND)
    apts = page.evaluate("active.units.filter(u=>u.category==='apartment').length")
    page.click('#x-exc')
    assert page.inner_text('#x-inv') == 'Исключить выбранное: 1'
    page.click('#x-inv')
    assert page.evaluate(FOUND) == apts - n
    page.click('#x-inc')
    page.click('[data-extra="sides:s"]')
    assert page.evaluate("active.units.filter(matches).every(u=>sidesOfU[u.id].includes('s')&&!sidesOfU[u.id].includes('n'))")
    page.evaluate('resetFilters()')
    assert page.evaluate('extraN()') == 0 and page.locator('label[data-excluded]').count() == 0
    # исключили все отделки — квартир нет, подсказка предлагает вернуть
    page.click('#f-cat [data-c="apartment"]')
    page.click('#x-exc')
    for k in ('whitebox', 'turnkey'):
        page.click(f'[data-extra="fins:{k}"]')
    assert page.evaluate(FOUND) == 0
    page.fill('#f-cmin', '3')
    page.click('[data-drop="excl"]')
    assert page.evaluate(FOUND) == apts


def test_ceiling_bounds(page):
    open_file(page)
    quiet(page)
    to_cx(page, 'Arena City Sport')
    assert page.get_attribute('#f-cmin', 'placeholder') == '2,7'
    page.click('#f-cat [data-c="apartment"]')
    page.fill('#f-cmin', '2,9')
    page.fill('#f-cmax', '3.0')
    assert page.evaluate(FOUND) == page.evaluate("active.units.filter(u=>u.category==='apartment'&&u.ceiling>=2.9&&u.ceiling<=3).length") > 0
    assert page.inner_text('#f-extra-n') == '1'
    page.fill('#f-cmin', '9')
    assert page.evaluate(FOUND) == 0


def test_compass_sides_match_facades(page):
    """Сторона света: фасад front корпуса с поворотом 0 смотрит на юг, 180 — на север; закрытые соседним корпусом стороны не считаются."""
    open_file(page)
    quiet(page)
    to_cx(page, 'Arena City Life')
    bad = page.evaluate("""()=>{const D={0:'s',90:'e',180:'n','-90':'w'};return active.units.filter(u=>u.category==='apartment'&&u.side==='front'&&!u.corner).filter(u=>{const b=active.buildings.find(z=>z.id===u.buildingId);
      return sidesOfU[u.id].join()!==D[b.rot];}).map(u=>u.id)}""")
    assert bad == []
    # окно, которое упирается в соседний корпус, не предлагаем: сторона света и «Вид из окна» согласованы
    assert page.evaluate("""()=>active.units.filter(u=>u.category==='apartment').every(u=>{const b=active.buildings.find(z=>z.id===u.buildingId);
      return (sidesOfU[u.id].length>0)===(ZHK3D.windowView.windows(u,b,active.geo,0.2,active.buildings).length>0)})""")


def test_window_view(page):
    """Камера встаёт в окно комнаты на высоте глаз, осмотр ограничен, закрытие возвращает камеру; подсветка статусов на время скрыта."""
    open_file(page)
    quiet(page)
    to_cx(page, 'Arena City Life')
    uid = page.evaluate("(()=>{const u=active.units.find(u=>u.category==='apartment'&&u.floor===6&&u.corner&&sidesOfU[u.id].length===2);selectUnit(u.id);return u.id})()")
    page.evaluate('Scene.tween=null')
    before = page.evaluate('Scene.camera.position.toArray()')
    page.click('[data-open-window]')
    page.wait_for_selector('.wv')
    st = page.evaluate("""(id)=>{const w=ZHK3D.windowView.current(),u=active.units.find(z=>z.id===id),b=active.buildings.find(z=>z.id===u.buildingId),s=b.geometry.sections[u.section-1];
      const v=new Scene.three.Vector3();Scene.camera.getWorldDirection(v);return {n:w.list.length,p:Scene.camera.position.toArray(),y:s.floorY[u.floor-1]+0.2+1.6,dot:v.x*w.list[0].n[0]+v.z*w.list[0].n[1],pins:Scene.labelGroup.visible}}""", uid)
    assert st['n'] >= 2 and abs(st['p'][1] - st['y']) < 0.01 and st['dot'] > 0.95 and st['pins'] is False
    page.locator('[data-wv="1"]').click()
    assert page.locator('[data-wv="1"]').get_attribute('aria-pressed') == 'true'
    page.mouse.move(700, 450)
    page.mouse.down()
    page.mouse.move(-3000, 450, steps=4)
    page.mouse.up()
    assert abs(page.evaluate('ZHK3D.windowView.current().state.yaw')) <= 78
    page.mouse.move(700, 450)
    fov = page.evaluate('Scene.camera.fov')
    page.mouse.wheel(0, -400)
    page.wait_for_function('f=>Scene.camera.fov<f', arg=fov)
    page.keyboard.press('Escape')
    assert page.locator('.wv').count() == 0 and page.locator('#card:not(.hidden)').count() == 1
    after = page.evaluate('Scene.camera.position.toArray()')
    assert max(abs(a - b) for a, b in zip(before, after)) < 0.5 and page.evaluate('Scene.labelGroup.visible&&Scene.controls.enabled')


def test_tech_layers_and_table(page):
    """«Технические данные»: таблица совпадает с моделью, слои рисуются и убираются, в черновой разводки нет."""
    open_file(page)
    quiet(page)
    uid = page.evaluate("active.units.find(u=>u.category==='apartment'&&u.rooms===3&&u.finishPrices.rough&&u.finishPrices.turnkey).id")
    page.evaluate('id=>openInterior(id)', uid)
    page.locator('[data-itr-fin="turnkey"]').click()
    page.check('[data-itr-tech]')
    rows = page.evaluate("Object.fromEntries([...document.querySelectorAll('.itr-tech dl div')].map(d=>[d.children[0].textContent,d.children[1].textContent]))")
    ceil = page.evaluate('id=>active.units.find(u=>u.id===id).ceiling', uid)
    assert rows['Высота потолка'] == f'{ceil:g} м'.replace('.', ',')
    assert rows['Наружные и межквартирные стены'] == '300 мм' and rows['Межкомнатные перегородки'] == '100 мм' and rows['Входная дверь'] == '0,9 × 2,05 м'
    assert 'медный' in rows['Кабель'] and rows['Розетки'].startswith('3 × 2,5 мм²')
    assert 'не проект' in page.inner_text('.itr-tech p')
    tech = lambda: page.evaluate('__itr.group.userData.tech||null')  # noqa: E731
    assert tech()['dims'] > 5 and tech()['wires'] == 0
    page.click('[data-itr-layer="electro"]')
    t = tech()
    pts = int(rows['Точек розеток'].split(',')[0])
    assert t['sockets'] == pts and t['lamps'] >= 5 and t['switches'] >= 3
    page.click('[data-itr-layer="dims"]')
    page.click('[data-itr-layer="electro"]')
    page.click('[data-itr-layer="water"]')
    assert tech()['pipes'] >= 3 and tech()['wires'] == 0
    page.locator('[data-itr-fin="rough"]').click()
    assert 'нет: электрика доведена до щитка' in page.inner_text('[data-itr-spec="electro"]')
    page.uncheck('[data-itr-tech]')
    assert tech() is None and not page.locator('.itr-tech').is_visible()
    page.evaluate('APP.InteriorView.close()')
    assert page.evaluate('APP.InteriorView.lastLeft') == 0, 'после закрытия окна память видеокарты освобождена'

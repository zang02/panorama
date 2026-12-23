"""Этап 4 в прототипе: режим «Паркинг», окно плана паркинга, отделки и цены в тенге, ипотека Казахстана."""
import re
from proto_helpers import open_page, real_errors, cx, all_units, programs  # noqa: F401  (фикстуры)


def _enter_parking(page):
    open_page(page, 'index.html')
    page.wait_for_function('APP.Scene.parkings && APP.Scene.parkings.length > 0', timeout=60_000)
    page.click('#b-park')
    page.wait_for_function('APP.Scene.parkingMode === true')
    page.evaluate('APP.Scene.ready()')


def test_parking_mode_hover_card(page):
    _enter_parking(page)
    page.wait_for_function('!APP.Scene.tween', timeout=60_000)  # перелёт камеры закончен
    pt = page.evaluate("""() => {
      const S = APP.Scene, T = S.three, cam = S.camera, W = innerWidth, H = innerHeight;
      cam.updateMatrixWorld(true);
      for (const h of S.hitboxes) {
        if (!h.visible) continue;
        const v = new T.Vector3(); h.getWorldPosition(v); v.project(cam);
        const x = (v.x * .5 + .5) * W, y = (-v.y * .5 + .5) * H;
        if (x > 360 && x < W - 60 && y > 140 && y < H - 100) {
          const ray = new T.Raycaster(); ray.setFromCamera(new T.Vector2(v.x, v.y), cam);
          const hit = S._pick(ray); if (hit.length && hit[0].object === h) return [x, y, h.userData.id];
        }
      }
      return null; }""")
    assert pt, 'в кадре нет доступного для наведения места'
    page.mouse.move(pt[0] - 3, pt[1] - 3)
    page.mouse.move(pt[0], pt[1])
    page.wait_for_selector('#tip:not(.hidden)')
    tip = page.inner_text('#tip')
    assert 'Уровень' in tip and 'Тип' in tip and 'Площадь' in tip and '₸' in tip, tip
    assert 'до лифта' in tip.lower(), tip
    assert not real_errors(page.errors), page.errors


def test_parking_plan_window(page):
    _enter_parking(page)
    page.click('#b-parkplan')
    page.wait_for_selector('#park-plan svg .pp-spot')
    n1 = page.locator('#park-plan svg .pp-spot').count()
    assert n1 >= 200, n1
    page.click('#park-plan [data-lv="2"]')
    assert page.locator('#park-plan svg .pp-spot').count() >= 200
    page.click('#park-plan [data-lv="1"]')
    free = page.locator('#park-plan svg .pp-spot').first
    free.click(force=True)
    page.wait_for_selector('#card:not(.hidden)')
    assert re.search(r'Машино-место № \d+ \(\d+\)', page.inner_text('#card'))
    assert not real_errors(page.errors), page.errors


def test_finish_changes_price_and_tenge(page, all_units):
    u = next(x for x in all_units if x['category'] == 'apartment' and x['status'] == 'free' and x.get('finishPrices') and len(x['finishPrices']) > 1)
    open_page(page, 'index.html')
    page.evaluate(f"selectUnit('{u['id']}')")
    page.wait_for_selector('#price-block')
    keys = list(u['finishPrices'])
    page.click(f'#price-block [data-fin="{keys[0]}"]')
    p1 = page.inner_text('#price-block')
    assert '₸' in p1 and '₽' not in p1
    assert f"{round(u['finishPrices'][keys[0]] * 1e6):,}".replace(',', ' ') in p1.replace(' ', ' ')
    page.click(f'#price-block [data-fin="{keys[-1]}"]')
    p2 = page.inner_text('#price-block')
    assert p1 != p2
    assert f"{round(u['finishPrices'][keys[-1]] * 1e6):,}".replace(',', ' ') in p2.replace(' ', ' ')
    assert 'Ипотека' in page.inner_text('#buy-block') or 'Рассрочка' in page.inner_text('#buy-block')


def test_finish_filter_and_kz_programs(page, all_units, programs):
    open_page(page, 'index.html')
    names = [o for o in page.locator('#f-prog option').all_inner_texts()]  # этап 10: фильтр «Программа» по каталогу 1.9
    assert any('Наурыз' in n for n in names) and any('Ұмай' in n for n in names), names
    assert not any('Семейная' in n or 'Военная' in n for n in names)
    page.check('[data-extra="fins:rough"]')
    exp = sum(1 for u in all_units if u['category'] == 'apartment' and u.get('finishPrices') and 'rough' in u['finishPrices'])
    assert int(page.inner_text('#f-count')) == exp
    assert 'млн ₸' in page.inner_text('#filters')

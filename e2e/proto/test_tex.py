"""Этап 6б: фото-текстуры CC0 в прототипе — загрузка наборов, режим ?tex=0 и откат на процедурные материалы."""
from conftest import real_errors
from proto_helpers import open_page

PHOTO_IDS = ['brick-red', 'brick-dark', 'stone-masonry', 'stone-blocks', 'concrete-smooth', 'concrete-rough', 'paving-grey',
             'tiles-sand', 'grass', 'asphalt-road', 'rubber-play', 'steel-corrugated', 'cladding-grey', 'roof-tiles',
             'garden-grass', 'terrace-wood', 'paving-cobble', 'hedge-leaves']
USED = """() => { const ids = {}; APP.Scene.scene.traverse(o => { const ms = [].concat(o.material || []); ms.forEach(m => { if (m.userData && m.userData.photo) ids[m.userData.photo] = (ids[m.userData.photo] || 0) + 1; }); }); return ids; }"""


def test_photo_textures_load_and_apply(page):
    open_page(page, 'index.html')
    page.wait_for_function('window.__zhk && __zhk.tex && __zhk.tex.loaded.length >= 12', timeout=90_000)
    st = page.evaluate('() => ({enabled: __zhk.tex.enabled, loaded: __zhk.tex.loaded, failed: __zhk.tex.failed, base: __zhk.tex.base, catalog: __zhk.tex.catalog, n: document.body.dataset.texLoaded, mode: document.body.dataset.texMode})')
    assert st['enabled'] and st['catalog'] and st['failed'] == [] and st['mode'] == 'photo'
    assert int(st['n']) == len(st['loaded']) >= 12 and set(st['loaded']) <= set(PHOTO_IDS)
    used = page.evaluate(USED)
    # демо: корпуса кирпич/клинкер/камень, двор (брусчатка, газон, площадки), улицы, ограждение и ворота
    for tid in ('brick-red', 'brick-dark', 'stone-masonry', 'grass', 'paving-grey', 'asphalt-road', 'stone-blocks'):
        assert used.get(tid), (tid, used)
    # материал фасада: оттенок = lerp(белый, цвет, 0.4) и все три карты
    m = page.evaluate("""() => { let r = null; APP.Scene.scene.traverse(o => { [].concat(o.material || []).forEach(m => { if (!r && m.userData && m.userData.photo === 'brick-red') r = m; }); });
        return {map: !!r.map, normal: !!r.normalMap, rough: !!r.roughnessMap, c: [r.color.r, r.color.g, r.color.b]}; }""")
    assert m['map'] and m['normal'] and m['rough'] and all(0.3 < c < 2 for c in m['c'])
    assert not real_errors(page.errors), page.errors


def test_tex0_keeps_procedural_materials(page):
    reqs = []
    page.on('request', lambda r: reqs.append(r.url))
    open_page(page, 'index.html?tex=0')
    page.wait_for_timeout(1500)
    st = page.evaluate('() => ({enabled: __zhk.tex.enabled, loaded: __zhk.tex.loaded.length, mode: document.body.dataset.texMode})')
    assert st == {'enabled': False, 'loaded': 0, 'mode': 'procedural'}
    assert page.evaluate(USED) == {}
    assert not [u for u in reqs if '/static/textures/' in u]
    assert page.evaluate('APP.Scene.scene.children.length') > 3 and page.evaluate('APP.Scene.site.info.R') > 10
    assert not real_errors(page.errors), page.errors


def test_missing_textures_fall_back(page):
    page.route('**/static/textures/**', lambda r: r.fulfill(status=404, body='no'))
    open_page(page, 'index.html')
    page.wait_for_function('__zhk.tex.failed.length >= 3', timeout=60_000)
    page.wait_for_timeout(1500)
    assert page.evaluate('__zhk.tex.loaded.length') == 0
    assert page.evaluate(USED) == {}, 'после ошибки загрузки материалы возвращаются к процедурным'
    n = page.evaluate("""() => { let k = 0; APP.Scene.scene.traverse(o => { if (o.isMesh) k++; }); return k; }""")
    assert n > 200
    assert not real_errors([e for e in page.errors if '404' not in e]), page.errors

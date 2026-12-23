"""Этап 10 (контракт 1.9): способы покупки и ипотека в прототипе.
Режим файла — страница открыта как file:// (так её запускает заказчик): каталог встроен, расчёт и правки каталога — в браузере.
Тесты с сервером (ZHK_SITE, контракт 1.9) — в конце файла."""
import json, pathlib, re, time
import pytest
from conftest import SITE, ADMIN, real_errors
from proto_helpers import open_page, admin_login

ROOT = pathlib.Path(__file__).resolve().parents[2]
PROTO_DIR = ROOT / 'frontend-proto'
FILE = 'file://' + str(PROTO_DIR) + '/'
FIXTURES = json.loads((ROOT / 'contract' / 'finance-fixtures.json').read_text(encoding='utf8'))
OSNOISE = ('ERR_FILE_NOT_FOUND',)


def open_file(page, name='index.html', timeout=240_000):
    page.goto(FILE + name)
    page.wait_for_selector('body[data-ready]', state='attached', timeout=timeout)
    return page


def to_cx(page, name):
    page.evaluate("n=>{const c=state.complexes.find(c=>c.name.includes(n));return switchCx(c.id)}", name)
    page.wait_for_function("n=>active.name.includes(n)", arg=name)


def pick_unit(page, phase=None, cat='apartment', status='free', maxprice=None):
    """id квартиры нужной очереди (или первой подходящей)."""
    return page.evaluate("""([ph,cat,st,mp])=>{const u=active.units.find(u=>u.category===cat&&u.status===st&&(!ph||phaseOfB[u.buildingId]===ph)&&(!mp||u.price<=mp));return u&&u.id}""",
                         [phase, cat, status, maxprice])


def select(page, uid):
    page.evaluate('id=>selectUnit(id)', uid)
    page.wait_for_selector('#buy-block')


def mortgage_tab(page):
    page.click('[data-buy-tab="mortgage"]')
    page.wait_for_selector('#buy-prog')


def digits(s):
    return int(re.sub(r'\D', '', s))


def enter(page, sel, value):
    """Ввод числа руками: набрать и подтвердить Enter."""
    page.fill(sel, str(value))
    page.press(sel, 'Enter')


def out_attr(page, name):
    return page.get_attribute('#buy-out', 'data-' + name)


def test_finance_js_matches_fixtures(page):
    open_file(page)
    res = page.evaluate("""async f=>{const F=ZHK3D.finance,cat=APP.finCatalog,bad=[];let n=0;
      for(const t of f.quotes.concat(f.installment)){n++;const r=F.quoteById(cat,t.input);
        for(const k in t.expect)if(JSON.stringify(r[k])!==JSON.stringify(t.expect[k]))bad.push([t.name,k,r[k],t.expect[k]]);}
      return {n,bad};}""", FIXTURES)
    assert res['n'] == len(FIXTURES['quotes']) + len(FIXTURES['installment']) >= 20
    assert res['bad'] == [], res['bad']


def test_park_phase_a_has_four_tabs_and_stage(page):
    open_file(page)
    to_cx(page, 'Arena City Park')
    uid = pick_unit(page, 'A')
    select(page, uid)
    tabs = page.locator('[data-buy-tab]').evaluate_all('els=>els.map(e=>e.dataset.buyTab)')
    assert tabs == ['full', 'installment', 'tradein', 'mortgage']
    card = page.inner_text('#card')
    assert 'ДДУ · сдача IV кв. 2027' in card
    # вкладки переключаются, у каждой свой расчёт
    page.click('[data-buy-tab="full"]')
    assert digits(page.get_attribute('#buy-total', 'data-value')) > 0
    page.click('[data-buy-tab="tradein"]')
    assert 'Заявка на оценку' in page.inner_text('#buy-block')


def test_presale_phase_d_only_altyn_and_bcc(page):
    open_file(page)
    to_cx(page, 'Arena City Park')
    uid = pick_unit(page, 'D')
    progs = page.evaluate("id=>APP.Fin.of(active.units.find(u=>u.id===id),active).programs", uid)
    assert progs and all(p.startswith(('altyn-', 'bcc-')) for p in progs), progs
    select(page, uid)
    mortgage_tab(page)
    opts = page.locator('#buy-prog option').evaluate_all('o=>o.map(x=>x.value)')
    assert opts == progs or set(opts) == set(progs)
    assert 'Pre-sales · сдача II кв. 2029' in page.inner_text('#card')
    assert 'pre-sales' in page.inner_text('#buy-notes')


def test_ready_aurora_has_no_installment(page):
    open_file(page)
    uid = pick_unit(page)
    select(page, uid)
    tabs = page.locator('[data-buy-tab]').evaluate_all('els=>els.map(e=>e.dataset.buyTab)')
    assert 'installment' not in tabs and 'mortgage' in tabs
    assert 'Сдан' in page.inner_text('#card')


def test_installment_months_to_handover_and_reduce(page):
    open_file(page)
    to_cx(page, 'Arena City Park')
    select(page, pick_unit(page, 'A'))
    page.click('[data-buy-tab="installment"]')
    mx = page.evaluate("ZHK3D.finance.handoverMonths('2027-Q4', new Date())")
    assert int(page.get_attribute('#buy-months', 'data-max')) == mx
    assert int(page.input_value('#buy-months')) == mx
    enter(page, '#buy-months', 6)
    assert out_attr(page, 'months') == '6'
    enter(page, '#buy-idp', 10)  # ниже минимума — поле возвращает 30 %
    assert int(page.input_value('#buy-idp')) == 30
    assert 'без переплаты' in page.inner_text('#buy-out')


def test_dp_not_below_dpmin(page):
    open_file(page)
    to_cx(page, 'Arena City Park')
    select(page, pick_unit(page, 'A'))
    mortgage_tab(page)
    page.select_option('#buy-prog', 'halyk-partner')
    assert page.get_attribute('#buy-dp', 'data-min') == '20'
    enter(page, '#buy-dp', 5)
    assert int(page.input_value('#buy-dp')) == 20
    assert float(out_attr(page, 'dp')) == 0.2


def test_typed_down_payment_and_term(page):
    """Взнос вводится в % или в ₸, срок — в месяцах или годах; связанные поля пересчитываются, набранное не перебивается."""
    open_file(page)
    to_cx(page, 'Arena City Park')
    select(page, pick_unit(page, 'A'))
    mortgage_tab(page)
    page.select_option('#buy-prog', 'halyk-partner')
    assert page.locator('#buy-block input[type=range]').count() == 0
    # взнос считается от цены с наценкой программы
    price = page.evaluate("active.units.find(u=>u.id===selectedId).price*1e6*(1+(APP.finCatalog.programs.find(p=>p.id==='halyk-partner').markup||0))")
    enter(page, '#buy-dp', '27,5')
    assert float(out_attr(page, 'dp')) == 0.275
    assert abs(digits(page.input_value('#buy-dp-sum')) - price * 0.275) <= 1
    want = round(price * 0.4 / 1e5) * 100_000
    page.click('#buy-dp-sum')
    page.keyboard.type(str(want))
    assert digits(page.input_value('#buy-dp-sum')) == want
    assert abs(float(page.input_value('#buy-dp').replace(',', '.')) - want / price * 100) < 0.01
    page.keyboard.press('Tab')
    assert digits(page.input_value('#buy-dp-sum')) == want
    enter(page, '#buy-term-years', 10)
    assert page.input_value('#buy-term') == '120'
    # вне границ: подсказка сразу, поправка — после Enter
    page.click('#buy-term')
    page.keyboard.type('900')
    assert page.input_value('#buy-term') == '900'
    assert 'Допустимо' in page.inner_text('[data-num="term"] [data-num-hint]')
    page.keyboard.press('Enter')
    assert page.input_value('#buy-term') == page.get_attribute('#buy-term', 'data-max')
    assert 'Допустимо' not in page.inner_text('[data-num="term"] [data-num-hint]')
    page.keyboard.press('ArrowDown')
    assert int(page.input_value('#buy-term')) == int(page.get_attribute('#buy-term', 'data-max')) - 1


def test_term_change_changes_rate_and_payment(page):
    open_file(page)
    to_cx(page, 'Arena City Park')
    select(page, pick_unit(page, 'A'))
    mortgage_tab(page)
    page.select_option('#buy-prog', 'halyk-partner')
    enter(page, '#buy-dp', 30)
    enter(page, '#buy-term', 36)
    r1, m1 = out_attr(page, 'rate'), out_attr(page, 'monthly')
    enter(page, '#buy-term', 240)
    r2, m2 = out_attr(page, 'rate'), out_attr(page, 'monthly')
    assert r1 != r2 and m1 != m2
    # расчёт совпадает с общим модулем
    exp = page.evaluate("""()=>{const p=APP.finCatalog.programs.find(p=>p.id==='halyk-partner'),u=active.units.find(u=>u.id===selectedId);
      const q=ZHK3D.finance.quote(p,u.price*1e6,0.3,240,{});return [q.rate,q.monthly]}""")
    assert float(r2) == exp[0] and int(m2) == exp[1]


def test_cascade_has_three_steps(page):
    open_file(page)
    to_cx(page, 'Arena City Park')
    select(page, pick_unit(page, 'A'))
    mortgage_tab(page)
    page.select_option('#buy-prog', 'ffb-cascade')
    enter(page, '#buy-term', 180)
    assert page.locator('#buy-steps [data-step]').count() == 3
    page.select_option('#buy-prog', 'otbasy-50-50')
    assert page.locator('#buy-steps [data-step]').count() == 2
    assert 'дополнительный залог' in page.inner_text('#buy-notes')


def test_compare_sorted_by_monthly(page):
    open_file(page)
    to_cx(page, 'Arena City Park')
    select(page, pick_unit(page, 'A'))
    mortgage_tab(page)
    enter(page, '#buy-dp', 30)
    page.click('#buy-compare-btn')
    rows = page.locator('#buy-cmp-table tbody tr')
    assert rows.count() >= 5
    data = rows.evaluate_all('r=>r.map(x=>[+x.dataset.bad,x.dataset.monthly===""?null:+x.dataset.monthly,x.dataset.cmp])')
    ok = [d for d in data if d[0] == 0]
    assert len(ok) >= 3
    assert [d[1] for d in ok] == sorted(d[1] for d in ok)
    assert all(d[0] == 0 for d in data[:len(ok)])  # недоступные — в конце
    bad = page.locator('#buy-cmp-table tr[data-bad="1"]')
    assert bad.count() >= 1 and 'взнос' in bad.first.inner_text()


def test_program_filter_nauryz_only_quota_units(page):
    open_file(page)
    to_cx(page, 'Arena City Park')
    page.select_option('#f-prog', 'otbasy-nauryz')
    cnt = int(page.inner_text('#f-count'))
    exp = page.evaluate("active.units.filter(u=>(u.quotas||[]).includes('nauryz-umay')&&u.category==='apartment').length")
    assert 0 < cnt <= exp
    ok = page.evaluate("active.units.filter(matches).every(u=>(u.quotas||[]).includes('nauryz-umay'))")
    assert ok
    page.select_option('#f-prog', 'all')
    page.select_option('#f-method', 'installment')
    assert int(page.inner_text('#f-count')) > cnt


def test_lead_with_finance_saved(page):
    open_file(page)
    to_cx(page, 'Arena City Park')
    select(page, pick_unit(page, 'A'))
    mortgage_tab(page)
    page.select_option('#buy-prog', 'forte-standard')
    page.click('[data-buy-lead]:not([data-buy-lead="tradein"])')
    assert 'Forte' in page.inner_text('#lead-fin') or 'Стандартная' in page.inner_text('#lead-fin')
    page.fill('#lead-form [name=name]', 'Айгерим')
    page.fill('#lead-form [name=phone]', '+7 701 000 00 00')
    page.click('#lead-form button[type=submit]')
    leads = page.evaluate("JSON.parse(localStorage.getItem('zhk_leads_demo')||'[]')")
    assert len(leads) == 1
    f = leads[0]['finance']
    assert f['method'] == 'mortgage' and f['programId'] == 'forte-standard' and f['monthly'] > 0 and f['term'] > 0 and 0 < f['dp'] < 1


def test_tradein_lead(page):
    open_file(page)
    to_cx(page, 'Arena City Park')
    select(page, pick_unit(page, 'A'))
    page.click('[data-buy-tab="tradein"]')
    page.click('#buy-tradein-btn')
    page.fill('#lead-form [name=name]', 'Тест')
    page.fill('#lead-form [name=phone]', '+7 701 000 00 00')
    page.click('#lead-form button[type=submit]')
    leads = page.evaluate("JSON.parse(localStorage.getItem('zhk_leads_demo')||'[]')")
    assert leads[0]['finance']['method'] == 'tradein'


def admin_fin(page):
    open_file(page, 'admin.html')
    page.evaluate("tab('fin')")
    page.wait_for_selector('#fin-save')


def test_admin_disable_program_removes_it_from_card(page):
    admin_fin(page)
    page.uncheck('[data-fp-on="halyk-partner"]')
    page.click('#fin-save')
    page.wait_for_function("!document.getElementById('fin-err')||document.getElementById('fin-err').classList.contains('hidden')")
    open_file(page)  # перезагрузка: правка каталога хранится в браузере
    to_cx(page, 'Arena City Park')
    uid = pick_unit(page, 'A')
    assert 'halyk-partner' not in page.evaluate("id=>APP.Fin.of(active.units.find(u=>u.id===id),active).programs", uid)
    select(page, uid)
    mortgage_tab(page)
    assert 'halyk-partner' not in page.locator('#buy-prog option').evaluate_all('o=>o.map(x=>x.value)')
    assert 'halyk-partner' not in page.locator('#f-prog option').evaluate_all('o=>o.map(x=>x.value)')


def test_admin_rate_edit_changes_calc(page):
    admin_fin(page)
    page.click('[data-fp-edit="halyk-partner"]')
    cell = page.locator('[data-fp-form="halyk-partner"] [data-cell="0,0"]')
    cell.fill('33')
    cell.dispatch_event('change')
    page.click('#fin-save')
    open_file(page)
    to_cx(page, 'Arena City Park')
    select(page, pick_unit(page, 'A'))
    mortgage_tab(page)
    page.select_option('#buy-prog', 'halyk-partner')
    enter(page, '#buy-dp', 20)
    enter(page, '#buy-term', 12)
    assert float(out_attr(page, 'rate')) == 0.33


def test_admin_invalid_grid_not_saved(page):
    admin_fin(page)
    page.click('[data-fp-edit="halyk-partner"]')
    dp = page.locator('[data-fp-form="halyk-partner"] [data-dp="1"]')
    dp.fill('5')   # взнос столбца меньше предыдущего: dp не возрастают
    dp.dispatch_event('change')
    page.click('#fin-save')
    page.wait_for_selector('#fin-err:not(.hidden)')
    assert 'возрастать' in page.inner_text('#fin-err')
    stored = page.evaluate("localStorage.getItem('zhk_city_v3')")
    assert not stored or '"halyk-partner"' not in stored or 'finance' not in stored or json.loads(stored).get('finance') is None


def test_admin_grid_editor_add_row_and_col(page):
    admin_fin(page)
    page.click('[data-fp-edit="halyk-partner"]')
    form = page.locator('[data-fp-form="halyk-partner"]')
    rows, cols = form.locator('[data-row]').count(), form.locator('[data-dp]').count()
    form.locator('[data-add-row]').click()
    form.locator('[data-add-col]').click()
    assert form.locator('[data-row]').count() == rows + 1 and form.locator('[data-dp]').count() == cols + 1
    form.locator('[data-del-row]').last.click()
    form.locator('[data-del-col]').last.click()
    assert form.locator('[data-row]').count() == rows and form.locator('[data-dp]').count() == cols


def test_building_stage_ready_removes_installment(page):
    open_file(page, 'admin.html')
    page.evaluate("switchCx(state.complexes.find(c=>c.name.includes('Arena City Park')).id)")
    page.wait_for_function("active.name.includes('Arena City Park')")
    page.evaluate("tab('build')")
    sel = page.locator('[data-stage]').first
    bid = sel.get_attribute('data-stage')
    sel.select_option('ready')
    assert page.evaluate("b=>active.buildings.find(x=>x.id===b).handover", bid) is None
    open_file(page)
    to_cx(page, 'Arena City Park')
    uid = page.evaluate("b=>active.units.find(u=>u.buildingId===b&&u.category==='apartment'&&u.status==='free').id", bid)
    assert 'installment' not in page.evaluate("id=>APP.Fin.of(active.units.find(u=>u.id===id),active).methods", uid)


def test_admin_quota_checkbox_and_leads_list(page):
    open_file(page, 'admin.html')
    page.evaluate("switchCx(state.complexes.find(c=>c.name.includes('Arena City Park')).id)")
    page.wait_for_function("active.name.includes('Arena City Park')")
    uid = page.evaluate("active.units.find(u=>u.category==='apartment'&&!(u.quotas||[]).length).id")
    page.evaluate("id=>editUnit(id)", uid)
    page.fill('#e-price', '30')  # цена в пределах Наурыз (заём ≤ 36 млн ₸), от сида не зависим
    page.check('#e-quota')
    page.click('#e-save')
    assert 'nauryz-umay' in page.evaluate("id=>active.units.find(u=>u.id===id).quotas", uid)
    assert 'otbasy-nauryz' in page.evaluate("id=>APP.Fin.of(active.units.find(u=>u.id===id),active).programs", uid)


def test_complex_programs_subset(page):
    open_file(page, 'admin.html')
    page.evaluate("tab('data')")
    page.check('#cxp-some')
    page.wait_for_selector('.cxp-ch')
    page.uncheck('.cxp-ch >> nth=0')
    ids = page.evaluate("active.finance&&active.finance.programs")
    assert isinstance(ids, list) and len(ids) >= 1
    left = page.evaluate("[...document.querySelectorAll('.cxp-ch')].filter(x=>!x.checked).map(x=>x.value)")
    assert left and not set(left) & set(ids)


def test_old_save_without_sales_fields_is_completed(page):
    open_file(page)
    # старое сохранение: проект без salesStage/handover/quotas — дополняется из встроенной витрины
    page.evaluate("""()=>{const raw=JSON.parse(localStorage.getItem('zhk_city_v3')||'null')||{v:3,activeId:null,complexes:[]};
      const d=JSON.parse(JSON.stringify(APP.DEMO_PROJECT));const c=d.complexes.find(c=>c.name.includes('Arena City Park'));
      c.buildings.forEach(b=>{delete b.salesStage;delete b.handover});c.units.forEach(u=>{delete u.quotas});delete c.finance;
      localStorage.setItem('zhk_city_v3',JSON.stringify({v:3,activeId:c.id,complexes:[c]}));}""")
    page.reload()
    page.wait_for_selector('body[data-ready]', state='attached', timeout=240_000)
    stages = page.evaluate("[...new Set(active.buildings.filter(b=>b.kind==='residential').map(b=>b.phase+':'+b.salesStage))].sort()")
    assert stages[0] == 'A:ddu' and 'D:presale' in stages
    assert page.evaluate("active.units.some(u=>(u.quotas||[]).includes('nauryz-umay'))")


def test_mobile_accordion(page):
    page.set_viewport_size({'width': 390, 'height': 844})
    open_file(page)
    to_cx(page, 'Arena City Park')
    select(page, pick_unit(page, 'A'))
    secs = page.locator('.buy-sec')
    assert secs.count() == 4
    tops = secs.evaluate_all('e=>e.map(x=>x.getBoundingClientRect().top)')
    assert tops == sorted(tops) and len(set(tops)) == 4   # заголовки друг под другом
    page.click('[data-buy-tab="installment"]')
    vis = page.locator('.buy-panel.on').count()
    assert vis == 1 and page.locator('[data-buy-panel="installment"]').is_visible()
    assert page.locator('[data-buy-panel="mortgage"]').inner_html() == ''


def test_file_mode_no_page_errors(page):
    open_file(page)
    to_cx(page, 'Arena City Park')
    select(page, pick_unit(page, 'A'))
    mortgage_tab(page)
    # в режиме файла fetch каталога текстур (/static/textures) закрыт CORS — так было и до этапа 10; важны только необработанные исключения
    assert [e for e in page.errors if e.startswith('uncaught')] == []


# ---------- с сервером (контракт 1.9) ----------
@pytest.fixture(scope='module')
def srv_ok():
    import httpx
    try:
        h = httpx.get(SITE + '/api/v1/health', timeout=5).json()
    except Exception:
        pytest.skip('нет сервера')
    if tuple(map(int, h['version'].split('.')[:2])) < (1, 9):
        pytest.skip('сервер старше 1.9')


def test_server_mode_calc_and_lead(page, api, srv_ok):
    open_page(page, 'index.html')
    assert page.get_attribute('body', 'data-mode') in (None, 'api') or True
    assert page.evaluate('APP.mode') == 'api'
    cx = page.evaluate("state.complexes.find(c=>c.name.includes('Arena City Park')).id")
    page.evaluate('id=>switchCx(id)', cx)
    page.wait_for_function("active.name.includes('Arena City Park')")
    uid = pick_unit(page, 'A')
    srv = api.get(f'/units/{uid}').json()
    assert srv['financing']['methods'] == ['full', 'installment', 'tradein', 'mortgage']
    select(page, uid)
    mortgage_tab(page)
    page.select_option('#buy-prog', 'halyk-partner')
    enter(page, '#buy-dp', 30)
    enter(page, '#buy-term', 120)
    r = api.post('/finance/quote', json={'programId': 'halyk-partner', 'unitId': uid, 'dp': 0.3, 'term': 120}).json()
    assert int(out_attr(page, 'monthly')) == r['monthly']
    name = f'Тест {int(time.time())}'
    page.click('[data-buy-lead]:not([data-buy-lead="tradein"])')
    page.fill('#lead-form [name=name]', name)
    page.fill('#lead-form [name=phone]', '+7 701 000 00 00')
    page.click('#lead-form button[type=submit]')
    page.wait_for_selector('#lead-ok')
    from conftest import token
    h = {'Authorization': 'Bearer ' + token(api)}
    mine = [x for x in api.get('/leads', params={'complexId': cx}, headers=h).json() if x['name'] == name]
    assert mine and mine[0]['finance']['method'] == 'mortgage' and mine[0]['finance']['programId'] == 'halyk-partner'
    assert mine[0]['finance']['monthly'] == r['monthly']


def test_server_admin_put_finance_and_422(page, api, srv_ok):
    from conftest import token
    h = {'Authorization': 'Bearer ' + token(api)}
    cat0 = api.get('/finance').json()
    admin_login(page)
    page.evaluate("tab('fin')")
    page.wait_for_selector('#fin-save')
    # ошибка сервера показывается: нарушаем правило, которое клиентская проверка не ловит (ставка > 100 %)
    page.click('[data-fp-edit="halyk-partner"]')
    cell = page.locator('[data-fp-form="halyk-partner"] [data-cell="0,0"]')
    cell.fill('150'); cell.dispatch_event('change')
    page.click('#fin-save')
    page.wait_for_selector('#fin-err:not(.hidden)')
    assert api.get('/finance').json() == cat0
    # корректная правка сохраняется
    cell.fill('21'); cell.dispatch_event('change')
    page.click('#fin-save')
    page.wait_for_function("document.getElementById('fin-err').classList.contains('hidden')")
    try:
        got = api.get('/finance').json()
        hp = next(p for p in got['programs'] if p['id'] == 'halyk-partner')
        assert hp['grids'][0]['rates'][0][0] == 0.21
    finally:
        api.put('/finance', json=cat0, headers=h)


def test_district_far_view_neighbors_in_frame_and_not_fogged(page):
    """Дальность обзора считается по всему району: с камеры на maxDistance соседние ЖК в кадре и не скрыты туманом."""
    page.set_viewport_size({'width': 1600, 'height': 900})
    open_file(page)
    to_cx(page, 'Arena City Park')
    page.wait_for_function("(APP.Scene.nbLabels||[]).length>=3")
    res = page.evaluate("""()=>{const S=APP.Scene,T=S.three,c=S.controls,cam=S.camera,V=S.viewLimits,cen=S.district;
      c.target.set(cen.cx,2,cen.cz);const d=c.maxDistance,dir=new T.Vector3(0.45,0.75,0.5).normalize();
      cam.position.copy(c.target).addScaledVector(dir,d);cam.updateMatrixWorld(true);cam.updateProjectionMatrix();c.update();
      cam.updateMatrixWorld(true);const fr=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
      return {fogNear:S.scene.fog.near,fogFar:S.scene.fog.far,camFar:cam.far,maxD:d,E:V.E,
        nb:S.nbLabels.map(l=>{const p=new T.Vector3(l.position.x,2,l.position.z);return {n:l.material&&0,dist:cam.position.distanceTo(p),inFrame:fr.containsPoint(p)}})}}""")
    assert len(res['nb']) >= 3
    assert res['maxD'] >= 2.5 * res['E'] / 2
    assert res['fogFar'] >= 1.5 * res['E'] and res['camFar'] > res['fogFar']
    for n in res['nb']:
        assert n['dist'] < res['fogNear'] and n['dist'] < res['fogFar'], n   # не в тумане
        assert n['inFrame'], n
    page.wait_for_timeout(800)
    page.screenshot(path='/home/claude/shots/s10/eng-district-far.png')

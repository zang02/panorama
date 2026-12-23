"""Способы покупки и ипотека на React-витрине и в админке (этап 10, контракт 1.9).
Нужен сид витрины: SEED_PATH=contract/seed/showcase.json (четыре ЖК Arena City и «Аврора»).
Запуск: ZHK_SITE=http://127.0.0.1:8203 python3 -m pytest -q e2e/web/test_web_finance.py
Скриншоты — /home/claude/shots/s10 (ZHK_SHOTS10)."""
import json
import os
import pathlib
import re
import time

import pytest
from playwright.sync_api import expect

from conftest import SITE, ADMIN, EDITOR, WEB, real_errors, token
from test_web_admin import login, section
from test_web_mobile import DEVICES
from test_web_showcase import OPEN_TIMEOUT, open_showcase

SHOTS10 = pathlib.Path(os.environ.get('ZHK_SHOTS10', '/home/claude/shots/s10'))
ROOT = pathlib.Path(__file__).resolve().parents[2]
FIX = json.loads((ROOT / 'contract' / 'finance-fixtures.json').read_text(encoding='utf8'))
FINISH_ORDER = ['rough', 'whitebox', 'turnkey']


def shot(page, name):
    SHOTS10.mkdir(parents=True, exist_ok=True)
    page.screenshot(path=str(SHOTS10 / f'web-{name}.png'))


def digits(text):
    return int(re.sub(r'\D', '', text))


def num(text):
    return float(re.sub(r'[^\d,]', '', text).replace(',', '.'))


# ---------------------------------------------------------------- данные

def all_units(api, cid, **q):
    out, off = [], 0
    while True:
        page = api.get(f'/complexes/{cid}/units', params={'limit': 500, 'offset': off, **q}).json()
        out += page['items']
        off += 500
        if off >= page['total']:
            return out


@pytest.fixture(scope='module')
def world(api):
    cs = api.get('/complexes').json()
    park = next((c for c in cs if 'Arena City Park' in c['name']), None)
    aurora = next((c for c in cs if 'Аврора' in c['name']), None)
    if not park or not aurora:
        pytest.skip('нужен сид витрины showcase.json (Arena City Park и Аврора)')
    out = {}
    for key, c in (('park', park), ('aurora', aurora)):
        d = api.get(f"/complexes/{c['id']}").json()
        out[key] = {'c': d, 'b': {b['id']: b for b in d['buildings']},
                    'units': all_units(api, c['id'], category='apartment', status='free')}
    return out


def pick(w, phase=None, quota=False, building=None):
    """Свободная квартира очереди (или всего ЖК) с квотой или без неё."""
    for u in w['units']:
        b = w['b'][u['buildingId']]
        if phase is not None and b.get('phase') != phase:
            continue
        if building is not None and b['id'] != building:
            continue
        if bool(u['quotas']) != quota:
            continue
        return u
    raise AssertionError(f'нет подходящей квартиры: {phase} {quota}')


def first_price(u):
    """Цена карточки: в первой по порядку отделке корпуса (как выбирает витрина)."""
    fp = u.get('finishPrices') or {}
    for f in FINISH_ORDER:
        if f in fp:
            return fp[f]
    return u['price']


def open_card(page, w, u, wait=True):
    open_showcase(page, f"/?complex={w['c']['id']}&unit={u['id']}", wait=False)
    page.wait_for_selector('[data-testid=unit-card]', timeout=OPEN_TIMEOUT)
    if wait:
        page.wait_for_selector('[data-testid=buy-tabs]', timeout=30_000)


def tab(page, name):
    page.click(f'[data-testid=buy-tab-{name}]')
    page.wait_for_selector(f'[data-testid=buy-panel-{name}]')


def enter(page, testid, value):
    """Ввод числа руками: набрать и подтвердить Enter. Взнос — в процентах."""
    f = page.get_by_test_id(testid)
    f.fill(str(value))
    f.press('Enter')


def val(page, testid):
    return float(page.get_by_test_id(testid).input_value().replace('\u00a0', '').replace(' ', '').replace(',', '.'))


@pytest.fixture()
def catalog_restore(api, admin_h):
    """Каталог после теста возвращается к исходному."""
    before = api.get('/finance').json()
    yield before
    r = api.put('/finance', json=before, headers=admin_h)
    assert r.status_code == 200, r.text


# ---------------------------------------------------------------- расчёт

def test_browser_quote_matches_api_all_fixtures(page, api, world):
    """Расчёт ZHK3D.finance в браузере совпадает с POST /finance/quote и с контрольными значениями по всем фикстурам."""
    open_showcase(page)
    cat = api.get('/finance').json()
    progs = {p['id']: p for p in cat['programs']}
    bad = []
    for fx in FIX['quotes']:
        inp = fx['input']
        body = {k: v for k, v in inp.items() if k != 'object'}
        if 'object' in inp:
            body['object'] = inp['object']
        server = api.post('/finance/quote', json=body).json()
        opts = {k: inp[k] for k in ('income', 'object', 'variant', 'op', 'social', 'deposit', 'finish') if k in inp}
        local = page.evaluate('([p, price, dp, term, opts]) => ZHK3D.finance.quote(p, price, dp, term, opts)',
                              [progs[inp['programId']], inp['price'] * 1e6, inp['dp'], inp['term'], opts])
        for k, v in fx['expect'].items():
            if local.get(k) != v or server.get(k) != v:
                bad.append((fx['name'], k, v, local.get(k), server.get(k)))
    for fx in FIX['installment']:
        inp = fx['input']
        server = api.post('/finance/quote', json=inp).json()
        local = page.evaluate('([c, price, dp, term]) => ZHK3D.finance.installment(c, price, dp, term)', [cat, inp['price'], inp['dp'], inp['term']])
        for k, v in fx['expect'].items():
            if local.get(k) != v or server.get(k) != v:
                bad.append((fx['name'], k, v, local.get(k), server.get(k)))
    assert bad == []
    assert len(FIX['quotes']) + len(FIX['installment']) >= 18


def test_card_calc_matches_api(page, api, world):
    """Платёж, заём и ставка в карточке — как у POST /finance/quote для тех же взноса и срока."""
    w = world['park']
    u = pick(w, 'A')
    open_card(page, w, u)
    tab(page, 'mortgage')
    page.select_option('[data-testid=buy-program]', 'bcc-super')
    enter(page, 'buy-dp', 25)
    enter(page, 'buy-term', 96)
    q = api.post('/finance/quote', json={'programId': 'bcc-super', 'price': first_price(u), 'dp': 0.25, 'term': 96, 'object': 'ddu'}).json()
    assert q['errors'] == []
    expect(page.get_by_test_id('buy-monthly')).to_have_text(re.compile(r'\d'))
    assert digits(page.get_by_test_id('buy-monthly').inner_text()) == q['monthly']
    assert digits(page.get_by_test_id('buy-loan').inner_text()) == q['loan']
    assert digits(page.get_by_test_id('buy-overpay').inner_text()) == q['overpay']
    assert num(page.get_by_test_id('buy-rate').inner_text()) == round(q['rate'] * 100, 2)
    shot(page, 'mortgage-calc')


def test_installment_until_handover(page, api, world):
    """Рассрочка: взнос от 30 %, срок — до конца квартала сдачи, платёж по формуле, без переплаты."""
    w = world['park']
    u = pick(w, 'A')
    b = w['b'][u['buildingId']]
    open_card(page, w, u)
    tab(page, 'installment')
    sl = page.get_by_test_id('buy-inst-dp')
    assert float(sl.get_attribute('data-min')) == 30
    enter(page, 'buy-inst-dp', 10)  # ниже минимума — поле возвращает 30 %
    assert val(page, 'buy-inst-dp') == 30
    y, qn = int(b['handover'][:4]), int(b['handover'][-1])
    today = time.localtime()
    exp_months = (y - today.tm_year) * 12 + qn * 3 - today.tm_mon
    assert int(page.get_by_test_id('buy-inst-months').get_attribute('data-max')) == exp_months
    q = api.post('/finance/quote', json={'programId': 'installment', 'price': first_price(u), 'dp': 0.3, 'term': exp_months}).json()
    assert digits(page.get_by_test_id('buy-inst-monthly').inner_text()) == q['monthly']
    expect(page.get_by_test_id('buy-inst-overpay')).to_contain_text('без переплаты')
    expect(page.get_by_test_id('buy-inst-handover')).to_contain_text('IV кв. 2027')
    shot(page, 'installment')


# ---------------------------------------------------------------- вкладки по стадиям

def test_tabs_park_a_four(page, world):
    w = world['park']
    open_card(page, w, pick(w, 'A'))
    assert page.get_by_test_id('buy').get_attribute('data-methods') == 'full,installment,tradein,mortgage'
    assert page.locator('[data-testid^=buy-tab-]').count() == 4
    expect(page.get_by_test_id('card-stage')).to_have_text('ДДУ · сдача IV кв. 2027')
    shot(page, 'tabs')


def test_tabs_park_d_presale_only_altyn_bcc(page, world):
    w = world['park']
    u = pick(w, 'D')
    assert w['b'][u['buildingId']]['salesStage'] == 'presale'
    open_card(page, w, u)
    tab(page, 'mortgage')
    ids = page.eval_on_selector_all('[data-testid=buy-program] option', 'els => els.map(e => e.textContent)')
    assert ids and all(t.startswith(('Алтын Банк', 'Банк ЦентрКредит')) for t in ids), ids
    assert not any('Фридом' in t or 'Отбасы' in t or 'Халык' in t or 'Forte' in t for t in ids)
    expect(page.get_by_test_id('card-stage')).to_contain_text('Pre-sales · сдача')


def test_aurora_ready_no_installment(page, world):
    w = world['aurora']
    u = pick(w)
    open_card(page, w, u)
    assert page.get_by_test_id('buy').get_attribute('data-methods') == 'full,tradein,mortgage'
    assert page.get_by_test_id('buy-tab-installment').count() == 0
    expect(page.get_by_test_id('card-stage')).to_have_text('Сдан')


# ---------------------------------------------------------------- калькулятор

def test_down_payment_not_below_min(page, world):
    w = world['park']
    open_card(page, w, pick(w, 'A'))
    tab(page, 'mortgage')
    page.select_option('[data-testid=buy-program]', 'bcc-super')
    sl = page.get_by_test_id('buy-dp')
    assert float(sl.get_attribute('data-min')) == 20
    enter(page, 'buy-dp', 5)
    assert val(page, 'buy-dp') == 20
    # без подтверждения дохода — минимум 30 %
    page.check('[data-testid=buy-income]')
    assert float(page.get_by_test_id('buy-dp').get_attribute('data-min')) == 30
    assert val(page, 'buy-dp') == 30


def test_typed_down_payment_and_term(page, world):
    """Взнос в % или в ₸, срок в месяцах или годах; связанные поля пересчитываются, вне границ — подсказка."""
    w = world['park']
    u = pick(w, 'A')
    open_card(page, w, u)
    tab(page, 'mortgage')
    page.select_option('[data-testid=buy-program]', 'bcc-super')
    assert page.locator('[data-testid=buy] input[type=range]').count() == 0
    markup = next(p for p in page.request.get(f'{SITE}/api/v1/finance').json()['programs'] if p['id'] == 'bcc-super').get('markup') or 0
    price = first_price(u) * 1e6 * (1 + markup)  # взнос считается от цены с наценкой программы
    want = round(price * 0.4 / 1e5) * 100_000
    page.get_by_test_id('buy-dp-sum').click()
    page.keyboard.type(str(want))
    assert digits(page.get_by_test_id('buy-dp-sum').input_value()) == want
    assert abs(val(page, 'buy-dp') - want / price * 100) < 0.02
    page.keyboard.press('Tab')
    assert digits(page.get_by_test_id('buy-dp-sum').input_value()) == want
    enter(page, 'buy-term-years', 5)
    assert val(page, 'buy-term') == 60
    page.get_by_test_id('buy-term').click()
    page.keyboard.type('900')
    expect(page.get_by_test_id('buy-term-hint-range')).to_contain_text('Допустимо')
    page.keyboard.press('Enter')
    expect(page.get_by_test_id('buy-term-hint-range')).not_to_contain_text('Допустимо')
    assert val(page, 'buy-term') == float(page.get_by_test_id('buy-term').get_attribute('data-max'))
    shot(page, 'typed-fields')


def test_term_changes_rate(page, world):
    w = world['park']
    open_card(page, w, pick(w, 'A'))
    tab(page, 'mortgage')
    page.select_option('[data-testid=buy-program]', 'altyn-onay')
    enter(page, 'buy-dp', 30)
    enter(page, 'buy-term', 24)
    r24, m24 = num(page.get_by_test_id('buy-rate').inner_text()), digits(page.get_by_test_id('buy-monthly').inner_text())
    enter(page, 'buy-term', 200)
    r200, m200 = num(page.get_by_test_id('buy-rate').inner_text()), digits(page.get_by_test_id('buy-monthly').inner_text())
    assert r24 != r200 and m24 != m200


def test_cascade_three_steps(page, world):
    w = world['park']
    open_card(page, w, pick(w, 'A'))
    tab(page, 'mortgage')
    page.select_option('[data-testid=buy-program]', 'ffb-cascade')
    enter(page, 'buy-term', 240)
    expect(page.get_by_test_id('buy-step')).to_have_count(3)
    rates = [num(t) for t in page.eval_on_selector_all('[data-testid=buy-step]', "els => els.map(e => e.textContent.match(/(\\d+,?\\d*) %/)[1])")]
    assert len(set(rates)) == 3
    page.get_by_test_id('buy-chart').scroll_into_view_if_needed()
    shot(page, 'cascade-steps')


def test_otbasy_conditions_collateral_and_markup(page, world):
    w = world['park']
    open_card(page, w, pick(w, 'A'))
    tab(page, 'mortgage')
    page.select_option('[data-testid=buy-program]', 'otbasy-50-50')
    expect(page.get_by_test_id('buy-collateral')).to_be_visible()      # ДДУ — дополнительный залог
    expect(page.get_by_test_id('buy-markup-badge')).to_have_count(0)    # 50/50 — без надбавки
    expect(page.get_by_test_id('buy-step')).to_have_count(2)
    page.fill('[data-testid=buy-op]', '3')
    expect(page.get_by_test_id('buy-op-error')).to_contain_text('оценочный показатель')
    page.select_option('[data-testid=buy-program]', 'altyn-onay')
    expect(page.get_by_test_id('buy-markup-badge')).to_contain_text('+5 %')
    expect(page.get_by_test_id('buy-disclaimer')).to_contain_text('10.12.2026')


def test_compare_sorted_by_monthly(page, world):
    w = world['park']
    open_card(page, w, pick(w, 'A'))
    tab(page, 'mortgage')
    page.click('[data-testid=buy-compare-toggle]')
    page.wait_for_selector('[data-testid=buy-compare-row]')
    rows = page.eval_on_selector_all('[data-testid=buy-compare-row]', 'els => els.map(e => [e.dataset.ok, e.dataset.monthly, e.dataset.program])')
    ok = [int(m) for o, m, _ in rows if o == '1']
    assert len(ok) >= 5 and ok == sorted(ok)
    flags = [o for o, _, _ in rows]
    assert flags == sorted(flags, reverse=True)   # доступные идут выше недоступных
    page.get_by_test_id('buy-compare').scroll_into_view_if_needed()
    shot(page, 'compare')


def test_compare_marks_unavailable_with_reason(page, world):
    w = world['park']
    open_card(page, w, pick(w, 'A'))
    tab(page, 'mortgage')
    page.select_option('[data-testid=buy-program]', 'halyk-partner')
    enter(page, 'buy-term', 220)    # длиннее, чем у Алтын, БЦК и других (до 180)
    page.click('[data-testid=buy-compare-toggle]')
    bad = page.locator('[data-testid=buy-compare-row][data-ok="0"]')
    assert bad.count() >= 2
    expect(bad.first.get_by_test_id('buy-compare-reason')).to_contain_text('срок больше')


# ---------------------------------------------------------------- фильтры

def test_filter_program_nauryz_only_quota(page, api, world):
    w = world['park']
    open_showcase(page, f"/?complex={w['c']['id']}")
    page.select_option('[data-testid=filter-program]', 'otbasy-nauryz')
    expect(page.get_by_test_id('results-count-value').first).not_to_have_text('0')
    n = int(page.get_by_test_id('results-count-value').first.inner_text())
    mine = [u for u in w['units'] if 'otbasy-nauryz' in u['financing']['programs']]
    assert n == len(mine) > 0
    assert all(u['quotas'] == ['nauryz-umay'] for u in mine)
    srv = api.get(f"/complexes/{w['c']['id']}/units", params={'category': 'apartment', 'status': 'free', 'program': 'otbasy-nauryz', 'limit': 1}).json()['total']
    assert srv == n
    # Ұмай проходит те же квартиры
    page.select_option('[data-testid=filter-program]', 'otbasy-umay')
    expect(page.get_by_test_id('results-count-value').first).to_have_text(str(n))
    shot(page, 'filter-nauryz')


def test_filter_installment_empty_on_ready_complex(page, world):
    w = world['aurora']
    open_showcase(page, f"/?complex={w['c']['id']}")
    assert int(page.get_by_test_id('results-count-value').first.inner_text()) > 0
    page.select_option('[data-testid=filter-method]', 'installment')
    expect(page.get_by_test_id('results-count-value').first).to_have_text('0')
    page.select_option('[data-testid=filter-method]', 'mortgage')
    assert int(page.get_by_test_id('results-count-value').first.inner_text()) > 0
    assert page.locator('[data-testid=filter-mortgage]').count() == 0    # старого фильтра ипотеки v1.3 нет


def test_stage_on_phase_labels_and_filter(page, world):
    w = world['park']
    open_showcase(page, f"/?complex={w['c']['id']}")
    page.wait_for_function("document.querySelectorAll('[data-testid=phase-label]').length === 5", timeout=30_000)
    subs = page.eval_on_selector_all('[data-testid=phase-label]', 'els => els.map(e => e.dataset.sub)')
    assert 'ДДУ · сдача IV кв. 2027' in subs and any(s.startswith('Pre-sales · сдача') for s in subs)
    expect(page.get_by_test_id('filter-phase-D-stage')).to_have_text('Pre-sales · II кв. 2029')
    expect(page.get_by_test_id('filter-phase-A-stage')).to_have_text('ДДУ · IV кв. 2027')


# ---------------------------------------------------------------- заявка

def test_lead_with_finance_visible_in_admin(page, api, world):
    w = world['park']
    u = pick(w, 'A')
    open_card(page, w, u)
    tab(page, 'mortgage')
    page.select_option('[data-testid=buy-program]', 'bcc-super')
    enter(page, 'buy-dp', 30)
    enter(page, 'buy-term', 120)
    monthly = digits(page.get_by_test_id('buy-monthly').inner_text())
    page.click('[data-testid=buy-mortgage-lead]')
    expect(page.get_by_test_id('lead-finance')).to_contain_text('Супер ипотека')
    name = f'Покупатель {time.time_ns()}'
    page.fill('[data-testid=lead-name]', name)
    page.fill('[data-testid=lead-phone]', '+77011234567')
    page.click('[data-testid=lead-submit]')
    page.wait_for_selector('[data-testid=lead-success]', timeout=15_000)
    h = {'Authorization': 'Bearer ' + token(api, ADMIN)}
    mine = [x for x in api.get('/leads', params={'complexId': w['c']['id']}, headers=h).json() if x['name'] == name]
    assert len(mine) == 1
    f = mine[0]['finance']
    assert (f['method'], f['programId'], f['term'], f['monthly']) == ('mortgage', 'bcc-super', 120, monthly)
    assert abs(f['dp'] - 0.3) < 1e-9
    login(page)
    section(page, 'Заявки')
    row = page.locator('tr', has_text=name)
    expect(row.get_by_test_id('lead-pay')).to_contain_text('Супер ипотека')
    expect(row.get_by_test_id('lead-pay')).to_contain_text('120 мес.')
    shot(page, 'admin-leads')


def test_tradein_lead_finance(page, api, world):
    w = world['park']
    open_card(page, w, pick(w, 'B'))
    tab(page, 'tradein')
    page.click('[data-testid=buy-tradein-lead]')
    expect(page.get_by_test_id('lead-finance')).to_have_attribute('data-method', 'tradein')
    name = f'Оценка {time.time_ns()}'
    page.fill('[data-testid=lead-name]', name)
    page.fill('[data-testid=lead-phone]', '+77011234568')
    page.click('[data-testid=lead-submit]')
    page.wait_for_selector('[data-testid=lead-success]', timeout=15_000)
    h = {'Authorization': 'Bearer ' + token(api, ADMIN)}
    mine = [x for x in api.get('/leads', params={'complexId': w['c']['id']}, headers=h).json() if x['name'] == name]
    assert mine and mine[0]['finance']['method'] == 'tradein'


# ---------------------------------------------------------------- админка

def test_admin_disable_program(page, api, world, catalog_restore):
    w = world['park']
    u = pick(w, 'A')
    assert 'halyk-partner' in u['financing']['programs']
    login(page)
    section(page, 'Ипотека')
    page.wait_for_selector('[data-testid=fin-program-row]')
    page.uncheck('[data-testid=fin-enabled-halyk-partner]')
    expect(page.get_by_test_id('fin-dirty')).to_be_visible()
    page.click('[data-testid=fin-save]')
    expect(page.get_by_text('Каталог сохранён')).to_be_visible()
    shot(page, 'admin-finance')
    assert 'halyk-partner' not in api.get(f"/units/{u['id']}").json()['financing']['programs']
    open_card(page, w, u)
    tab(page, 'mortgage')
    opts = page.eval_on_selector_all('[data-testid=buy-program] option', 'els => els.map(e => e.value)')
    assert 'halyk-partner' not in opts and 'bcc-super' in opts


def test_admin_change_rate_changes_calculation(page, api, world, catalog_restore):
    before = api.post('/finance/quote', json={'programId': 'bcc-super', 'price': 30, 'dp': 0.2, 'term': 35}).json()
    assert before['rate'] == 0.126
    login(page)
    section(page, 'Ипотека')
    page.click('[data-testid=fin-edit-bcc-super]')
    page.wait_for_selector('[data-testid=fin-grid]')
    cell = page.get_by_test_id('fin-cell-0-2-0')     # срок до 36 мес., взнос от 20 %
    assert cell.input_value() in ('12.6', '12,6')
    cell.fill('15')
    page.click('[data-testid=fin-program-apply]')
    page.click('[data-testid=fin-save]')
    expect(page.get_by_text('Каталог сохранён')).to_be_visible()
    after = api.post('/finance/quote', json={'programId': 'bcc-super', 'price': 30, 'dp': 0.2, 'term': 35}).json()
    assert after['rate'] == 0.15 and after['monthly'] > before['monthly']
    w = world['park']
    open_card(page, w, pick(w, 'A'))
    tab(page, 'mortgage')
    page.select_option('[data-testid=buy-program]', 'bcc-super')
    enter(page, 'buy-dp', 20)
    enter(page, 'buy-term', 35)
    expect(page.get_by_test_id('buy-rate')).to_have_text('15 %')


def test_admin_grid_error_422(page, api, world, catalog_restore):
    login(page)
    section(page, 'Ипотека')
    page.click('[data-testid=fin-edit-bcc-super]')
    page.wait_for_selector('[data-testid=fin-grid]')
    page.get_by_test_id('fin-dp-0-1').fill('10')      # столбцы 20, 10, 70: взнос перестал возрастать
    page.click('[data-testid=fin-program-apply]')
    page.click('[data-testid=fin-save]')
    err = page.get_by_test_id('fin-error')
    expect(err).to_be_visible()
    expect(err).to_contain_text('bcc-super')
    assert api.get('/finance').json() == catalog_restore     # сервер каталог не принял
    shot(page, 'admin-grid-error')


def test_admin_grid_add_remove_row_col_and_new_program(page, api, world, catalog_restore):
    login(page)
    section(page, 'Ипотека')
    page.click('[data-testid=fin-add-program]')
    page.fill('[data-testid=fin-id]', 'halyk-test')
    page.fill('[data-testid=fin-name]', 'Тестовая программа')
    page.select_option('[data-testid=fin-bank-select]', 'halyk')
    assert page.locator('[data-testid^=fin-cell-0-]').count() == 9           # 3 × 3
    page.click('[data-testid=fin-add-row-0]')
    page.click('[data-testid=fin-add-col-0]')
    assert page.locator('[data-testid^=fin-cell-0-]').count() == 16           # 4 × 4
    page.click('[data-testid=fin-del-row-0-0]')
    page.click('[data-testid=fin-del-col-0-0]')
    assert page.locator('[data-testid^=fin-cell-0-]').count() == 9
    page.click('[data-testid=fin-program-apply]')
    page.click('[data-testid=fin-save]')
    expect(page.get_by_text('Каталог сохранён')).to_be_visible()
    p = next(x for x in api.get('/finance').json()['programs'] if x['id'] == 'halyk-test')
    assert p['bank'] == 'halyk' and len(p['grids'][0]['terms']) == 3 and len(p['grids'][0]['dp']) == 3
    # удаление
    page.click('[data-testid=fin-delete-halyk-test]')
    page.get_by_role('button', name='Удалить', exact=True).click()
    page.click('[data-testid=fin-save]')
    expect(page.locator('[data-testid=fin-program-row][data-program=halyk-test]')).to_have_count(0)
    page.wait_for_function("document.querySelector('[data-testid=fin-dirty]') === null")
    assert all(x['id'] != 'halyk-test' for x in api.get('/finance').json()['programs'])


def test_admin_building_stage_ready_removes_installment(page, api, world):
    w = world['park']
    u = pick(w, 'A')
    b = w['b'][u['buildingId']]
    h = {'Authorization': 'Bearer ' + token(api, ADMIN)}
    login(page)
    page.get_by_label('Текущий ЖК').select_option(w['c']['id'])
    section(page, 'Корпуса')
    page.get_by_role('button', name=f"Изменить {b['name']}").click()
    page.get_by_test_id('building-stage').select_option('ready')
    page.get_by_test_id('building-ho-year').select_option('')
    page.get_by_test_id('building-ho-q').select_option('')
    page.get_by_role('button', name='Сохранить').click()
    expect(page.get_by_text('Корпус сохранён')).to_be_visible()
    try:
        cur = api.get(f"/complexes/{w['c']['id']}").json()['buildings']
        nb = next(x for x in cur if x['id'] == b['id'])
        assert nb['salesStage'] == 'ready' and nb['handover'] is None
        assert 'installment' not in api.get(f"/units/{u['id']}").json()['financing']['methods']
        open_card(page, w, u)
        assert page.get_by_test_id('buy-tab-installment').count() == 0
    finally:
        body = {k: v for k, v in b.items() if k not in ('id', 'complexId')}
        r = api.put(f"/buildings/{b['id']}", json=body, headers=h)
        assert r.status_code == 200, r.text
    assert 'installment' in api.get(f"/units/{u['id']}").json()['financing']['methods']


def test_admin_complex_programs_selected(page, api, world):
    w = world['park']
    cid = w['c']['id']
    u = pick(w, 'A')
    h = {'Authorization': 'Bearer ' + token(api, ADMIN)}
    login(page)
    section(page, 'ЖК')
    page.click(f'[data-testid=complex-programs-{cid}]')
    page.click('[data-testid=complex-programs-some]')
    page.check('[data-testid=complex-program-bcc-super]')
    page.check('[data-testid=complex-program-forte-standard]')
    page.click('[data-testid=complex-programs-save]')
    expect(page.get_by_text('Программы ЖК сохранены')).to_be_visible()
    try:
        assert api.get(f'/complexes/{cid}').json()['finance']['programs'] == ['bcc-super', 'forte-standard']
        assert api.get(f"/units/{u['id']}").json()['financing']['programs'] == ['bcc-super', 'forte-standard']
        open_card(page, w, u)
        tab(page, 'mortgage')
        opts = page.eval_on_selector_all('[data-testid=buy-program] option', 'els => els.map(e => e.value)')
        assert opts == ['bcc-super', 'forte-standard']
    finally:
        d = w['c']
        r = api.put(f'/complexes/{cid}', json={'name': d['name'], 'district': d.get('district'), 'geo': d.get('geo'), 'finance': d.get('finance')}, headers=h)
        assert r.status_code == 200, r.text
    assert len(api.get(f"/units/{u['id']}").json()['financing']['programs']) >= 10


def test_admin_unit_quota(page, api, world):
    w = world['park']
    cid = w['c']['id']
    h = {'Authorization': 'Bearer ' + token(api, ADMIN)}
    # заём при взносе 10 % не больше 36 млн ₸ — цена до 40 млн ₸; в таблице берём те же фильтры
    first = api.get(f'/complexes/{cid}/units', params={'limit': 50, 'category': 'apartment', 'status': 'free', 'priceMax': 38}).json()['items']
    # после обновления цен все дешёвые квартиры уже с квотой — снимаем её у одной и ставим обратно через админку
    u = next(x for x in first if x['quotas'] == ['nauryz-umay'])
    api.put(f"/units/{u['id']}", json={'quotas': []}, headers=h).raise_for_status()
    u['quotas'] = []
    login(page)
    page.get_by_label('Текущий ЖК').select_option(cid)
    section(page, 'Квартиры')
    page.get_by_label('Категория').select_option('apartment')
    page.get_by_label('Цена, млн ₸: до').fill('38')
    row = page.locator(f'tr[data-unit="{u["number"]}"]')
    expect(row).to_be_visible()
    row.get_by_role('button', name=f'Изменить {u["label"]}').click()
    edit = page.get_by_role('row', name=f'Правка {u["label"]}')
    edit.get_by_test_id('quota-nauryz-umay').check()
    edit.get_by_role('button', name='Сохранить').click()
    expect(page.get_by_text('Сохранено')).to_be_visible()
    try:
        got = api.get(f"/units/{u['id']}").json()
        assert got['quotas'] == ['nauryz-umay']
        assert {'otbasy-nauryz', 'otbasy-umay'} <= set(got['financing']['programs'])
        expect(page.locator(f'tr[data-unit="{u["number"]}"]').get_by_test_id('unit-quota')).to_be_visible()
    finally:
        api.put(f"/units/{u['id']}", json={'quotas': ['nauryz-umay']}, headers=h)
    assert api.get(f"/units/{u['id']}").json()['quotas'] == ['nauryz-umay']


def test_editor_has_no_mortgage_section(page):
    login(page, EDITOR)
    nav = page.get_by_role('navigation', name='Разделы')
    expect(nav.get_by_role('link', name='Квартиры', exact=True)).to_be_visible()
    assert nav.get_by_role('link', name='Ипотека', exact=True).count() == 0
    page.goto(WEB + '/admin/finance')
    expect(page.get_by_test_id('who')).to_be_visible()
    assert page.locator('[data-testid=fin-program-row]').count() == 0
    assert '/admin/finance' not in page.url


def test_admin_mortgage_visible_for_admin_and_screenshot(page):
    login(page)
    section(page, 'Ипотека')
    page.wait_for_selector('[data-testid=fin-program-row]')
    assert page.locator('[data-testid=fin-program-row]').count() == 14
    page.click('[data-testid=fin-edit-bcc-super]')
    page.wait_for_selector('[data-testid=fin-grid]')
    page.get_by_test_id('fin-grid').first.scroll_into_view_if_needed()
    shot(page, 'admin-grid-editor')


# ---------------------------------------------------------------- мобильная раскладка

@pytest.mark.parametrize('dev', ['iphone13'])
def test_mobile_buy_block_accordion(browser, world, dev):
    w = world['park']
    u = pick(w, 'A')
    ctx = browser.new_context(locale='ru-RU', **DEVICES[dev])
    page = ctx.new_page()
    page.errors = []
    page.on('pageerror', lambda e: page.errors.append('uncaught: ' + str(e)[:300]))
    try:
        open_showcase(page, f"/?complex={w['c']['id']}&unit={u['id']}", wait=False)
        page.wait_for_selector('[data-testid=card-screen]', timeout=OPEN_TIMEOUT)
        buy = page.get_by_test_id('buy')
        assert buy.get_attribute('data-open') == '0'                # на телефоне свёрнут
        page.get_by_test_id('buy-toggle').scroll_into_view_if_needed()
        page.click('[data-testid=buy-toggle]')
        expect(page.get_by_test_id('buy-tabs')).to_be_visible()
        tab(page, 'mortgage')
        for tid in ('buy-dp', 'buy-dp-sum', 'buy-term', 'buy-term-years'):   # поля удобны пальцем, число видно целиком
            f = page.get_by_test_id(tid)
            box = f.bounding_box()
            assert box['height'] >= 40 and box['width'] >= 80, (tid, box)
            assert f.evaluate('e => e.scrollWidth <= e.clientWidth'), tid
        assert page.get_by_test_id('buy-program').bounding_box()['height'] >= 40
        page.get_by_test_id('buy').scroll_into_view_if_needed()
        SHOTS10.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(SHOTS10 / 'web-mobile-buy.png'))
        # ни одного горизонтального переполнения
        assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1')
        page.click('[data-testid=buy-toggle]')
        expect(page.get_by_test_id('buy-tabs')).to_have_count(0)
        assert real_errors(page.errors) == []
    finally:
        ctx.close()


# ---------------------------------------------------------------- дальность обзора района

def test_district_far_view_neighbors_in_frame_and_before_fog(page, world):
    """На максимальной дальности камеры соседние ЖК района в кадре и ближе, чем конец тумана."""
    w = world['park']
    open_showcase(page, f"/?complex={w['c']['id']}")
    page.wait_for_function("typeof window.__cam === 'function' && window.__showcase.getState().neighbors.length > 0", timeout=60_000)
    info = page.evaluate('window.__cam()')
    assert info['maxDistance'] >= 2.5 * info['radius']
    assert info['fogFar'] >= 3 * info['radius'] and info['fogNear'] > 2 * info['radius']
    assert info['far'] > info['fogFar']
    # камера — на максимальной дальности (направление прежнее), цель — центр района
    res = page.evaluate("""() => {
      const i = window.__cam(); const d = i.maxDistance * 0.999;
      const dir = [i.pos[0]-i.target[0], i.pos[1]-i.target[1], i.pos[2]-i.target[2]]; const n = Math.hypot(...dir);
      window.__showcase.getState().flyTo([i.cx + dir[0]/n*d, dir[1]/n*d, i.cz + dir[2]/n*d], [i.cx, 0, i.cz]);
      return d; }""")
    page.wait_for_timeout(4000)
    info = page.evaluate('window.__cam()')
    far_pt = max(((n['buildings'][0]['x'] - info['cx']) ** 2 + (n['buildings'][0]['z'] - info['cz']) ** 2) ** .5 for n in page.evaluate('window.__showcase.getState().neighbors'))
    dist = sum((a - b) ** 2 for a, b in zip(info['pos'], info['target'])) ** .5
    assert dist + far_pt < info['fogFar']
    SHOTS10.mkdir(parents=True, exist_ok=True)
    page.screenshot(path=str(SHOTS10 / 'web-district-far.png'))

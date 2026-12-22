"""Эталонный расчёт ипотеки по contract/finance-programs.json.

Бэкенды и фронтенды повторяют эти правила; contract/finance-fixtures.json
хранит контрольные значения, сверенные с калькулятором отдела продаж.

quote(program, price, dp, term, **opts) -> dict
  price — цена квартиры без надбавки, ₸; dp — доля первоначального взноса
  (от цены с надбавкой); term — срок, месяцев.
  opts: income='confirmed'|'unconfirmed', object='ddu'|'ready' (стадия объекта
  для сеток, где она важна), variant='standard'|..., op (оценочный показатель
  Отбасы), social (Наурыз, льготная категория), deposit (Көркем, срок депозита).
"""
from __future__ import annotations

import json
import math
import pathlib

ROOT = pathlib.Path(__file__).resolve().parents[1]
EPS = 1e-9


def rnd(x):
    """Округление денег до тенге: половина — вверх (как Math.round в JS и ROUND в Excel для положительных)."""
    return int(math.floor(x + 0.5))


def load(path=None):
    return json.loads(pathlib.Path(path or ROOT / 'finance-programs.json').read_text(encoding='utf8'))


def annuity(loan, rate, n):
    """Ежемесячный аннуитетный платёж, как ROUND(PMT) в калькуляторе."""
    if n <= 0:
        return 0
    if rate <= 0:
        return rnd(loan / n)
    i = rate / 12
    k = (1 + i) ** n
    return rnd(loan * i * k / (k - 1))


def balloon_annuity(principal, balloon, rate, n):
    """Платёж, после которого остаётся balloon (его гасит депозит-заклад)."""
    i = rate / 12
    k = (1 + i) ** n
    return (principal * k - balloon) * i / (k - 1)


def cell(grid, dp, term):
    """Ставка из сетки: строка — первый срок terms >= term, столбец — последний dp <= взноса."""
    row = next((r for r, t in enumerate(grid['terms']) if term <= t), None)
    cols = [c for c, d in enumerate(grid['dp']) if dp + EPS >= d]
    if row is None or not cols:
        return None
    return grid['rates'][row][cols[-1]]


def pick_grid(p, income='confirmed', object=None, variant='standard'):
    cands = [g for g in p['grids'] if g.get('income', 'confirmed') == income
             and g.get('variant', 'standard') == variant]
    if object:
        cands = [g for g in cands if g.get('object', object) == object] or cands
    return cands[0] if cands else None


def _base(p, price, dp):
    full = price * (1 + p.get('markup', 0))
    down = full * dp
    return full, down, full - down


def dp_min_for(p, income='confirmed', finish=None):
    """Минимальный взнос: по доходу (dpMinUnconfirmed) и по отделке (dpMinByFinish, v1.10 — Наурыз: чистовая 10 %, иначе 20 %)."""
    d = p.get('dpMinUnconfirmed' if income == 'unconfirmed' else 'dpMin', p.get('dpMin', 0))
    if finish and p.get('dpMinByFinish') and finish in p['dpMinByFinish']:
        d = max(d, p['dpMinByFinish'][finish]) if income == 'unconfirmed' else p['dpMinByFinish'][finish]
    return d


def quote(p, price, dp, term, income='confirmed', object='ddu', variant='standard',
          op=5.0, social=False, deposit=None, finish=None):
    kind = p['kind']
    res = {'program': p['id'], 'errors': []}
    err = res['errors']
    if kind == 'todo':
        err.append('условия не заданы')
        return res
    dp_min = dp_min_for(p, income, finish)
    if dp + EPS < dp_min:
        err.append(f'взнос меньше {rnd(dp_min * 100)} %')
    if p.get('dpMax') is not None and dp > p['dpMax'] + EPS:
        err.append(f'взнос больше {rnd(p["dpMax"] * 100)} %')
    tmax = p.get('termMaxUnconfirmed' if income == 'unconfirmed' else 'termMax', p.get('termMax'))
    if tmax and term > tmax:
        err.append(f'срок больше {tmax} мес.')
    full, down, loan = _base(p, price, dp)
    res.update(priceFull=rnd(full), down=rnd(down), loan=rnd(loan))
    lmax = p.get('loanMaxReady') if object == 'ready' and p.get('loanMaxReady') else p.get('loanMax')
    if lmax and loan > lmax:
        err.append(f'заём больше {lmax:,} ₸'.replace(',', ' '))
    if p.get('loanMin') and loan < p['loanMin']:
        err.append(f'заём меньше {p["loanMin"]:,} ₸'.replace(',', ' '))

    if kind == 'grid':
        g = pick_grid(p, income, object, variant)
        rate = cell(g, dp, term) if g else None
        if rate is None:
            err.append('нет ставки для такого взноса и срока')
            return res
        m = annuity(loan, rate, term)
        res.update(rate=rate, monthly=m, overpay=m * term - rnd(loan), grid=g['label'])
    elif kind == 'cascade':
        c = next((c for c in p['cascades'] if c['object'] == object), p['cascades'][0])
        col = max(i for i, d in enumerate(c['dp']) if dp + EPS >= d) if dp + EPS >= c['dp'][0] else None
        if col is None:
            return res
        rates = [r[col] for r in c['rates']]
        base = rates[-1]
        a = loan * (base / 12) * (1 + base / 12) ** term / ((1 + base / 12) ** term - 1)
        bal, pays = loan, []
        for k in range(1, term + 1):
            prin = a - bal * base / 12
            r = next((rt for lim, rt in zip(c['periods'], rates) if k <= lim), rates[-1])
            pays.append(prin + bal * r / 12)
            bal -= prin
        steps = []
        lo = 1
        for lim, r in zip(c['periods'], rates):
            hi = min(lim, term)
            if hi >= lo:
                seg = pays[lo - 1:hi]
                steps.append({'from': lo, 'to': hi, 'rate': r, 'monthly': rnd(sum(seg) / len(seg))})
            lo = lim + 1
        res.update(rate=rates[0], steps=steps, monthly=steps[0]['monthly'],
                   overpay=rnd(sum(pays) - loan))
    elif kind == 'deposit':  # Алтын ұя: заём на полную цену, половина — на депозите-закладе
        share = p['depositShare']
        dep = full * share
        m = balloon_annuity(full, dep, p['rate'], term)
        res.update(rate=p['rate'], loan=rnd(full), down=0, deposit=rnd(dep), monthly=rnd(m),
                   overpay=rnd(m * term - (full - dep)))
        res['errors'] = [e for e in err if not e.startswith('взнос')]
    elif kind == 'savings':  # Көркем
        st = next((s for s in p['steps'] if s['deposit'] == (deposit or 96)), None)
        if st is None:
            err.append('нет такого срока депозита')
            return res
        m1 = annuity(full, st['rate'], 240)
        after_loan = full / 2
        m2 = annuity(after_loan, st['after'], st['afterMonths'])
        res.update(rate=st['rate'], monthly=m1, steps=[
            {'from': 1, 'to': st['deposit'], 'rate': st['rate'], 'monthly': m1,
             'note': f'копите на депозите до {rnd(p["depositTarget"] * 100)} %'},
            {'from': st['deposit'] + 1, 'to': st['deposit'] + st['afterMonths'], 'rate': st['after'], 'monthly': m2}],
            overpay=rnd(m1 * st['deposit'] + m2 * st['afterMonths'] + full * dp - full))
    elif kind == 'otbasy':
        if op + EPS < p.get('opMin', 0):
            err.append(f'оценочный показатель меньше {p["opMin"]}')
        ok = [x for x in p['bridgeRateByOP'] if op + EPS >= x['op']]
        r1 = ok[-1]['rate'] if ok else p['bridgeRateByOP'][0]['rate']
        hy = p['housingYears']
        r2 = next(x['rate'] for x in p['housingRateByTerm'] if x['years'] >= hy)
        pct = HOUSING_PCT.get(hy)
        if pct is None:
            err.append(f'нет взноса по жилищному займу на {hy} лет')
            return res
        # как в калькуляторе: 30/70 считается от цены с надбавкой плюс 20 %, 50/50 — от цены
        base = full * 1.2 if p['id'] == 'otbasy-30-70' else full
        m1 = base * r1 / 12
        m2 = base * pct
        by = p['bridgeYears']
        res.update(rate=r1, monthly=rnd(m1), steps=[
            {'from': 1, 'to': by * 12, 'rate': r1, 'monthly': rnd(m1), 'note': 'промежуточный заём, только вознаграждение'},
            {'from': by * 12 + 1, 'to': (by + hy) * 12, 'rate': r2, 'monthly': rnd(m2), 'note': 'жилищный заём'}],
            overpay=rnd(m1 * by * 12 + m2 * hy * 12 - loan / 2))
    elif kind == 'nauryz':
        r1 = p['rates']['social' if social else 'other']
        lmax = p['loanMaxByCity'].get(opts_city(p), p['loanMaxByCity']['*'])
        if loan > lmax:
            err.append(f'заём больше {lmax:,} ₸'.replace(',', ' '))
        m = annuity(loan, r1, term)
        res.update(rate=r1, monthly=m, overpay=m * term - rnd(loan),
                   note='первые 8 лет — предварительный заём, затем жилищный от 3,5 %; платёж упрощённо по ставке предзайма')
    return res


def opts_city(p):
    return 'Алматы'


CITY = 'Алматы'  # все ЖК витрины — в Алматы; у ЖК пока нет поля «город»


def loan_limit(p, object='ddu'):
    if object == 'ready' and p.get('loanMaxReady'):
        return p['loanMaxReady']
    if p.get('loanMaxByCity'):
        return p['loanMaxByCity'].get(CITY, p['loanMaxByCity'].get('*'))
    return p.get('loanMax')


def default_finish(unit, building):
    """Отделка, в которой продаётся объект по умолчанию (Unit.price): finishes.unit_finish или первая отделка корпуса; не квартира — None."""
    if unit['category'] != 'apartment':
        return None
    import finishes as FIN
    return FIN.unit_finish(building, unit['floor'], unit['idx']) or (FIN.offered(building) or [None])[0]


def eligible(p, unit, building, complex):
    """Проходит ли объект по программе (правило контракта 1.9, Unit.financing.programs).
    unit.price — в млн ₸. Порядок проверок любой; все должны выполниться."""
    stage = building.get('salesStage') or 'ddu'
    fin = complex.get('finance') or {}
    if p['kind'] == 'todo' or p.get('enabled') is False:
        return False
    if stage not in p['stages']:
        return False
    if unit['category'] != p.get('category', 'apartment'):
        return False
    if p.get('quota') and p['quota'] not in (unit.get('quotas') or []):
        return False
    if fin.get('programs') is not None and p['id'] not in fin['programs']:
        return False
    full = unit['price'] * 1e6 * (1 + p.get('markup', 0))
    dmin = dp_min_for(p, 'confirmed', default_finish(unit, building))
    loan = full * (1 - dmin)   # заём при минимальном взносе (в отделке объекта по умолчанию)
    lmax = loan_limit(p, 'ready' if stage == 'ready' else 'ddu')
    if lmax and loan > lmax + 0.5:
        return False
    if p.get('loanMin'):
        top = full * (1 - p.get('dpMax', p.get('dpMin', 0)))  # самый маленький заём при допустимом взносе
        if full * (1 - dmin) < p['loanMin'] - 0.5 and top < p['loanMin'] - 0.5:
            return False
    if p.get('priceMax') and full > p['priceMax'] + 0.5:
        return False
    return True


def financing(catalog, unit, building, complex):
    """Unit.financing: {programs: [id], methods: [full|installment|tradein|mortgage]} — порядок программ как в каталоге."""
    stage = building.get('salesStage') or 'ddu'
    pay = catalog['payment']
    progs = [p['id'] for p in catalog['programs'] if eligible(p, unit, building, complex)]
    methods = ['full']
    if stage in pay['installment']['stages']:
        methods.append('installment')
    if unit['category'] in pay['tradein']['categories']:
        methods.append('tradein')
    if progs:
        methods.append('mortgage')
    return {'programs': progs, 'methods': methods}


def installment(catalog, price_mln, dp, months):
    """Рассрочка: взнос dp от цены, остаток равными платежами months месяцев, без переплаты."""
    c = catalog['payment']['installment']
    full = price_mln * 1e6 * (1 + c.get('markup', 0))
    err = []
    if dp + EPS < c['dpMin']:
        err.append(f'взнос меньше {rnd(c["dpMin"] * 100)} %')
    months = max(int(months), c['minMonths'])
    down = rnd(full * dp)
    return {'down': down, 'months': months, 'monthly': rnd((full - down) / months), 'overpay': 0, 'errors': err}


def handover_months(handover, today):
    """Месяцев до сдачи: handover 'YYYY-Qn' — до конца квартала; today — datetime.date."""
    y, q = int(handover[:4]), int(handover[-1])
    end_month = q * 3
    return (y - today.year) * 12 + end_month - today.month


def assign_sales(complexes, seed=7):
    """Стадии продаж и квоты для сида витрины (детерминированно).
    Аврора — сдана. Arena: первые очереди — ДДУ, последние две — pre-sales; сдача по очередям с шагом 2 квартала.
    Квота «Наурыз / Ұмай»: в каждой очереди 10 % самых недорогих квартир, у которых заём при взносе 10 % не больше 36 млн ₸."""
    for c in complexes:
        phases = sorted({b.get('phase') for b in c['buildings'] if b.get('phase')})
        ready = not phases
        for b in c['buildings']:
            if ready:
                b['salesStage'], b['handover'] = 'ready', None
                continue
            i = phases.index(b['phase'])
            b['salesStage'] = 'presale' if i >= len(phases) - 2 else 'ddu'
            q = 4 + 2 * i            # 2027-Q4, 2028-Q2, …
            b['handover'] = f'{2027 + (q - 1) // 4}-Q{(q - 1) % 4 + 1}'
        bph = {b['id']: b.get('phase') for b in c['buildings']}
        by = {}
        for u in c['units']:
            u['quotas'] = []
            if u['category'] == 'apartment':
                by.setdefault(bph.get(u['buildingId']), []).append(u)
        for ph, us in by.items():
            ok = sorted((u for u in us if u['price'] * 0.9 <= 36), key=lambda u: (u['price'], u['id']))
            for u in ok[:max(1, rnd(len(us) * 0.1))] if ok else []:
                u['quotas'] = ['nauryz-umay']
    return complexes


# Ежемесячный взнос по жилищному займу Отбасы, % от договорной суммы (лист «50-50», строка 16)
HOUSING_PCT = {6: 0.0081, 7: 0.007, 8: 0.0062, 9: 0.0056, 10: 0.0051, 11: 0.0046, 12: 0.0043,
               14: 0.0038, 16: 0.0034, 18: 0.0031, 21: 0.0028, 23: 0.0026, 25: 0.0025}


def annotate_project(proj, catalog=None, with_financing=True):
    """Сид (ComplexExport): стадии, сроки сдачи, квоты (assign_sales) и вычисленное Unit.financing
    (with_financing=False — без него: импорт всё равно вычисляет поле, а файл витрины меньше)."""
    catalog = catalog or load()
    assign_sales(proj['complexes'])
    for c in proj['complexes']:
        c.setdefault('finance', None)
        bs = {b['id']: b for b in c['buildings']}
        for u in c['units']:
            if with_financing:
                u['financing'] = financing(catalog, u, bs[u['buildingId']], c)
            else:
                u.pop('financing', None)
    return proj


def validate_catalog(cat):
    """Проверки PUT /finance сверх JSON-схемы (нарушение — 422). Бросает ValueError с причиной."""
    def need(ok, msg):
        if not ok:
            raise ValueError(msg)
    banks = [b['id'] for b in cat['banks']]
    need(len(set(banks)) == len(banks), 'повторяется id банка')
    ids = [p['id'] for p in cat['programs']]
    need(len(set(ids)) == len(ids), 'повторяется id программы')
    need('installment' not in ids, 'id installment занят рассрочкой')
    quotas = {q['id'] for q in cat['quotas']}
    inc = lambda xs: all(a < b for a, b in zip(xs, xs[1:]))
    for p in cat['programs']:
        need(p['bank'] in banks, f"{p['id']}: нет банка {p['bank']}")
        need(not p.get('quota') or p['quota'] in quotas, f"{p['id']}: нет квоты {p.get('quota')}")
        for g in p.get('grids') or []:
            need(inc(g['dp']) and inc(g['terms']), f"{p['id']}: dp и terms сетки должны возрастать")
            need(len(g['rates']) == len(g['terms']) and all(len(r) == len(g['dp']) for r in g['rates']),
                 f"{p['id']}: размер rates не совпадает с terms × dp")
        if p['kind'] == 'grid':
            need(bool(p.get('grids')), f"{p['id']}: у grid нет сеток")
        for c in p.get('cascades') or []:
            need(inc(c['periods']) and (not p.get('termMax') or c['periods'][-1] >= p['termMax']),
                 f"{p['id']}: periods должны возрастать и покрывать termMax")
            need(len(c['rates']) == len(c['periods']) and all(len(r) == len(c['dp']) for r in c['rates']),
                 f"{p['id']}: размер rates каскада")
    return True

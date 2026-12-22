"""Переносит условия ипотечных программ из рабочего калькулятора отдела продаж
(Калькулятор_*.xlsx) в contract/finance-programs.json.

Запуск:  python3 contract/tools/finance_import.py <путь к xlsx> [выходной json]

Из файла берутся только сетки ставок и параметры, которые нельзя прочитать
однозначно из текста (адреса ячеек ниже). Текстовые условия (возраст,
комиссии, досрочное погашение) записаны здесь же, по листам файла.
Ставки в json — доли (0.165 = 16,5 %), сроки — месяцы, суммы — тенге.
"""
from __future__ import annotations

import json
import pathlib
import sys

import openpyxl
from openpyxl.utils import column_index_from_string as col_idx

ROOT = pathlib.Path(__file__).resolve().parents[1]


def num(v, unit):
    """unit: 'pct' — число в процентах (16.5), 'frac' — доля (0.165), 'auto' — >1 считаем процентами."""
    if v is None or v == '-' or v == '':
        return None
    if isinstance(v, str):
        v = float(v.replace('%', '').replace(',', '.').strip())
    v = float(v)
    if unit == 'pct' or (unit == 'auto' and v > 1):
        v = v / 100
    return round(v, 6)


def grid(ws, rows, cols, unit):
    """rows: номера строк, cols: буквы столбцов -> матрица [строка][столбец]."""
    return [[num(ws[f'{c}{r}'].value, unit) for c in cols] for r in rows]


def g(label, dp, terms, rates, **kw):
    """Сетка: dp — нижние границы взноса по столбцам, terms — верхние границы срока по строкам."""
    assert len(rates) == len(terms) and all(len(r) == len(dp) for r in rates), label
    return {'label': label, 'dp': dp, 'terms': terms, 'rates': rates, **kw}


T7 = [12, 24, 36, 60, 120, 180, 240]


def build(path):
    wb = openpyxl.load_workbook(path, data_only=True)
    P = []

    # ---------- Алтын Банк ----------
    ws = wb['Алтын Банк - Онай']
    on_dp = [0.0, 0.2, 0.3, 0.4, 0.5, 0.6]
    onay_grids = [
        g('Оңай (стандарт)', on_dp, T7, grid(ws, range(24, 31), 'BCDEFG', 'pct'), variant='standard', income='confirmed', note='взнос 0 % — только с дополнительным залогом'),
        g('Оңай (стандарт), без подтверждения дохода', [0.4], T7, grid(ws, range(24, 31), 'H', 'pct'), variant='standard', income='unconfirmed'),
    ]
    P.append({
        'id': 'altyn-onay', 'bank': 'altyn', 'name': 'Оңай', 'kind': 'grid',
        'stages': ['presale', 'ddu', 'ready'], 'markup': 0.05,
        'dpMin': 0.2, 'dpMinUnconfirmed': 0.4, 'termMax': 240, 'termMaxUnconfirmed': 180,
        'loanMin': 1_000_000, 'loanMax': 175_000_000, 'loanMaxUnconfirmed': 100_000_000,
        'age': [21, 65], 'fees': {'review': 0, 'issue': 0},
        'early': '25 000 ₸ в первые 12 месяцев, затем бесплатно; частичное — не меньше трёх платежей',
        'extra': ['Взнос от 20 % при пенсионных отчислениях за 6 месяцев, от 40 % без них',
                  'Без взноса — только с дополнительным залогом',
                  'Залогодатель и созаёмщики (до двух) — любые третьи лица',
                  'Оценка 12–15 тыс. ₸, регистрация залога 3 тыс. ₸, нотариальное согласие 5 тыс. ₸'],
        'grids': onay_grids, 'source': 'Алтын Банк - Онай',
    })

    ws = wb['Алтын Ұя']
    P.append({
        'id': 'altyn-uya', 'bank': 'altyn', 'name': 'Накопительная ипотека «Алтын ұя»', 'kind': 'deposit',
        'stages': ['presale', 'ddu', 'ready'], 'markup': 0.05,
        'rate': num(ws['B3'].value, 'frac'), 'apr': num(ws['B4'].value, 'frac'),
        'depositShare': num(ws['B5'].value, 'frac'), 'termMax': 180, 'loanMax': 175_000_000,
        'extra': ['Половина стоимости размещается на депозите-закладе, заём — на полную стоимость',
                  'Ставка фиксирована на весь срок', 'Без ожидания 6 месяцев', 'Без дополнительного залога'],
        'source': 'Алтын Ұя',
    })

    ws = wb['БИЗНЕС ИПОТЕКА (Алтын банк)']
    P.append({
        'id': 'altyn-business', 'bank': 'altyn', 'name': 'Бизнес ипотека', 'kind': 'grid',
        'category': 'commercial', 'stages': ['presale', 'ddu', 'ready'], 'markup': 0.05,
        'dpMin': 0.5, 'termMax': 120, 'loanMax': 200_000_000, 'priceMax': 400_000_000, 'age': [21, 65],
        'extra': ['Для ИП, работающих не менее 12 месяцев (упрощёнка или патент)',
                  'Офисы без дополнительного залога на этапе строительства',
                  'Доход — выписки БВУ (до 5) или Kaspi Pay', 'Граждане РК; вид на жительство — нельзя'],
        'grids': [g('Бизнес ипотека', [0.5, 0.6, 0.7], [12, 24, 36, 60, 120],
                    grid(ws, range(21, 26), 'DFG', 'pct'), variant='standard', income='confirmed')],
        'source': 'БИЗНЕС ИПОТЕКА (Алтын банк)',
    })

    # ---------- БЦК ----------
    ws = wb['БЦК - Super  ипотека']
    ddu = grid(ws, range(24, 30), 'BCDEF', 'frac')
    ready = grid(ws, range(24, 28), 'JKLM', 'frac')
    ready[3][2] = 0.185  # в файле 18.5 вместо 0.185
    P.append({
        'id': 'bcc-super', 'bank': 'bcc', 'name': 'Супер ипотека', 'kind': 'grid',
        'stages': ['presale', 'ddu', 'ready'], 'markup': 0.05,
        'dpMin': 0.2, 'dpMinUnconfirmed': 0.3, 'termMax': 180, 'termMaxUnconfirmed': 120,
        'priceMaxDp20': {'Астана': 50_000_000, 'Алматы': 50_000_000, 'Шымкент': 45_000_000, 'Караганда': 45_000_000,
                         'Актау': 45_000_000, 'Атырау': 45_000_000, 'Актобе': 45_000_000,
                         'Усть-Каменогорск': 45_000_000, '*': 30_000_000},
        'age': [21, 68], 'fees': {'review': 0, 'issue': 0},
        'early': '1 % от суммы в первые 12 месяцев, затем бесплатно',
        'extra': ['При взносе от 30 % ограничений по стоимости жилья нет',
                  'С косвенным подтверждением дохода (взнос от 30 %) — до 120 месяцев',
                  'Созаёмщики — любые третьи лица, не более двух', 'Вид на жительство — нельзя'],
        'grids': [
            g('ДДУ/КЖК, с подтверждением дохода', [0.2, 0.5, 0.7], [12, 24, 36, 60, 120, 180],
              [r[:3] for r in ddu], object='ddu', income='confirmed', variant='standard'),
            g('ДДУ/КЖК, без подтверждения дохода', [0.3, 0.5], [12, 24, 36, 60, 120, 180],
              [r[3:] for r in ddu], object='ddu', income='unconfirmed', variant='standard'),
            g('Сдан (АВВЭ), с подтверждением дохода', [0.2, 0.5, 0.7], [12, 24, 36, 180],
              [r[:3] for r in ready], object='ready', income='confirmed', variant='standard',
              note='при взносе от 70 % — не дольше 120 месяцев'),
            g('Сдан (АВВЭ), без подтверждения дохода', [0.5], [12, 24, 36, 180],
              [r[3:] for r in ready], object='ready', income='unconfirmed', variant='standard'),
        ],
        'source': 'БЦК - Super  ипотека',
    })
    P.append({
        'id': 'bcc-leasing', 'bank': 'bcc', 'name': 'Лизинг коммерческой недвижимости', 'kind': 'grid',
        'category': 'commercial', 'stages': ['ready'], 'markup': 0.0,
        'dpMin': 0.15, 'dpMax': 0.5, 'termMax': 84, 'loanMin': 20_000_000,
        'extra': ['Только коммерческие помещения с техпаспортом (сданный объект)',
                  'Взнос 15–50 % от стоимости', 'Сумма финансирования от 20 млн ₸',
                  'Срок и ставка — открытые данные BCC Leasing (до 7 лет, 22,35–23,5 %), уточнить'],
        'grids': [g('Лизинг', [0.15, 0.5], [84], [[0.235, 0.2235]], variant='standard', income='confirmed')],
        'source': 'отдел продаж + kapital.kz (BCC Leasing)',
    })

    # ---------- Фридом Банк ----------
    ws = wb['Каскад ДДУ,готов.жилье']
    cdp = [0.2, 0.3, 0.4, 0.5]
    P.append({
        'id': 'ffb-cascade', 'bank': 'freedom', 'name': 'Каскадная ипотека', 'kind': 'cascade',
        'stages': ['ddu', 'ready'], 'markup': 0.05, 'dpMin': 0.2, 'termMax': 240,
        'loanMin': 3_000_000, 'loanMax': 80_000_000, 'loanMaxReady': 35_000_000, 'age': [21, 63],
        'fees': {'review': 30_000, 'issue': 0},
        'early': 'уменьшение платежа — бесплатно; сокращение срока — 10 000 ₸ первый раз, далее 20 000 ₸',
        'extra': ['Ставка ступенчатая: своя на 1–3 год, 4–5 год и на остаток срока', 'Вид на жительство — нельзя'],
        'cascades': [
            {'label': 'ДДУ', 'object': 'ddu', 'dp': cdp, 'periods': [36, 60, 240],
             'rates': grid(ws, range(15, 18), 'BCDE', 'pct')},
            {'label': 'Сдан (АВВЭ)', 'object': 'ready', 'dp': cdp, 'periods': [36, 60, 240],
             'rates': grid(ws, range(22, 25), 'BCDE', 'pct')},
        ],
        'source': 'Каскад ДДУ,готов.жилье',
    })

    ws = wb['ФридБанк ДДУ']
    fdp = [0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.1, 0.0]  # порядок столбцов B..I в файле

    def rev(m):  # переворачиваем столбцы, чтобы взнос шёл по возрастанию
        return [list(reversed(r)) for r in m]
    up = list(reversed(fdp))
    P.append({
        'id': 'ffb-digital', 'bank': 'freedom', 'name': 'Цифровая ипотека', 'kind': 'grid',
        'stages': ['ddu', 'ready'], 'markup': 0.05, 'dpMin': 0.2, 'termMax': 180,
        'loanMin': 3_000_000, 'loanMax': 80_000_000, 'age': [21, 63],
        'fees': {'review': 30_000, 'issue': 0},
        'early': 'уменьшение платежа — бесплатно; сокращение срока — 10 000 ₸ первый раз, далее 20 000 ₸',
        'extra': ['Обязательны пенсионные отчисления за 6 месяцев', 'Залогодатель — любое третье лицо',
                  'Граждане РК'],
        'grids': [
            g('Цифровая (стандарт)', up, T7, rev(grid(ws, range(22, 29), 'BCDEFGHI', 'pct')), variant='standard', income='confirmed'),
        ],
        'source': 'ФридБанк ДДУ',
    })

    ws = wb['korkem new']
    P.append({
        'id': 'ffb-korkem', 'bank': 'freedom', 'name': 'Накопительная ипотека «Көркем»', 'kind': 'savings',
        'stages': ['ddu'], 'markup': 0.08, 'dpMin': num(ws['D5'].value, 'frac'),
        'loanMin': 6_000_000, 'loanMax': 100_000_000, 'termMax': 240,
        'depositRate': num(ws['D13'].value, 'frac'), 'depositTarget': 0.5,
        'age': [21, 55], 'ageEnd': 70, 'fees': {'review': 15_000},
        'early': 'частичное и полное — не меньше двух ежемесячных платежей',
        'extra': ['Депозит «Копилка»: сразу не меньше 30 %, накопление до 50 %',
                  'До конца накопления — ставка по таблице, после — 10 %',
                  'Вид на жительство — нельзя'],
        # срок депозита -> ставка до конца накопления и срок займа после (аннуитет / равные доли)
        'steps': [{'deposit': ws[f'B{r}'].value, 'rate': num(ws[f'D{r}'].value, 'auto'),
                   'after': num(ws['F22'].value, 'frac'),
                   'afterMonths': ws[f'G{r}'].value, 'afterMonthsDiff': ws[f'H{r}'].value}
                  for r in range(22, 28)],
        'source': 'korkem new',
    })

    # ---------- Форте ----------
    ws = wb['Forte ipoteka']
    P.append({
        'id': 'forte-standard', 'bank': 'forte', 'name': 'Стандартная ипотека', 'kind': 'grid',
        'stages': ['ddu', 'ready'], 'markup': 0.05, 'dpMin': 0.2, 'termMax': 180,
        'loanMin': 5_000_000, 'loanMax': 100_000_000, 'age': [21, 63],
        'fees': {'review': 0, 'issue': 0}, 'early': 'без штрафов', 'insurance': False,
        'extra': ['Партнёрская программа: квартиры по ДДУ', 'Ставка от 0,01 % до 18 % (ГЭСВ до 20 %)', 'Аннуитет или равными долями',
                  'Созаёмщики не предусмотрены'],
        'grids': [g('Forte Ipoteka', [0.2, 0.3, 0.4, 0.5], [12, 60, 120, 180],
                    grid(ws, range(23, 27), 'BCDE', 'pct'), variant='standard', income='confirmed')],
        'source': 'Forte ipoteka',
    })

    # ---------- Халык ----------
    ws = wb['Народный банк-Halyk ипотека']
    hdp = [0.2, 0.3, 0.5]
    P.append({
        'id': 'halyk-partner', 'bank': 'halyk', 'name': 'Партнёрская ипотека', 'kind': 'grid',
        'stages': ['ddu', 'ready'], 'markup': 0.05, 'dpMin': 0.2, 'termMax': 240, 'age': [21, 63],
        'fees': {'review': 0, 'issue': 0},
        'early': '0,1 % от остатка, не меньше 30 000 ₸; в Halyk Homebank — бесплатно',
        'extra': ['Доход — по отчислениям ЕНПФ', 'Сумма — по платёжеспособности',
                  'Залог — только покупаемая квартира, заёмщик и залогодатель — одно лицо, без созаёмщиков',
                  'Заявка — в приложении банка после консультации у застройщика'],
        'grids': [
            g('Halyk (стандарт)', hdp, T7, grid(ws, range(24, 31), 'BCD', 'frac'), variant='standard', income='confirmed'),
        ],
        'source': 'Народный банк-Halyk ипотека',
    })

    # ---------- Отбасы банк ----------
    ws = wb['50-50']
    op_rates = [{'op': o, 'rate': num(ws[f'{c}72'].value, 'frac')}
                for o, c in [(2.5, 'B'), (3.3, 'C'), (4.2, 'D'), (5.0, 'E'), (7.0, 'F'), (10.0, 'G')]]
    housing = [{'years': ws[f'{c}43'].value, 'rate': num(ws[f'{c}44'].value, 'frac')} for c in 'BCDEFGHIJKLMN']
    common = {'bank': 'otbasy', 'kind': 'otbasy', 'opMin': 5, 'depositMonths': 6,
              'bridgeRateByOP': op_rates, 'housingRateByTerm': housing,
              'bridgeYears': 3, 'housingYears': 9}
    P.append({
        'id': 'otbasy-30-70', 'name': '30/70', 'stages': ['ddu', 'ready'], 'markup': 0.05, 'dpMin': 0.3,
        'ddExtraCollateral': True, 'collateralCover': 0.7, 'fees': {'review': 10_000, 'organization': 100_000, 'transfer': 5_000},
        'extra': ['Взнос 30 % на депозите Отбасы, пролежавший не меньше 6 месяцев; оценочный показатель от 5',
                  'Два займа: промежуточный на первые годы, затем жилищный под 3,5–5 %',
                  'На стадии ДДУ — дополнительный залог, покрывающий не меньше 70 % суммы займа; после сдачи залог переоформляется на квартиру'],
        'source': 'НИ 30-70', **common,
    })
    P.append({
        'id': 'otbasy-50-50', 'name': '50/50', 'stages': ['ddu', 'ready'], 'markup': 0.0, 'dpMin': 0.5,
        'ddExtraCollateral': True, 'fees': {'review': 5_000, 'organization': 100_000, 'cash': 50_000, 'insurance': 0.002, 'titleInsurance': 0.002},
        'extra': ['Взнос 50 % на депозите Отбасы, пролежавший не меньше 6 месяцев; оценочный показатель от 5',
                  'На стадии ДДУ — дополнительный залог'],
        'source': '50-50', **common,
    })
    ws = wb['Наурыз Отбасы банк']
    P.append({
        'id': 'otbasy-nauryz', 'bank': 'otbasy', 'name': 'Наурыз', 'kind': 'nauryz', 'quota': 'nauryz-umay',
        'stages': ['ddu', 'ready'], 'markup': 0.0, 'dpMin': 0.1, 'dpMinByFinish': {'rough': 0.2, 'whitebox': 0.2, 'turnkey': 0.1}, 'termMax': 228,
        'loanMaxByCity': {'Астана': 36_000_000, 'Алматы': 36_000_000, '*': 30_000_000},
        'rates': {'social': 0.07, 'other': 0.09}, 'bridgeMonths': 96, 'housingRate': 0.035, 'age': [18, 63],
        'depositMin': 2_000_000,
        'extra': ['Взнос от 10 % за квартиру с чистовой отделкой, от 20 % — с черновой',
                  '7 % — для очередников из социально уязвимых слоёв, 9 % — для остальных',
                  'Нет жилья и сделок с жильём 5 лет; официальный доход 6 месяцев',
                  'Депозит в Отбасы от 2 млн ₸ (можно внести сразу перед заявкой)', 'До двух созаёмщиков'],
        'source': 'Наурыз Отбасы банк',
    })
    ws = wb['Женская ипотека «ҰМАЙ»']
    P.append({
        'id': 'otbasy-umay', 'bank': 'otbasy', 'name': 'Ұмай', 'kind': 'grid', 'quota': 'nauryz-umay',
        'grids': [g('Ұмай', [0.15], [300], [[0.148]], variant='standard', income='confirmed')],
        'stages': ['ddu', 'ready'], 'markup': 0.0, 'dpMin': 0.15, 'dpMinByCity': {'Астана': 0.2}, 'category': 'apartment',
        'termMax': 300, 'loanMax': 50_000_000, 'familyIncomeMax': 950_000, 'ddExtraCollateral': True,
        'extra': ['Только для женщин, граждан РК; официальный доход 6 месяцев', 'Можно иметь другое жильё',
                  'До двух созаёмщиков', 'ДДУ — с дополнительным залогом; КЖК — без; сдан — залог покупаемая квартира',
                  'Ставка 14,8 % (ГЭСВ 16,3–16,8 %) — открытые данные Отбасы банка; во втором этапе может измениться, уточнить'],
        'source': 'Женская ипотека «ҰМАЙ» + kapital.kz',
    })
    return P


BANKS = [
    {'id': 'altyn', 'name': 'Алтын Банк'},
    {'id': 'bcc', 'name': 'Банк ЦентрКредит'},
    {'id': 'freedom', 'name': 'Фридом Банк'},
    {'id': 'forte', 'name': 'ForteBank'},
    {'id': 'halyk', 'name': 'Халык Банк'},
    {'id': 'otbasy', 'name': 'Отбасы банк'},
]

if __name__ == '__main__':
    src = sys.argv[1]
    out = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / 'finance-programs.json'
    data = {'version': 1, 'asOf': '2026-12-10',
            'note': 'Условия ипотечных программ из калькулятора отдела продаж от 10.12.2026. Ставки — доли, сроки — месяцы, суммы — тенге. '
                    'markup — надбавка к цене при покупке в ипотеку. Сетка: dp — нижние границы взноса, terms — верхние границы срока.',
            'stages': {'presale': 'Pre-sales', 'ddu': 'ДДУ', 'ready': 'Сдан'},
            'banks': BANKS, 'programs': build(src),
            'quotas': [{'id': 'nauryz-umay', 'name': 'Наурыз / Ұмай', 'note': 'одни и те же квартиры проходят по обеим программам'}],
            'payment': {
                'full': {'discount': 0.05, 'note': 'скидка при 100 % оплате'},
                'installment': {'dpMin': 0.3, 'markup': 0.0, 'stages': ['presale', 'ddu'], 'minMonths': 3, 'defaultMonths': 24,
                                'note': 'остаток равными ежемесячными платежами до сдачи очереди, без переплаты'},
                'tradein': {'categories': ['apartment'], 'note': 'зачёт вашей квартиры в счёт новой после оценки; заявка менеджеру'},
            }}
    out.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding='utf8')
    print(out, len(data['programs']), 'программ')

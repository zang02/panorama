#!/usr/bin/env python3
"""Отделки квартир и цены по отделкам (контракт 1.3). Каталог — contract/finishes.json.

Корпус предлагает отделки списком Building.finishes (по порядку; по умолчанию у жилого корпуса — все три,
у паркинга — пусто). Unit.price — цена в первой отделке. Для квартир сервер отдаёт read-only:
- finishPrices: {отделка: price + (surcharge[f] − surcharge[первой]) × area}, округление до 0,1 половина вверх;
- mortgageByFinish: {отделка: программы ипотеки по цене в этой отделке}.
У коммерции и машино-мест, а также у корпуса без отделок оба поля — null.
"""
from __future__ import annotations

import json
import math
import pathlib

CATALOG = json.loads((pathlib.Path(__file__).resolve().parent.parent / 'finishes.json').read_text(encoding='utf-8'))
SUR = {f['id']: f['surcharge'] for f in CATALOG['finishes']}
IDS = [f['id'] for f in CATALOG['finishes']]
OPS = {'eq': lambda a, b: a == b, 'lte': lambda a, b: a <= b, 'gte': lambda a, b: a >= b}


def r1(v: float) -> float:
    return math.floor(v * 10 + 0.5) / 10


def default_finishes(kind: str) -> list[str]:
    return list(IDS) if kind == 'residential' else []


def offered(b: dict) -> list[str]:
    f = b.get('finishes')
    return list(f) if f is not None else default_finishes(b.get('kind') or 'residential')


def unit_finish(b: dict, floor: int, idx: int) -> str | None:
    """Контракт 1.6, Building.finishMix: доля квартир, которые продаются только в последней из отделок корпуса (чистовой);
    остальные — только в первой (предчистовой). Выбор детерминирован: (idx + 5·этаж) mod 12 < round(finishMix·12).
    None — корпус без finishMix: покупатель выбирает любую из Building.finishes."""
    mix, fs = b.get('finishMix'), offered(b)
    if mix is None or len(fs) < 2:
        return None
    return fs[-1] if (idx + 5 * floor) % 12 < round(float(mix) * 12) else fs[0]


def first_price(b: dict, rough_price: float, area: float, floor: int | None = None, idx: int | None = None) -> float:
    """Цена по умолчанию в первой отделке корпуса: цена «в черновой» + доплата первой отделки × площадь.
    С finishMix квартира продаётся в одной отделке (unit_finish), цена — в ней."""
    fs = offered(b)
    uf = unit_finish(b, floor, idx) if floor is not None and idx is not None else None
    f0 = uf or (fs[0] if fs else None)
    if not f0 or SUR[f0] == 0:
        return rough_price
    return r1(rough_price + SUR[f0] * area)


def eligible(u: dict, rules: dict) -> list[str]:
    return [p['id'] for p in rules['programs'] if all(OPS[r['op']](u[r['field']], r['value']) for r in p['all'])]


def finish_prices(u: dict, b: dict) -> dict | None:
    fs = offered(b)
    if u.get('category') != 'apartment' or not fs:
        return None
    uf = unit_finish(b, u['floor'], u['idx'])
    if uf:  # finishMix: квартира продаётся в одной отделке, Unit.price — цена в ней
        return {uf: u['price']}
    s0 = SUR[fs[0]]
    return {f: r1(u['price'] + (SUR[f] - s0) * u['area']) for f in fs}


def annotate(u: dict, b: dict, rules: dict) -> dict:
    """Проставляет mortgage, finishPrices и mortgageByFinish (как сервер)."""
    u['mortgage'] = eligible(u, rules)
    fp = finish_prices(u, b)
    u['finishPrices'] = fp
    u['mortgageByFinish'] = {f: eligible({**u, 'price': p}, rules) for f, p in fp.items()} if fp else None
    return u

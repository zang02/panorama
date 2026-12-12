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


def first_price(b: dict, rough_price: float, area: float) -> float:
    """Цена по умолчанию в первой отделке корпуса: цена «в черновой» + доплата первой отделки × площадь."""
    fs = offered(b)
    if not fs or SUR[fs[0]] == 0:
        return rough_price
    return r1(rough_price + SUR[fs[0]] * area)


def eligible(u: dict, rules: dict) -> list[str]:
    return [p['id'] for p in rules['programs'] if all(OPS[r['op']](u[r['field']], r['value']) for r in p['all'])]


def finish_prices(u: dict, b: dict) -> dict | None:
    fs = offered(b)
    if u.get('category') != 'apartment' or not fs:
        return None
    s0 = SUR[fs[0]]
    return {f: r1(u['price'] + (SUR[f] - s0) * u['area']) for f in fs}


def annotate(u: dict, b: dict, rules: dict) -> dict:
    """Проставляет mortgage, finishPrices и mortgageByFinish (как сервер)."""
    u['mortgage'] = eligible(u, rules)
    fp = finish_prices(u, b)
    u['finishPrices'] = fp
    u['mortgageByFinish'] = {f: eligible({**u, 'price': p}, rules) for f, p in fp.items()} if fp else None
    return u

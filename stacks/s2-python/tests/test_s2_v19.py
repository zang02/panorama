"""Тесты S2 для контракта 1.9: расчёт по всем контрольным значениям и 422 каталога (сервер на S2_BASE_URL, по умолчанию 8302)."""
import copy
import json
import os
import pathlib

import httpx
import pytest

BASE = os.environ.get("S2_BASE_URL", "http://127.0.0.1:8302/api/v1")
ROOT = pathlib.Path(__file__).resolve().parents[3] / "contract"
CAT = json.loads((ROOT / "finance-programs.json").read_text(encoding="utf8"))
FIX = json.loads((ROOT / "finance-fixtures.json").read_text(encoding="utf8"))


def login(email, pw):
    return {"Authorization": "Bearer " + httpx.post(f"{BASE}/auth/login", json={"email": email, "password": pw}).json()["token"]}


@pytest.fixture(scope="module")
def admin():
    return login("admin@example.com", "admin12345")


@pytest.fixture()
def restore(admin):
    yield
    assert httpx.put(f"{BASE}/finance", json=CAT, headers=admin).status_code == 200


@pytest.mark.parametrize("case", FIX["quotes"] + FIX["installment"], ids=lambda c: c["name"])
def test_all_fixtures(case):
    r = httpx.post(f"{BASE}/finance/quote", json=case["input"])
    assert r.status_code == 200, r.text
    for k, v in case["expect"].items():
        assert r.json().get(k) == v, (k, r.json())


@pytest.mark.parametrize("mutate,why", [
    (lambda c: c["programs"][0]["grids"][0]["rates"].pop(), "размер rates"),
    (lambda c: c["programs"][0].__setitem__("bank", "nobank"), "нет банка"),
    (lambda c: c["programs"].append(copy.deepcopy(c["programs"][0])), "повтор id"),
    (lambda c: c["programs"][0].__setitem__("markup", 2), "схема: markup"),
    (lambda c: c["programs"][0]["grids"][0]["terms"].reverse(), "terms не по возрастанию"),
    (lambda c: c["banks"].append(copy.deepcopy(c["banks"][0])), "повтор банка"),
    (lambda c: c["programs"][0].__setitem__("quota", "vip"), "нет квоты"),
    (lambda c: c.pop("payment"), "нет payment"),
], ids=lambda x: x if isinstance(x, str) else "")
def test_catalog_422(admin, restore, mutate, why):
    bad = copy.deepcopy(CAT)
    mutate(bad)
    r = httpx.put(f"{BASE}/finance", json=bad, headers=admin)
    assert r.status_code == 422, (why, r.text)
    assert httpx.get(f"{BASE}/finance").json() == CAT, "каталог не изменился"

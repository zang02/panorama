"""Тесты S2 для контракта 1.10: нумерация Arena Park по очередям, после перегенерации корпуса, фильтр no, расчёт в отделке (сервер на S2_BASE_URL, по умолчанию 8302)."""
import json
import os
import pathlib
import sys

import httpx
import pytest

BASE = os.environ.get("S2_BASE_URL", "http://127.0.0.1:8302/api/v1")
ROOT = pathlib.Path(__file__).resolve().parents[3] / "contract"
sys.path.insert(0, str(ROOT / "tools"))
import numbering as NUM  # noqa: E402

SHOW = json.loads((ROOT / "seed/showcase.json").read_text(encoding="utf8"))
PARK = next(c for c in SHOW["complexes"] if c["id"] == "cx_arena_park")


def login(email, pw):
    return {"Authorization": "Bearer " + httpx.post(f"{BASE}/auth/login", json={"email": email, "password": pw}).json()["token"]}


def all_units(cid):
    out, off = [], 0
    while True:
        j = httpx.get(f"{BASE}/complexes/{cid}/units", params={"limit": 500, "offset": off}, timeout=60).json()
        out += j["items"]
        off += 500
        if off >= j["total"]:
            return out


@pytest.fixture(scope="module")
def park():
    ed, ad = login("editor@example.com", "editor12345"), login("admin@example.com", "admin12345")
    r = httpx.post(f"{BASE}/complexes/import", json={"v": 3, "complexes": [PARK]}, headers=ed, timeout=120)
    assert r.status_code == 201, r.text
    cid = r.json()["id"]
    yield cid, ed
    httpx.delete(f"{BASE}/complexes/{cid}", headers=ad)


def check(cid):
    c = httpx.get(f"{BASE}/complexes/{cid}").json()
    us = all_units(cid)
    ref = NUM.number_units(c["buildings"], us)
    for u in us:
        assert {k: u[k] for k in ("no", "npNo", "label")} == ref[u["id"]], u["number"]
    return c, us


def test_phases_numbered_separately(park):
    cid, _ = park
    c, us = check(cid)
    phase = {b["id"]: b["phase"] for b in c["buildings"]}
    for ph in sorted(set(phase.values())):
        a = [u for u in us if u["category"] == "apartment" and phase[u["buildingId"]] == ph]
        assert sorted(u["no"] for u in a) == list(range(1, len(a) + 1)), ph
        n = [u for u in us if u["category"] != "apartment" and phase[u["buildingId"]] == ph]
        assert sorted(u["npNo"] for u in n) == list(range(1, len(n) + 1)), ph


def test_regenerate_building_renumbers_and_filter(park):
    cid, ed = park
    c, before = check(cid)
    b = next(b for b in c["buildings"] if b["layout"] and b["sections"] >= 1 and b["code"] == "A2")
    body = {k: v for k, v in b.items() if k not in ("id", "complexId", "geometry", "perFloor")}
    sf = [x - 1 for x in b["sectionFloors"]]
    r = httpx.put(f"{BASE}/buildings/{b['id']}", json={**body, "floors": max(sf), "sectionFloors": sf}, headers=ed, timeout=60)
    assert r.status_code == 200, r.text
    _, after = check(cid)
    assert len(after) < len(before)
    one = httpx.get(f"{BASE}/complexes/{cid}/units", params={"no": 1, "category": "apartment", "limit": 500}).json()
    assert one["total"] == len({b["phase"] for b in c["buildings"] if b["phase"]})
    assert httpx.get(f"{BASE}/complexes/{cid}/units", params={"no": 0}).status_code == 422


def test_quote_finish_dp_min():
    r = httpx.post(f"{BASE}/finance/quote", json={"programId": "otbasy-nauryz", "price": 30, "dp": 0.1, "term": 120, "finish": "rough"})
    assert r.status_code == 200 and any("20" in e for e in r.json()["errors"]), r.text
    r = httpx.post(f"{BASE}/finance/quote", json={"programId": "otbasy-nauryz", "price": 30, "dp": 0.1, "term": 120, "finish": "turnkey"})
    assert r.status_code == 200 and not r.json()["errors"], r.text

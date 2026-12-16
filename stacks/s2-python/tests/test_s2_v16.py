"""Тесты S2 для контракта 1.6 (запуск против работающего сервера: S2_BASE_URL, по умолчанию 8302)."""
import os
import httpx
import pytest

BASE = os.environ.get("S2_BASE_URL", "http://127.0.0.1:8302/api/v1")


@pytest.fixture(scope="module")
def h():
    r = httpx.post(f"{BASE}/auth/login", json={"email": "editor@example.com", "password": "editor12345"})
    return {"Authorization": "Bearer " + r.json()["token"]}


@pytest.fixture()
def cx(h):
    c = httpx.post(f"{BASE}/complexes", json={"name": "t16"}, headers=h).json()
    yield c["id"]
    a = httpx.post(f"{BASE}/auth/login", json={"email": "admin@example.com", "password": "admin12345"}).json()["token"]
    httpx.delete(f"{BASE}/complexes/{c['id']}", headers={"Authorization": "Bearer " + a})


def mk(cx, h, **kw):
    body = dict(name="1 очередь", code="1", kind="residential", layout="arena-biz-6", floors=6, material="acp",
                groundMaterial="clinker", finishMix=0.3333, finishes=["whitebox", "turnkey"]); body.update(kw)
    return httpx.post(f"{BASE}/complexes/{cx}/buildings", json=body, headers=h)


def test_validation(cx, h):
    assert mk(cx, h, material="wood").status_code == 422
    assert mk(cx, h, finishMix=1.5).status_code == 422
    assert mk(cx, h, groundMaterial="gold").status_code == 422
    assert httpx.post(f"{BASE}/complexes/{cx}/env", json={"type": "bbq", "name": "b", "x": 0, "z": 0}, headers=h).status_code == 201


def test_building_roundtrip_and_ceiling(cx, h):
    r = mk(cx, h)
    assert r.status_code == 201, r.text
    b = r.json()
    assert (b["material"], b["groundMaterial"], b["finishMix"]) == ("acp", "clinker", 0.3333)
    assert b["geometry"]["sections"][0]["floorY"] == [0, 4.5, 8.1, 11.4, 14.7, 18.0, 21.6]
    us = httpx.get(f"{BASE}/complexes/{cx}/units?limit=500").json()["items"]
    apts = [u for u in us if u["category"] == "apartment"]
    assert {u["ceiling"] for u in apts} == {3.0, 3.3}
    assert {(u["side"], u["ceiling"]) for u in us if u["category"] == "commercial"} == {("front", 4.2), ("back", 3.9)}
    assert all(len(u["finishPrices"]) == 1 and list(u["finishPrices"].values())[0] == u["price"] for u in apts)
    p = httpx.patch if False else httpx.put
    r = p(f"{BASE}/buildings/{b['id']}", json={"name": "1 очередь", "code": "1", "kind": "residential", "finishMix": 0.0}, headers=h)
    assert r.status_code == 200 and r.json()["finishMix"] == 0.0
    us = httpx.get(f"{BASE}/complexes/{cx}/units?limit=500").json()["items"]
    assert all(list(u["finishPrices"]) == ["whitebox"] for u in us if u["category"] == "apartment")

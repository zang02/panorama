"""Тесты S2 для контракта 1.7: district и storageBays (сервер на S2_BASE_URL, по умолчанию 8302)."""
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
    c = httpx.post(f"{BASE}/complexes", json={"name": "t17"}, headers=h).json()
    yield c["id"]
    a = httpx.post(f"{BASE}/auth/login", json={"email": "admin@example.com", "password": "admin12345"}).json()["token"]
    httpx.delete(f"{BASE}/complexes/{c['id']}", headers={"Authorization": "Bearer " + a})


def test_district_crud_and_validation(cx, h):
    assert httpx.get(f"{BASE}/complexes/{cx}").json()["district"] is None
    for bad in ("Arena", "-x", "a b", "a" * 41):
        assert httpx.put(f"{BASE}/complexes/{cx}", json={"name": "t17", "district": bad}, headers=h).status_code == 422
    r = httpx.put(f"{BASE}/complexes/{cx}", json={"name": "t17", "district": "arena-city"}, headers=h)
    assert r.status_code == 200 and r.json()["district"] == "arena-city"
    assert httpx.put(f"{BASE}/complexes/{cx}", json={"name": "t17b"}, headers=h).json()["district"] == "arena-city"  # не передан — не меняется
    assert next(c for c in httpx.get(f"{BASE}/complexes").json() if c["id"] == cx)["district"] == "arena-city"
    exp = httpx.get(f"{BASE}/complexes/{cx}/export", headers=h).json()
    assert exp["complexes"][0]["district"] == "arena-city"
    r = httpx.post(f"{BASE}/complexes/import", json=exp, headers=h)
    assert r.status_code == 201 and r.json()["district"] == "arena-city"
    httpx.delete(f"{BASE}/complexes/{r.json()['id']}", headers={"Authorization": "Bearer " + httpx.post(f"{BASE}/auth/login", json={"email": "admin@example.com", "password": "admin12345"}).json()["token"]})
    assert httpx.put(f"{BASE}/complexes/{cx}", json={"name": "t17", "district": None}, headers=h).json()["district"] is None
    assert httpx.post(f"{BASE}/complexes", json={"name": "d", "district": "x" * 41}, headers=h).status_code == 422


def park(**kw):
    b = dict(name="P", code="P", kind="parking", ptype="underground", floors=1, w=150, d=70, storageBays=None)
    b.update(kw)
    return b


def test_storage_bays(cx, h):
    for bad in (-1, 61):
        assert httpx.post(f"{BASE}/complexes/{cx}/buildings", json=park(storageBays=bad), headers=h).status_code == 422
    r = httpx.post(f"{BASE}/complexes/{cx}/buildings", json=park(), headers=h)
    assert r.status_code == 201 and r.json()["storageBays"] is None
    bid = r.json()["id"]
    n = lambda: sum(u["category"] == "storage" for u in httpx.get(f"{BASE}/complexes/{cx}/units?limit=500&category=storage").json()["items"])
    dflt = n()
    assert 0 < dflt <= 12  # 4 блока × 3 ячейки, минус задетые лестницами
    r = httpx.put(f"{BASE}/buildings/{bid}", json=park(storageBays=2), headers=h)
    assert r.status_code == 200 and r.json()["storageBays"] == 2 and 0 < n() <= 6 and n() < dflt
    assert httpx.put(f"{BASE}/buildings/{bid}", json=park(storageBays=0), headers=h).json()["storageBays"] == 0 and n() == 0
    # у не-паркинга storageBays всегда null
    r = httpx.post(f"{BASE}/complexes/{cx}/buildings", json=dict(name="Д", code="D", kind="residential", floors=3, perFloor=4, storageBays=5), headers=h)
    assert r.status_code == 201 and r.json()["storageBays"] is None


def test_env_types(cx, h):
    for t in ("lane", "promenade"):
        assert httpx.post(f"{BASE}/complexes/{cx}/env", json={"type": t, "name": t, "x": 0, "z": 0}, headers=h).status_code == 201
        assert t in httpx.get(f"{BASE}/env-catalog").json()["types"]


def test_phase_validation_and_roundtrip(cx, h):
    base = {"name": "R", "code": "R", "kind": "residential", "layout": "comfort-4", "sections": 1, "floors": 5}
    for bad in ("a", "AB-1", "ABCDEFGHI", ""):
        assert httpx.post(f"{BASE}/complexes/{cx}/buildings", json={**base, "phase": bad}, headers=h).status_code == 422
    r = httpx.post(f"{BASE}/complexes/{cx}/buildings", json={**base, "phase": "B2"}, headers=h)
    assert r.status_code == 201 and r.json()["phase"] == "B2"
    r2 = httpx.put(f"{BASE}/buildings/{r.json()['id']}", json={**base, "phase": None}, headers=h)
    assert r2.status_code == 200 and r2.json()["phase"] is None
    httpx.put(f"{BASE}/buildings/{r.json()['id']}", json={**base, "phase": "C"}, headers=h)
    exp = httpx.get(f"{BASE}/complexes/{cx}/export", headers=h).json()
    assert exp["complexes"][0]["buildings"][0]["phase"] == "C"
    n = httpx.post(f"{BASE}/complexes/import", json=exp, headers=h)
    assert n.status_code == 201 and n.json()["buildings"][0]["phase"] == "C"
    a = httpx.post(f"{BASE}/auth/login", json={"email": "admin@example.com", "password": "admin12345"}).json()["token"]
    httpx.delete(f"{BASE}/complexes/{n.json()['id']}", headers={"Authorization": "Bearer " + a})

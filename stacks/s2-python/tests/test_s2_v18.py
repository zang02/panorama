"""Тесты S2 для контракта 1.8: Complex.geo, guest_parking (сервер на S2_BASE_URL, по умолчанию 8302)."""
import os
import httpx
import pytest

BASE = os.environ.get("S2_BASE_URL", "http://127.0.0.1:8302/api/v1")
GEO = {"lat": 43.22, "lon": 76.85, "northDeg": 15.0, "utcOffset": 5.0}


@pytest.fixture(scope="module")
def h():
    r = httpx.post(f"{BASE}/auth/login", json={"email": "editor@example.com", "password": "editor12345"})
    return {"Authorization": "Bearer " + r.json()["token"]}


@pytest.fixture()
def cx(h):
    c = httpx.post(f"{BASE}/complexes", json={"name": "t18"}, headers=h).json()
    yield c["id"]
    a = httpx.post(f"{BASE}/auth/login", json={"email": "admin@example.com", "password": "admin12345"}).json()["token"]
    httpx.delete(f"{BASE}/complexes/{c['id']}", headers={"Authorization": "Bearer " + a})


def test_geo_crud_validation_export(cx, h):
    assert httpx.get(f"{BASE}/complexes/{cx}").json()["geo"] is None
    for bad in ({**GEO, "lat": 91}, {**GEO, "lon": -181}, {**GEO, "northDeg": 360}, {**GEO, "utcOffset": 15}, {"lat": 1, "lon": 1}):
        assert httpx.put(f"{BASE}/complexes/{cx}", json={"name": "t18", "geo": bad}, headers=h).status_code == 422
    r = httpx.put(f"{BASE}/complexes/{cx}", json={"name": "t18", "geo": GEO}, headers=h)
    assert r.status_code == 200 and r.json()["geo"] == GEO
    assert httpx.put(f"{BASE}/complexes/{cx}", json={"name": "t18b"}, headers=h).json()["geo"] == GEO  # не передан — не меняется
    exp = httpx.get(f"{BASE}/complexes/{cx}/export", headers=h).json()
    assert exp["complexes"][0]["geo"] == GEO
    assert httpx.put(f"{BASE}/complexes/{cx}", json={"name": "t18", "geo": None}, headers=h).json()["geo"] is None


def test_guest_parking_env(cx, h):
    r = httpx.post(f"{BASE}/complexes/{cx}/env", json={"type": "guest_parking", "name": "Гостевая", "x": 0, "z": 0, "rot": 0, "w": 40, "d": 20}, headers=h)
    assert r.status_code == 201, r.text
    types = httpx.get(f"{BASE}/env-catalog").json()["types"]
    assert "guest_parking" in (types if isinstance(types, dict) else [t.get("type") or t.get("id") for t in types])

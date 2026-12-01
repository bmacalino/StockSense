"""End-to-end through the HTTP API: setup, sample data, roles, items, training and export."""
import pytest
from fastapi.testclient import TestClient

from app.main import app

ADMIN = {"name": "Owner", "email": "owner@store.local", "password": "owner-pass-1"}
STAFF = {"name": "Cashier", "email": "cashier@store.local", "password": "cashier-pass-1", "role": "staff"}


@pytest.fixture(scope="module")
def admin():
    with TestClient(app) as c:
        assert c.get("/api/auth/status").json() == {"has_users": False}
        r = c.post("/api/auth/setup", json=ADMIN)
        assert r.status_code == 200, r.text
        assert r.json()["role"] == "admin"
        yield c


@pytest.fixture(scope="module")
def staff(admin):
    r = admin.post("/api/users", json=STAFF)
    assert r.status_code == 201, r.text
    with TestClient(app) as c:
        r = c.post("/api/auth/login", json={"email": STAFF["email"], "password": STAFF["password"]})
        assert r.status_code == 200
        yield c


def test_setup_only_once(admin):
    assert admin.post("/api/auth/setup", json=ADMIN).status_code == 409


def test_must_log_in():
    with TestClient(app) as c:
        assert c.get("/api/dashboard").status_code == 401
        assert c.post("/api/auth/login", json={"email": ADMIN["email"], "password": "wrong"}).status_code == 401


def test_sample_data_trains_a_model(admin):
    r = admin.post("/api/imports/sample")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["items_created"] == 152 and body["trained"] is True
    d = admin.get("/api/dashboard").json()
    assert d["empty"] is False and d["classified"] == 152
    assert sum(c["count"] for c in d["categories"]) == 152
    assert d["run"]["acc"] > 0.8
    assert len(d["monthly"]) == 12 and "abc" not in d and "reorder" not in d


def test_staff_cannot_use_admin_routes(staff):
    assert staff.get("/api/dashboard").status_code == 200
    for method, url in (("post", "/api/model/train"), ("get", "/api/users"), ("post", "/api/imports/sample"),
                        ("get", "/api/model/runs"), ("put", "/api/settings")):
        r = getattr(staff, method)(url, json={}) if method in ("post", "put") else staff.get(url)
        assert r.status_code == 403, url


def test_items_list_and_detail(staff):
    rows = staff.get("/api/analysis/items").json()["rows"]
    assert len(rows) == 152 and all(r["pred"] is not None for r in rows)
    d = staff.get(f"/api/items/{rows[0]['id']}").json()
    assert d["analysis"]["proba"] and len(d["win"]) == 18 and d["features"]


def test_admin_edits_item_staff_cannot(admin, staff):
    it = admin.get("/api/items").json()[0]
    assert staff.patch(f"/api/items/{it['id']}", json={"stock_on_hand": 5}).status_code == 403
    r = admin.patch(f"/api/items/{it['id']}", json={"stock_on_hand": 5, "unit_cost": 12.5})
    assert r.status_code == 200 and r.json()["stock_on_hand"] == 5
    assert admin.post("/api/items", json={"sku": it["sku"], "name": "dup"}).status_code == 409
    r = admin.post("/api/items", json={"sku": "NEW-1", "name": "New item", "stock_on_hand": 3})
    assert r.status_code == 201
    # a new item isn't classified until the next training run
    assert admin.get("/api/dashboard").json()["unclassified"] == 1


def test_removed_features_are_gone(admin):
    for url in ("/api/reorder", "/api/calendar", "/api/transactions", "/api/suppliers"):
        assert admin.get(url).status_code == 404, url


def test_model_runs_and_cv(admin):
    r = admin.post("/api/model/train", json={"trees": 50})
    assert r.status_code == 200, r.text
    run = r.json()
    assert run["is_active"] and run["params"]["trees"] == 50
    runs = admin.get("/api/model/runs").json()
    assert len(runs) == 2 and sum(x["is_active"] for x in runs) == 1
    assert admin.post(f"/api/model/runs/{run['id']}/cv", json={"k": 5}).status_code == 202
    # TestClient runs background tasks before returning
    detail = admin.get(f"/api/model/runs/{run['id']}").json()
    assert detail["cv_status"] == "done" and detail["cv"]["folds"] == 5
    old = next(x for x in runs if not x["is_active"])
    assert admin.delete(f"/api/model/runs/{run['id']}").status_code == 400  # active
    assert admin.post(f"/api/model/runs/{old['id']}/activate").status_code == 200


def test_settings_validation(admin):
    assert admin.put("/api/settings", json={"horizon": 45}).status_code == 422
    r = admin.put("/api/settings", json={"obsDays": 150})
    assert r.status_code == 200 and r.json()["obsDays"] == 150 and "svc" not in r.json()


def test_csv_import_preview_and_commit(admin):
    text = "date,sku,qty,stock_on_hand\n25/10/2026,X1,2,10\n26/10/2026,X1,1,9\n31/02/2026,X1,1,9\n"
    r = admin.post("/api/imports/preview", files={"file": ("t.csv", text, "text/csv")})
    assert r.status_code == 200, r.text
    p = r.json()
    assert p["date_order"] == "day first" and p["skipped"] == 1 and p["items"] == 1
    r = admin.post("/api/imports/commit", files={"file": ("t.csv", text, "text/csv")}, data={"mode": "append", "train": "false"})
    assert r.status_code == 200 and r.json()["items_created"] == 1
    assert admin.post("/api/imports/preview", files={"file": ("t.csv", "a,b\n1,2\n", "text/csv")}).status_code == 400


def test_export(staff):
    r = staff.get("/api/export/classifications.csv")
    assert r.status_code == 200 and r.text.startswith("item_id,item_name")


def test_last_admin_cannot_be_demoted(admin):
    me = admin.get("/api/auth/me").json()
    assert admin.patch(f"/api/users/{me['id']}", json={"role": "staff"}).status_code == 400

from fastapi.testclient import TestClient

from app.main import app
from app.models import Sensor
from app.services import weather as weather_mod
from tests.conftest import FIELD, register


# ---- auth ------------------------------------------------------------------------------

def test_register_login_me_logout(client):
    register(client)
    assert client.get("/api/auth/me").json()["email"] == "farmer@example.kg"
    client.post("/api/auth/logout")
    assert client.get("/api/auth/me").status_code == 401
    r = client.post("/api/auth/login", json={"email": "FARMER@example.kg", "password": "Secret123"})
    assert r.status_code == 200
    assert client.get("/api/auth/me").status_code == 200


def test_wrong_password_and_weak_password(client):
    register(client)
    client.post("/api/auth/logout")
    assert client.post("/api/auth/login", json={"email": "farmer@example.kg", "password": "nope"}).status_code == 401
    r = client.post("/api/auth/register", json={"email": "x@x.kg", "password": "onlyletters", "full_name": "Xx"})
    assert r.status_code == 422


def test_duplicate_email(client):
    register(client)
    r = client.post("/api/auth/register", json={"email": "farmer@example.kg", "password": "Secret123", "full_name": "A B"})
    assert r.status_code == 409


def test_bearer_token(client):
    register(client)
    tok = client.post("/api/auth/token", json={"email": "farmer@example.kg", "password": "Secret123"}).json()
    with TestClient(app) as c2:
        assert c2.get("/api/fields").status_code == 401
        assert c2.get("/api/fields", headers={"Authorization": f"Bearer {tok['access_token']}"}).status_code == 200


def test_requires_auth(client):
    for path in ("/api/fields", "/api/dashboard", "/api/notifications", "/api/sensors", "/api/anomalies"):
        assert client.get(path).status_code == 401


# ---- fields & isolation ------------------------------------------------------------------

def test_field_crud_and_validation(client, demo_user_settings):
    r = client.post("/api/fields", json=FIELD)
    assert r.status_code == 201
    fid = r.json()["id"]
    assert client.patch(f"/api/fields/{fid}", json={"area_ha": 12.5}).json()["area_ha"] == 12.5
    bad = {**FIELD, "crop": "banana"}
    assert client.post("/api/fields", json=bad).status_code == 422
    outside = {**FIELD, "latitude": 55.7}
    assert client.post("/api/fields", json=outside).status_code == 422
    assert client.delete(f"/api/fields/{fid}").status_code == 204
    assert client.get(f"/api/fields/{fid}").status_code == 404


def test_users_cannot_access_foreign_fields(client, demo_user_settings):
    fid = client.post("/api/fields", json=FIELD).json()["id"]
    sid = client.get(f"/api/fields/{fid}/sensors").json()[0]["id"]
    with TestClient(app) as other:
        register(other, email="other@example.kg")
        assert other.get(f"/api/fields/{fid}").status_code == 404
        assert other.get(f"/api/fields/{fid}/recommendation").status_code == 404
        assert other.patch(f"/api/fields/{fid}", json={"name": "hack"}).status_code == 404
        assert other.delete(f"/api/fields/{fid}").status_code == 404
        assert other.get(f"/api/sensors/{sid}/readings").status_code == 404
        assert other.post(f"/api/fields/{fid}/simulator", json={"action": "tick"}).status_code == 404
        assert other.get("/api/fields").json() == []


# ---- recommendation + simulator scenario ---------------------------------------------------

def test_demo_scenario_change_sensor_and_recompute(client, demo_user_settings):
    fid = client.post("/api/fields", json={**FIELD, "planting_date": None}).json()["id"]
    r = client.post(f"/api/fields/{fid}/simulator", json={"action": "set_moisture", "value": 24.8})
    assert r.status_code == 200
    rec = client.post(f"/api/fields/{fid}/recommendation").json()
    assert rec["should_irrigate"] is False
    client.post(f"/api/fields/{fid}/simulator", json={"action": "set_moisture", "value": 14.0})
    rec2 = client.post(f"/api/fields/{fid}/recommendation").json()
    assert rec2["should_irrigate"] is True and rec2["volume_m3"] > 0
    assert rec2["details"]["weather_is_demo"] is True
    theta = next(i for i in rec2["details"]["inputs"] if i["key"] == "theta")
    assert theta["provenance"] == "simulated"
    # apply -> irrigation session starts, notification created
    ev = client.post(f"/api/fields/{fid}/recommendation/{rec2['id']}/apply")
    assert ev.status_code == 201
    assert client.post(f"/api/fields/{fid}/recommendation/{rec2['id']}/apply").status_code == 409
    notes = client.get("/api/notifications").json()
    assert any(n["type"] == "irrigation" for n in notes)


def test_leak_injection_detected_as_possible_loss(client, demo_user_settings):
    fid = client.post("/api/fields", json=FIELD).json()["id"]
    assert client.post(f"/api/fields/{fid}/simulator", json={"action": "start_irrigation"}).status_code == 200
    client.post(f"/api/fields/{fid}/simulator", json={"action": "inject_leak", "value": 0.4})
    for _ in range(4):
        client.post(f"/api/fields/{fid}/simulator", json={"action": "tick"})
    an = client.get("/api/anomalies", params={"field_id": fid}).json()
    excess = [a for a in an if a["kind"] == "flow_excess"]
    assert excess, an
    a = excess[0]
    assert a["is_simulated_data"] is True
    assert 0 < a["confidence"] <= 0.95
    assert "не подтверждённая утечка" in a["description"]
    r = client.patch(f"/api/anomalies/{a['id']}", json={"status": "acknowledged"})
    assert r.json()["status"] == "acknowledged"
    # loss estimate must never exceed the metered volume
    assert a["estimated_loss_m3"] is None or a["estimated_loss_m3"] < 10_000


def test_idle_flow_detected_after_zero_history(client, demo_user_settings):
    fid = client.post("/api/fields", json=FIELD).json()["id"]
    for _ in range(5):  # zero-flow history without irrigation
        client.post(f"/api/fields/{fid}/simulator", json={"action": "tick"})
    client.post(f"/api/fields/{fid}/simulator", json={"action": "inject_leak", "value": 6})
    for _ in range(3):
        client.post(f"/api/fields/{fid}/simulator", json={"action": "tick"})
    an = client.get("/api/anomalies", params={"field_id": fid}).json()
    idle = [a for a in an if a["kind"] == "flow_idle"]
    assert idle, an
    assert idle[0]["estimated_loss_m3"] > 0


# ---- IoT ingestion ---------------------------------------------------------------------------

def test_device_ingestion_auth_and_validation(client, demo_user_settings, db):
    fid = client.post("/api/fields", json={**FIELD, "with_simulated_sensors": False}).json()["id"]
    s = client.post(f"/api/fields/{fid}/sensors", json={"type": "soil_moisture", "name": "ESP32 probe"}).json()
    body = {"device_uid": s["device_uid"], "readings": [{"value": 21.5}, {"value": 120.0}]}
    assert client.post("/api/iot/readings", json=body, headers={"X-Device-Key": "wrong"}).status_code == 401
    r = client.post("/api/iot/readings", json=body, headers={"X-Device-Key": s["api_key"]})
    assert r.status_code == 202
    assert r.json()["accepted"] == 1 and len(r.json()["rejected"]) == 1
    rd = client.get(f"/api/sensors/{s['id']}/readings").json()
    assert rd[-1]["value"] == 21.5 and rd[-1]["is_simulated"] is False
    rec = client.post(f"/api/fields/{fid}/recommendation").json()
    theta = next(i for i in rec["details"]["inputs"] if i["key"] == "theta")
    assert theta["provenance"] == "measured"


def test_simulated_sensor_rejects_device_data(client, demo_user_settings):
    fid = client.post("/api/fields", json={**FIELD, "with_simulated_sensors": False}).json()["id"]
    s = client.post(f"/api/fields/{fid}/sensors", json={"type": "water_flow", "name": "sim", "is_simulated": True}).json()
    r = client.post("/api/iot/readings", json={"device_uid": s["device_uid"], "readings": [{"value": 1}]},
                    headers={"X-Device-Key": s["api_key"]})
    assert r.status_code == 409


# ---- weather fallback, analytics, assistant -----------------------------------------------------

def test_live_weather_falls_back_to_labeled_demo(client, monkeypatch):
    register(client)

    def boom(*a, **k):
        raise RuntimeError("no network")
    monkeypatch.setattr(weather_mod, "_fetch_open_meteo", boom)
    w = client.get("/api/weather").json()
    assert w["source"] == "demo-fallback" and w["is_demo"] is True


def test_dashboard_analytics_assistant(client, demo_user_settings):
    fid = client.post("/api/fields", json=FIELD).json()["id"]
    client.post(f"/api/fields/{fid}/irrigations", json={"started_at": "2026-01-01T05:00:00Z",
                                                        "ended_at": "2026-01-01T09:00:00Z", "volume_m3": 900})
    d = client.get("/api/dashboard").json()
    assert len(d["fields"]) == 1
    u = client.get("/api/analytics/usage", params={"days": 365}).json()
    assert u["totals"]["applied_m3"] == 900
    a = client.post("/api/assistant/chat", json={"message": "Почему такая рекомендация?", "field_id": fid}).json()
    assert a["mode"] == "rule_based" and "Kc" in a["answer"]
    h = client.post("/api/assistant/chat", json={"message": "привет"}).json()
    assert "не придумываю" in h["answer"]
    assert len(client.get("/api/assistant/history").json()) == 4


def test_demo_seed_and_reset(client, db):
    from app.seed import ensure_demo
    u = ensure_demo(db)
    assert len(u.fields) == 5
    assert db.query(Sensor).filter(Sensor.is_simulated.is_(False)).count() == 0
    r = client.post("/api/auth/login", json={"email": "demo@smartirrigation.kg", "password": "Demo12345!"})
    assert r.status_code == 200
    decisions = {f["recommendation"]["details"]["decision"] for f in client.get("/api/dashboard").json()["fields"]}
    assert {"irrigate_now", "not_needed"} <= decisions
    assert client.post("/api/demo/reset").status_code == 204
    assert client.post("/api/users/me/password", json={"current_password": "Demo12345!",
                                                       "new_password": "Another123"}).status_code == 403

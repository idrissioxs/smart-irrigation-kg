from datetime import date, datetime, timedelta

import pytest

from app.agronomy import CROPS, SOILS
from app.services import engine
from app.services.et0 import effective_rainfall, extraterrestrial_radiation, hargreaves_et0
from app.services.weather import demo_weather

NOW = datetime(2026, 7, 15, 3, 0)  # 09:00 local


def weather(et0=6.0, rain_today=0.0, rain_next=0.0, rain_day2=0.0):
    today = (NOW + timedelta(hours=6)).date()
    daily = []
    for k in range(-7, 7):
        d = today + timedelta(days=k)
        p = rain_today if k == 0 else rain_next if k == 1 else rain_day2 if k == 2 else 0.0
        daily.append({"date": d.isoformat(), "tmax": 32, "tmin": 18, "precip_mm": p, "et0_mm": et0,
                      "et0_method": "test", "is_forecast": k >= 0})
    hourly = []
    start = (NOW + timedelta(hours=6)).replace(minute=0)
    for h in range(48):
        t = start + timedelta(hours=h)
        hourly.append({"time": t.strftime("%Y-%m-%dT%H:00"), "temperature": 25, "humidity": 40,
                       "precipitation": 0.0, "wind_speed": 2.0, "et0_mm": et0 / 12 if 7 <= t.hour <= 18 else 0})
    return {"source": "test", "is_demo": False, "utc_offset_seconds": 21600, "daily": daily, "hourly": hourly}


def field(**kw):
    base = dict(crop="potato", soil_type="loam", area_ha=10, irrigation_method="furrow", flow_rate_m3h=300,
                planting_date=date(2026, 5, 16), baseline_interval_days=7, baseline_depth_mm=80, latitude=42.85)
    base.update(kw)
    return engine.FieldInput(**base)


def moist(theta, simulated=False):
    return engine.MoistureInput(theta, NOW - timedelta(minutes=10), simulated)


# ---- FAO-56 building blocks -------------------------------------------------------

def test_extraterrestrial_radiation_matches_fao56_example():
    # FAO-56 Example 8: 20°S, 3 September (J=246) -> Ra = 32.2 MJ m-2 d-1
    assert extraterrestrial_radiation(-20, 246) == pytest.approx(32.2, abs=0.2)


def test_hargreaves_reasonable_for_summer_bishkek():
    et0 = hargreaves_et0(32, 17, 42.87, 196)
    assert 5.0 < et0 < 8.0


def test_effective_rainfall_threshold():
    assert effective_rainfall(3) == 0
    assert effective_rainfall(10) == pytest.approx(8)


def test_kc_interpolation_stages():
    c = CROPS["potato"]  # 25/30/45/30, Kc 0.50/1.15/0.75
    assert engine.stage_and_kc(c, 10) == ("initial", 0.50)
    stage, kc = engine.stage_and_kc(c, 40)  # 15 of 30 dev days
    assert stage == "development" and kc == pytest.approx(0.825)
    assert engine.stage_and_kc(c, 70) == ("mid", 1.15)
    stage, kc = engine.stage_and_kc(c, 130)
    assert stage == "late" and kc == pytest.approx(0.75)


def test_root_depth_grows_to_max():
    c = CROPS["maize"]
    assert engine.root_depth(c, 1) < engine.root_depth(c, 40) < engine.root_depth(c, 70) == c.zr_max_m


# ---- decisions -------------------------------------------------------------------------

def test_dry_soil_triggers_irrigation_with_correct_volume():
    r = engine.compute(field(), weather(), NOW, moisture=moist(15.0))
    soil, zr = SOILS["loam"], r["water_status"]["root_depth_m"]
    dr = 1000 * (soil.theta_fc - 0.15) * zr
    assert r["decision"] == "irrigate_now" and r["should_irrigate"]
    assert r["net_depth_mm"] == pytest.approx(dr, abs=0.2)
    assert r["gross_depth_mm"] == pytest.approx(dr / 0.60, abs=0.3)
    assert r["volume_m3"] == pytest.approx(dr / 0.60 * 10 * 10, rel=0.01)
    assert r["duration_h"] == pytest.approx(r["volume_m3"] / 300, abs=0.1)
    assert r["recommended_start_local"] is not None


def test_wet_soil_no_irrigation():
    r = engine.compute(field(), weather(), NOW, moisture=moist(24.5))
    assert r["decision"] == "not_needed" and not r["should_irrigate"]
    assert r["volume_m3"] == 0
    assert r["days_until_needed"] is not None


def test_forecast_rain_postpones_mild_deficit():
    # onion: shallow roots -> small RAW; mild deficit + 15 mm rain tomorrow -> postpone
    f = field(crop="onion", soil_type="sandy_loam", planting_date=date(2026, 5, 27), irrigation_method="sprinkler")
    w = weather(rain_next=15.0)
    r = engine.compute(f, w, NOW, moisture=moist(20.3))
    assert r["decision"] == "postpone_rain"
    assert not r["should_irrigate"]


def test_out_of_season_and_before_planting():
    r = engine.compute(field(planting_date=date(2026, 1, 1)), weather(), NOW, moisture=moist(10))
    assert r["decision"] == "out_of_season" and not r["should_irrigate"]
    r = engine.compute(field(planting_date=date(2026, 9, 1)), weather(), NOW, moisture=moist(10))
    assert r["decision"] == "out_of_season"


def test_provenance_distinguishes_simulated_and_measured():
    r1 = engine.compute(field(), weather(), NOW, moisture=moist(15.0, simulated=True))
    r2 = engine.compute(field(), weather(), NOW, moisture=moist(15.0, simulated=False))
    p1 = next(i for i in r1["inputs"] if i["key"] == "theta")["provenance"]
    p2 = next(i for i in r2["inputs"] if i["key"] == "theta")["provenance"]
    assert (p1, p2) == ("simulated", "measured")
    assert any("СИМУЛЯТОРА" in a for a in r1["assumptions"])


def test_without_sensor_uses_water_balance_estimate():
    r = engine.compute(field(), weather(et0=7), NOW, moisture=None)
    assert r["water_status"]["depletion_provenance"] == "estimated"
    # 7 days * Kc 1.15 * 7 mm, capped at TAW
    assert r["water_status"]["depletion_mm"] == pytest.approx(min(7 * 1.15 * 7, r["water_status"]["taw_mm"]), abs=0.5)


def test_stale_moisture_reading_is_ignored():
    old = engine.MoistureInput(10.0, NOW - timedelta(hours=12), False)
    r = engine.compute(field(), weather(), NOW, moisture=old)
    assert r["water_status"]["depletion_provenance"] == "estimated"


def test_savings_estimate_is_labeled_estimate():
    r = engine.compute(field(), weather(), NOW, moisture=moist(24))
    s = r["savings"]
    assert s["provenance"] == "estimated"
    assert s["baseline_m3"] == round(7 / 7 * 80 * 10 * 10)
    assert s["savings_m3"] == s["baseline_m3"] - s["smart_m3"]


def test_drip_needs_less_gross_water_than_furrow():
    a = engine.compute(field(irrigation_method="furrow"), weather(), NOW, moisture=moist(15))
    b = engine.compute(field(irrigation_method="drip"), weather(), NOW, moisture=moist(15))
    assert b["volume_m3"] < a["volume_m3"]


def test_demo_weather_is_labeled_and_deterministic():
    w1, w2 = demo_weather(42.8, 74.3), demo_weather(42.8, 74.3)
    assert w1["is_demo"] and "ДЕМО" in w1["notes"][0]
    assert w1["daily"] == w2["daily"]

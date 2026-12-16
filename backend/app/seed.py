"""Demo account and realistic demo data. All sensor data created here is SIMULATED."""
from __future__ import annotations

import logging
import math
import random
import secrets
from datetime import date, timedelta

from sqlalchemy.orm import Session

from .agronomy import SOILS
from .config import get_settings
from .database import utcnow
from .models import Field, IrrigationEvent, Notification, Sensor, SensorReading, User
from .security import hash_device_key, hash_password, new_device_key
from .services import leaks
from .services.field_service import recommend

log = logging.getLogger("sikg.seed")

# name, crop, soil, ha, lat, lon, region, days since planting, method, flow, current theta %, sensors
DEMO_FIELDS = [
    ("Сокулук — картофель", "potato", "loam", 12.0, 42.858, 74.302, "Чуйская", 60, "furrow", 400, 15.2,
     ("soil_moisture", "temperature", "water_flow", "water_level")),
    ("Талас — фасоль", "beans", "silt_loam", 8.0, 42.523, 72.241, "Таласская", 45, "sprinkler", 300, 23.4,
     ("soil_moisture", "temperature", "water_flow")),
    ("Сузак — лук", "onion", "sandy_loam", 4.0, 40.897, 72.998, "Джалал-Абадская", 50, "sprinkler", 120, 20.1,
     ("soil_moisture", "water_flow")),
    ("Араван — хлопчатник", "cotton", "silt_loam", 15.0, 40.517, 72.502, "Ошская", 70, "drip", 150, 27.4,
     ("soil_moisture", "temperature", "water_flow", "water_level")),
    ("Иссык-Куль — яблоневый сад", "apple", "sandy_loam", 6.0, 42.652, 77.083, "Иссык-Кульская", 400, "drip", 60,
     None, ()),
]

SENSOR_NAMES = {"soil_moisture": "Датчик влажности почвы (30 см)", "temperature": "Датчик температуры воздуха",
                "water_flow": "Расходомер на входе поля", "water_level": "Уровень воды в арыке"}


def _add_sensor(db: Session, field: Field, typ: str, simulated: bool = True) -> Sensor:
    s = Sensor(field_id=field.id, type=typ, name=SENSOR_NAMES[typ], is_simulated=simulated,
               device_uid=f"{'SIM' if simulated else 'DEV'}-{typ[:4].upper()}-{secrets.token_hex(4)}",
               api_key_hash=hash_device_key(new_device_key()), sim_state={})
    db.add(s)
    db.flush()
    return s


def create_demo_data(db: Session, user: User) -> None:
    rng = random.Random(42)
    now = utcnow()
    today = date.today()
    for (name, crop, soil_key, ha, lat, lon, region, dap, method, flow, theta_now, sensors) in DEMO_FIELDS:
        f = Field(owner_id=user.id, name=name, crop=crop, soil_type=soil_key, area_ha=ha, latitude=lat, longitude=lon,
                  region=region, planting_date=today - timedelta(days=dap - 1), irrigation_method=method,
                  flow_rate_m3h=flow, baseline_interval_days=7 if method == "furrow" else 5,
                  baseline_depth_mm=90 if method == "furrow" else 45 if method == "sprinkler" else 30,
                  notes="Демо-поле: данные датчиков симулированы.")
        db.add(f)
        db.flush()
        soil = SOILS[soil_key]

        # Irrigation history over 30 days (manual records + metered recent ones)
        interval = 7 if method == "furrow" else 5
        for k in range(30, 2, -interval):
            start = now - timedelta(days=k, hours=rng.uniform(-2, 2))
            vol = ha * 10 * (85 if method == "furrow" else 40 if method == "sprinkler" else 28) * rng.uniform(0.85, 1.1)
            db.add(IrrigationEvent(field_id=f.id, started_at=start, ended_at=start + timedelta(hours=vol / flow),
                                   volume_m3=round(vol, 1), volume_source="manual" if k > 10 else "flow_meter",
                                   notes="Запись из журнала поливов (демо)"))

        sens = {t: _add_sensor(db, f, t) for t in sensors}
        if not sens:
            continue
        # 48 h of history at 30-min steps
        steps = 96
        theta_hist_start = theta_now + 2.5 if theta_now else None
        level = 160.0
        # Talas beans: a metered irrigation 2 h ago with flow 28 % above nominal (water-loss demo)
        leak_event = None
        if crop == "beans":
            leak_event = IrrigationEvent(field_id=f.id, started_at=now - timedelta(hours=2, minutes=30),
                                         ended_at=now - timedelta(minutes=30), planned_volume_m3=500,
                                         volume_m3=round(flow * 1.28 * 2, 1), volume_source="flow_meter",
                                         notes="Полив с расходомером (демо)")
            db.add(leak_event)
            db.flush()
        for i in range(steps, -1, -1):
            ts = now - timedelta(minutes=30 * i)
            frac = 1 - i / steps
            in_leak = leak_event is not None and leak_event.started_at <= ts <= leak_event.ended_at
            if "soil_moisture" in sens and theta_now is not None:
                th = theta_hist_start + (theta_now - theta_hist_start) * frac + 0.15 * math.sin(i / 5)
                th = min(soil.theta_fc * 100 + 2, th)
                db.add(SensorReading(sensor_id=sens["soil_moisture"].id, ts=ts, value=round(th, 2), is_simulated=True))
            if "temperature" in sens:
                hour = (ts + timedelta(hours=6)).hour
                t = 22 + 9 * math.sin((hour - 9) / 24 * 2 * math.pi) + rng.uniform(-0.5, 0.5)
                db.add(SensorReading(sensor_id=sens["temperature"].id, ts=ts, value=round(t, 1), is_simulated=True))
            if "water_flow" in sens:
                v = flow * 1.28 * rng.uniform(0.97, 1.03) if in_leak else 0.0
                db.add(SensorReading(sensor_id=sens["water_flow"].id, ts=ts, value=round(v, 1), is_simulated=True))
            if "water_level" in sens:
                level += 0.3 + rng.uniform(-0.4, 0.4)
                db.add(SensorReading(sensor_id=sens["water_level"].id, ts=ts, value=round(min(level, 240), 1),
                                     is_simulated=True))
        db.flush()
        for s in sens.values():
            last = (db.query(SensorReading).filter(SensorReading.sensor_id == s.id)
                    .order_by(SensorReading.ts.desc()).first())
            s.last_value, s.last_seen = last.value, last.ts
    db.flush()
    db.add(Notification(user_id=user.id, type="system", severity="info", title="Добро пожаловать в демо-режим",
                        message="Все датчики в демо-аккаунте симулированы, погода — синтетическая летняя. "
                                "Переключить погоду на реальную (Open-Meteo) можно в Настройках.",
                        link="/settings"))
    db.commit()
    for f in db.query(Field).filter(Field.owner_id == user.id).all():
        leaks.detect(db, f)
        recommend(db, f)
    db.commit()


def ensure_demo(db: Session) -> User | None:
    s = get_settings()
    if not s.seed_demo:
        return None
    user = db.query(User).filter(User.email == s.demo_email).one_or_none()
    if user:
        return user
    user = User(email=s.demo_email, password_hash=hash_password(s.demo_password), full_name="Демо Фермер",
                role="farmer", region="Чуйская", phone="+996 555 000 000", is_demo=True,
                settings={"weather_mode": "demo", "notify_irrigation": True, "notify_anomaly": True,
                          "notify_sensor": True, "notify_weather": True})
    db.add(user)
    db.flush()
    create_demo_data(db, user)
    log.info("Demo account created: %s", s.demo_email)
    return user


def reset_demo(db: Session, user: User) -> None:
    for f in list(user.fields):
        db.delete(f)
    db.query(Notification).filter(Notification.user_id == user.id).delete()
    db.flush()
    create_demo_data(db, user)

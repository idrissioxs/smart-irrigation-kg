from __future__ import annotations

import secrets
from datetime import timedelta, timezone

from fastapi import APIRouter, Depends, Header, HTTPException, Query
from sqlalchemy.orm import Session

from ..agronomy import SENSOR_TYPES
from ..database import get_db, utcnow
from ..models import Field, Sensor, SensorReading, User
from ..schemas import DeviceIngest, ReadingOut, SensorCreate, SensorCreated, SensorOut, SimulatorCommand
from ..security import device_key_matches, get_current_user, get_owned_field, hash_device_key, new_device_key
from ..services import leaks, simulator

router = APIRouter(prefix="/api", tags=["sensors", "iot"])


def _owned_sensor(sensor_id: int, user: User, db: Session) -> Sensor:
    s = db.get(Sensor, sensor_id)
    if not s or (s.field.owner_id != user.id and user.role != "admin"):
        raise HTTPException(404, "Датчик не найден")
    return s


@router.get("/sensors")
def all_sensors(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = (db.query(Sensor, Field).join(Field, Sensor.field_id == Field.id)
            .filter(Field.owner_id == user.id).order_by(Field.id, Sensor.type).all())
    now = utcnow()
    return [{**SensorOut.model_validate(s).model_dump(mode="json"), "field_name": f.name,
             "unit": SENSOR_TYPES[s.type]["unit"], "type_name": SENSOR_TYPES[s.type]["name_ru"],
             "online": bool(s.last_seen and now - s.last_seen < timedelta(minutes=15)),
             "sim_state": s.sim_state if s.is_simulated else None} for s, f in rows]


@router.get("/fields/{field_id}/sensors", response_model=list[SensorOut])
def field_sensors(field_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return get_owned_field(field_id, user, db).sensors


@router.post("/fields/{field_id}/sensors", response_model=SensorCreated, status_code=201)
def create_sensor(field_id: int, data: SensorCreate, user: User = Depends(get_current_user),
                  db: Session = Depends(get_db)):
    f = get_owned_field(field_id, user, db)
    key = new_device_key()
    s = Sensor(field_id=f.id, type=data.type, name=data.name, is_simulated=data.is_simulated,
               device_uid=f"{'SIM' if data.is_simulated else 'DEV'}-{data.type[:4].upper()}-{secrets.token_hex(4)}",
               api_key_hash=hash_device_key(key), sim_state={})
    db.add(s)
    db.commit()
    return {**SensorOut.model_validate(s).model_dump(), "api_key": key}


@router.post("/sensors/{sensor_id}/rotate-key")
def rotate_key(sensor_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    s = _owned_sensor(sensor_id, user, db)
    key = new_device_key()
    s.api_key_hash = hash_device_key(key)
    db.commit()
    return {"device_uid": s.device_uid, "api_key": key}


@router.delete("/sensors/{sensor_id}", status_code=204)
def delete_sensor(sensor_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    s = _owned_sensor(sensor_id, user, db)
    db.delete(s)
    db.commit()


@router.get("/sensors/{sensor_id}/readings", response_model=list[ReadingOut])
def readings(sensor_id: int, hours: float = Query(24, gt=0, le=24 * 31), user: User = Depends(get_current_user),
             db: Session = Depends(get_db)):
    s = _owned_sensor(sensor_id, user, db)
    since = utcnow() - timedelta(hours=hours)
    rows = (db.query(SensorReading).filter(SensorReading.sensor_id == s.id, SensorReading.ts >= since)
            .order_by(SensorReading.ts).all())
    if len(rows) > 600:  # downsample for charts
        step = len(rows) // 600 + 1
        rows = rows[::step] + [rows[-1]]
    return rows


# ---- IoT ingestion (physical devices) ------------------------------------------

@router.post("/iot/readings", status_code=202, tags=["iot"])
def ingest(data: DeviceIngest, x_device_key: str = Header(..., alias="X-Device-Key"), db: Session = Depends(get_db)):
    """Endpoint for real sensors / gateways (ESP32, LoRaWAN bridge, etc.).

    Auth: per-device key in the ``X-Device-Key`` header (shown once when the sensor is created).
    Body: ``{"device_uid": "...", "readings": [{"value": 23.4, "ts": "2026-07-01T05:00:00Z"}]}``.
    """
    s = db.query(Sensor).filter(Sensor.device_uid == data.device_uid).one_or_none()
    if not s or not device_key_matches(x_device_key, s.api_key_hash):
        raise HTTPException(401, "Неверный device_uid или ключ устройства")
    if s.is_simulated:
        raise HTTPException(409, "Это симулированный датчик; данные от устройств не принимаются")
    spec = SENSOR_TYPES[s.type]
    now = utcnow()
    accepted, rejected = 0, []
    for i, r in enumerate(data.readings):
        ts = r.ts.astimezone(timezone.utc).replace(tzinfo=None) if r.ts and r.ts.tzinfo else (r.ts or now)
        if not (spec["min"] <= r.value <= spec["max"]):
            rejected.append({"index": i, "reason": f"значение вне диапазона {spec['min']}…{spec['max']}"})
            continue
        if ts > now + timedelta(minutes=5) or ts < now - timedelta(days=30):
            rejected.append({"index": i, "reason": "некорректная метка времени"})
            continue
        db.add(SensorReading(sensor_id=s.id, ts=ts, value=r.value, is_simulated=False))
        if not s.last_seen or ts >= s.last_seen:
            s.last_seen, s.last_value = ts, r.value
        accepted += 1
    db.flush()
    leaks.detect(db, s.field)
    db.commit()
    return {"accepted": accepted, "rejected": rejected}


# ---- simulator control -----------------------------------------------------------

@router.post("/fields/{field_id}/simulator")
def simulator_command(field_id: int, cmd: SimulatorCommand, user: User = Depends(get_current_user),
                      db: Session = Depends(get_db)):
    f = get_owned_field(field_id, user, db)
    if not any(s.is_simulated for s in f.sensors):
        raise HTTPException(400, "У поля нет симулированных датчиков")
    try:
        return simulator.command(db, f, cmd.action, cmd.value)
    except ValueError as e:
        db.rollback()
        raise HTTPException(400, str(e))

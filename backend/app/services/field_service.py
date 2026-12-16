"""Glue between DB records and the pure irrigation engine."""
from __future__ import annotations

from datetime import datetime, timedelta

from sqlalchemy.orm import Session

from ..database import utcnow
from ..models import Field, IrrigationEvent, Recommendation, Sensor, SensorReading, User
from . import engine
from .notifications import notify
from .weather import get_weather


def weather_mode(user: User) -> str:
    return (user.settings or {}).get("weather_mode", "live")


def field_weather(db: Session, field: Field) -> dict:
    return get_weather(db, field.latitude, field.longitude, weather_mode(field.owner))


def sensor_of(field: Field, type_: str) -> Sensor | None:
    # Prefer a real device over a simulated one when both exist
    cands = [s for s in field.sensors if s.type == type_]
    cands.sort(key=lambda s: (s.is_simulated, -(s.last_seen.timestamp() if s.last_seen else 0)))
    return cands[0] if cands else None


def latest_reading(db: Session, sensor: Sensor | None) -> SensorReading | None:
    if not sensor:
        return None
    return (db.query(SensorReading).filter(SensorReading.sensor_id == sensor.id)
            .order_by(SensorReading.ts.desc()).first())


def active_irrigation(db: Session, field: Field) -> IrrigationEvent | None:
    return (db.query(IrrigationEvent)
            .filter(IrrigationEvent.field_id == field.id, IrrigationEvent.ended_at.is_(None))
            .order_by(IrrigationEvent.started_at.desc()).first())


def run_engine(db: Session, field: Field, weather: dict | None = None, now: datetime | None = None) -> dict:
    now = now or utcnow()
    weather = weather or field_weather(db, field)
    offset = timedelta(seconds=int(weather.get("utc_offset_seconds", 21600)))
    m_sensor = sensor_of(field, "soil_moisture")
    m = latest_reading(db, m_sensor)
    moisture = engine.MoistureInput(m.value, m.ts, m.is_simulated) if m else None
    t = latest_reading(db, sensor_of(field, "temperature"))
    evs = (db.query(IrrigationEvent).filter(IrrigationEvent.field_id == field.id,
                                            IrrigationEvent.started_at >= now - timedelta(days=10)).all())
    ea = engine.IRRIGATION_METHODS[field.irrigation_method]["efficiency"]
    irr = [engine.IrrigationInput(day=(e.started_at + offset).date(),
                                  net_mm=((e.volume_m3 or e.planned_volume_m3 or 0) * ea) / (field.area_ha * 10))
           for e in evs]
    fi = engine.FieldInput(
        crop=field.crop, soil_type=field.soil_type, area_ha=field.area_ha,
        irrigation_method=field.irrigation_method, flow_rate_m3h=field.flow_rate_m3h,
        planting_date=field.planting_date, baseline_interval_days=field.baseline_interval_days,
        baseline_depth_mm=field.baseline_depth_mm, latitude=field.latitude,
    )
    result = engine.compute(fi, weather, now, moisture=moisture, irrigations=irr,
                            air_temp_sensor=t.value if t and (now - t.ts) < timedelta(hours=3) else None)
    active = active_irrigation(db, field)
    if active:
        result["irrigation_in_progress"] = True
        result["summary"] = "Идёт полив. " + result["summary"]
    return result


def _parse_local(iso: str | None, offset: timedelta) -> datetime | None:
    return datetime.fromisoformat(iso) - offset if iso else None


def save_recommendation(db: Session, field: Field, result: dict, weather: dict) -> Recommendation:
    offset = timedelta(seconds=int(weather.get("utc_offset_seconds", 21600)))
    rec = Recommendation(
        field_id=field.id,
        should_irrigate=result["should_irrigate"],
        urgency=result["urgency"],
        net_depth_mm=result["net_depth_mm"],
        gross_depth_mm=result["gross_depth_mm"],
        volume_m3=result["volume_m3"],
        duration_h=result.get("duration_h"),
        recommended_start=_parse_local(result.get("recommended_start_local"), offset),
        next_check_at=_parse_local(result.get("next_check_local"), offset),
        summary=result["summary"],
        details=result,
    )
    db.add(rec)
    db.flush()
    if result["should_irrigate"] and not result.get("irrigation_in_progress"):
        notify(db, field.owner, type="irrigation",
               severity="critical" if result["urgency"] == "high" else "warning",
               title=f"Полив: {field.name}", message=result["summary"], field_id=field.id,
               link=f"/irrigation?field={field.id}", dedupe_key=f"irr:{field.id}:{result['decision']}")
    elif result["decision"] == "postpone_rain":
        notify(db, field.owner, type="weather", severity="info", title=f"Ожидается дождь: {field.name}",
               message=result["summary"], field_id=field.id, link=f"/weather?field={field.id}",
               dedupe_key=f"rain:{field.id}", dedupe_hours=24)
    return rec


def recommend(db: Session, field: Field, force: bool = True) -> Recommendation:
    """Compute and store a recommendation (or reuse one from the last 5 minutes)."""
    if not force:
        last = (db.query(Recommendation).filter(Recommendation.field_id == field.id)
                .order_by(Recommendation.created_at.desc()).first())
        if last and utcnow() - last.created_at < timedelta(minutes=5):
            return last
    weather = field_weather(db, field)
    result = run_engine(db, field, weather)
    rec = save_recommendation(db, field, result, weather)
    db.commit()
    return rec

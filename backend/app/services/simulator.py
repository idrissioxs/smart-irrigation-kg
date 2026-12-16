"""IoT sensor simulator.

Produces readings for sensors flagged ``is_simulated``. Every reading it writes has
``is_simulated=True``; the UI labels these as simulated. Physics is deliberately simple:

* soil moisture falls by ETc (Kc x ET0 / 24 per simulated hour) spread over the root
  zone, and rises during irrigation by Q x Ea / area;
* flow equals nominal capacity during irrigation (plus injected leak factor);
* canal/reservoir level falls while water is drawn and recovers slowly otherwise;
* temperature follows the (live or demo) weather with noise.

Time is accelerated by SIMULATOR_TIME_SCALE so changes are visible in a demo.
"""
from __future__ import annotations

import asyncio
import logging
import random
from datetime import datetime, timedelta

from sqlalchemy.orm import Session

from ..agronomy import CROPS, IRRIGATION_METHODS, SOILS
from ..config import get_settings
from ..database import SessionLocal, utcnow
from ..models import Field, IrrigationEvent, Sensor, SensorReading
from . import leaks
from .engine import root_depth, stage_and_kc
from .field_service import active_irrigation, field_weather
from .notifications import notify

log = logging.getLogger("sikg.simulator")


def _kc_zr(field: Field, today) -> tuple[float, float]:
    crop = CROPS[field.crop]
    dap = (today - field.planting_date).days + 1 if field.planting_date else None
    kc = crop.kc_mid if not dap or dap < 1 or dap > crop.season_days else stage_and_kc(crop, dap)[1]
    return kc, root_depth(crop, dap if dap and dap > 0 else None)


def _write(db: Session, s: Sensor, value: float, ts: datetime) -> None:
    db.add(SensorReading(sensor_id=s.id, ts=ts, value=round(value, 2), is_simulated=True))
    s.last_value, s.last_seen = round(value, 2), ts


def tick_field(db: Session, field: Field, dt_real_s: float, now: datetime | None = None) -> dict:
    """Advance the simulation of one field by dt_real_s real seconds."""
    s_cfg = get_settings()
    now = now or utcnow()
    sims = [s for s in field.sensors if s.is_simulated]
    if not sims:
        return {"field_id": field.id, "updated": 0}
    dt_h = dt_real_s * s_cfg.simulator_time_scale / 3600  # simulated hours
    weather = field_weather(db, field)
    offset = timedelta(seconds=int(weather.get("utc_offset_seconds", 21600)))
    today = (now + offset).date()
    day = next((d for d in weather.get("daily", []) if d["date"] == today.isoformat()), None)
    et0_day = float(day["et0_mm"]) if day and day.get("et0_mm") is not None else 4.0
    kc, zr = _kc_zr(field, today)
    soil = SOILS[field.soil_type]
    ea = IRRIGATION_METHODS[field.irrigation_method]["efficiency"]
    event = active_irrigation(db, field)
    rng = random.Random()
    updated = 0

    flow_s = next((s for s in sims if s.type == "water_flow"), None)
    leak = float((flow_s.sim_state or {}).get("leak_factor", 0)) if flow_s else 0.0
    idle_leak = float((flow_s.sim_state or {}).get("idle_leak_m3h", 0)) if flow_s else 0.0
    delivered_m3h = field.flow_rate_m3h if event else 0.0  # reaches the field

    for s in sims:
        st = dict(s.sim_state or {})
        if st.get("offline"):
            continue
        if s.type == "soil_moisture":
            theta = (s.last_value if s.last_value is not None else soil.theta_fc * 100 * 0.8) / 100
            loss_mm = kc * et0_day / 24 * dt_h
            gain_mm = delivered_m3h * ea / (field.area_ha * 10) * dt_h
            theta += (gain_mm - loss_mm) / (1000 * zr)
            theta = min(soil.theta_fc + 0.03, max(soil.theta_wp - 0.01, theta))
            if theta > soil.theta_fc and not event:  # drainage back to field capacity
                theta = max(soil.theta_fc, theta - 0.01 * dt_h)
            _write(db, s, theta * 100 + rng.uniform(-0.15, 0.15), now)
        elif s.type == "water_flow":
            if event:
                v = delivered_m3h * (1 + leak) * rng.uniform(0.97, 1.03)
            else:
                v = idle_leak * rng.uniform(0.9, 1.1) if idle_leak else 0.0
            _write(db, s, v, now)
            if event and v > 0:
                event.volume_m3 = round((event.volume_m3 or 0) + v * dt_h, 2)
                event.volume_source = "flow_meter"
        elif s.type == "water_level":
            lvl = s.last_value if s.last_value is not None else 150.0
            lvl += (-6.0 if event else 1.5) * dt_h + (-2.0 * dt_h if st.get("level_leak") else 0)
            _write(db, s, min(250.0, max(0.0, lvl)) + rng.uniform(-0.3, 0.3), now)
            if lvl < 40:
                notify(db, field.owner, type="sensor", severity="warning", title=f"Низкий уровень воды: {field.name}",
                       message=f"Уровень в канале/водоёме {lvl:.0f} см [симуляция].", field_id=field.id,
                       link=f"/sensors?field={field.id}", dedupe_key=f"lvl:{field.id}")
        elif s.type == "temperature":
            t = weather.get("current", {}).get("temperature")
            _write(db, s, (t if t is not None else 25.0) + rng.uniform(-0.6, 0.6), now)
        updated += 1

    # Auto-stop an irrigation once the planned volume has been delivered
    if event and event.planned_volume_m3 and flow_s:
        delivered = (event.volume_m3 or 0) / (1 + leak)
        if delivered >= event.planned_volume_m3:
            event.ended_at = now
            notify(db, field.owner, type="irrigation", severity="info", title=f"Полив завершён: {field.name}",
                   message=f"Подано {event.volume_m3:.0f} м³ по счётчику [симуляция].", field_id=field.id,
                   link=f"/fields/{field.id}")
    db.flush()
    leaks.detect(db, field, now)
    return {"field_id": field.id, "updated": updated, "simulated_hours": round(dt_h, 2)}


def check_offline(db: Session, now: datetime | None = None) -> None:
    now = now or utcnow()
    limit = timedelta(seconds=max(900, get_settings().simulator_interval_s * 4))
    for s in db.query(Sensor).all():
        if s.last_seen and now - s.last_seen > limit:
            notify(db, s.field.owner, type="sensor", severity="warning", title=f"Датчик не передаёт данные",
                   message=f"«{s.name}» ({s.field.name}) — нет данных с {s.last_seen:%d.%m %H:%M} UTC."
                           + (" [симулированный датчик]" if s.is_simulated else ""),
                   field_id=s.field_id, link=f"/sensors?field={s.field_id}", dedupe_key=f"off:{s.id}",
                   dedupe_hours=24)


def command(db: Session, field: Field, action: str, value: float | None) -> dict:
    """Manual control of the simulator (demo scenario)."""
    sims = {s.type: s for s in field.sensors if s.is_simulated}
    now = utcnow()
    if action == "set_moisture":
        s = sims.get("soil_moisture")
        if not s or value is None:
            raise ValueError("Нет симулированного датчика влажности или не задано значение")
        if not 0 <= value <= 60:
            raise ValueError("Влажность должна быть в диапазоне 0–60 %")
        _write(db, s, value, now)
    elif action == "start_irrigation":
        if active_irrigation(db, field):
            raise ValueError("Полив уже идёт")
        db.add(IrrigationEvent(field_id=field.id, started_at=now, planned_volume_m3=value,
                               volume_m3=0, volume_source="flow_meter", notes="Запущено из симулятора"))
    elif action == "stop_irrigation":
        ev = active_irrigation(db, field)
        if not ev:
            raise ValueError("Сейчас полив не идёт")
        ev.ended_at = now
    elif action == "inject_leak":
        s = sims.get("water_flow")
        if not s:
            raise ValueError("Нет симулированного расходомера")
        st = dict(s.sim_state or {})
        if active_irrigation(db, field):
            st["leak_factor"] = value if value is not None else 0.35
        else:
            st["idle_leak_m3h"] = value if value is not None else max(3.0, round(0.05 * field.flow_rate_m3h, 1))
        s.sim_state = st
    elif action == "clear_faults":
        for s in sims.values():
            s.sim_state = {}
    elif action == "sensor_offline":
        s = sims.get("soil_moisture") or next(iter(sims.values()), None)
        if not s:
            raise ValueError("Нет симулированных датчиков")
        s.sim_state = {**(s.sim_state or {}), "offline": True}
    elif action == "tick":
        pass
    db.flush()
    res = tick_field(db, field, get_settings().simulator_interval_s, now + timedelta(seconds=1)) \
        if action != "set_moisture" else {"field_id": field.id}
    db.commit()
    return {"ok": True, "action": action, **res}


async def run_forever(stop: asyncio.Event) -> None:
    s = get_settings()
    log.info("Simulator started: every %ss, time scale x%s", s.simulator_interval_s, s.simulator_time_scale)
    while not stop.is_set():
        try:
            await asyncio.wait_for(stop.wait(), timeout=s.simulator_interval_s)
        except asyncio.TimeoutError:
            pass
        if stop.is_set():
            break
        try:
            await asyncio.to_thread(_tick_all, s.simulator_interval_s)
        except Exception:  # keep the loop alive; errors are logged
            log.exception("Simulator tick failed")


def _tick_all(dt: float) -> None:
    db = SessionLocal()
    try:
        ids = [fid for (fid,) in db.query(Sensor.field_id).filter(Sensor.is_simulated.is_(True)).distinct()]
        for fid in ids:
            f = db.get(Field, fid)
            if f:
                tick_field(db, f, dt)
        check_offline(db)
        db.commit()
    finally:
        db.close()

"""Water-loss (possible leak) detection.

Rule-based detectors over flow / level / soil-moisture readings. Each produces an
*anomaly with a heuristic confidence score* (0..1). An anomaly is never reported as
a confirmed leak: confirmation requires an on-site inspection or additional meters.

Detectors
  flow_excess     metered flow during irrigation > nominal capacity by >= 20 %
  flow_deficit    metered flow during irrigation < nominal by >= 30 % (upstream loss / blockage)
  flow_idle       flow registered while no irrigation session is active
  flow_unstable   coefficient of variation of flow during a session > 25 %
  level_drop_idle reservoir/canal level falling while no water is drawn
  low_soil_response  soil moisture rose much less than the metered volume implies
"""
from __future__ import annotations

import statistics
from datetime import datetime, timedelta

from sqlalchemy.orm import Session

from ..agronomy import IRRIGATION_METHODS, SOILS
from ..config import get_settings
from ..database import utcnow
from ..models import Anomaly, Field, IrrigationEvent, SensorReading
from .engine import root_depth
from .notifications import notify

WINDOW = timedelta(hours=3)
CHECK_ADVICE = ("Это предупреждение, а не подтверждённая утечка. Рекомендуется проверка на месте: осмотрите "
                "канал/трубопровод и соединения, сверьте показания счётчика вручную.")


def _readings(db: Session, sensor_id: int, since: datetime) -> list[SensorReading]:
    return (db.query(SensorReading).filter(SensorReading.sensor_id == sensor_id, SensorReading.ts >= since)
            .order_by(SensorReading.ts).all())


def _in_event(ts: datetime, events: list[IrrigationEvent], now: datetime) -> bool:
    return any(e.started_at <= ts <= (e.ended_at or now) for e in events)


MAX_GAP_H = 2.0  # do not integrate across gaps longer than this (sensor offline / sparse history)


def _hours(a: datetime, b: datetime, simulated: bool) -> float:
    """Hours represented by the gap between two consecutive readings.

    Simulator ticks (a few seconds/minutes apart in real time) each represent one accelerated step
    (simulator_interval_s x simulator_time_scale). Seeded history and real sensors use real time.
    Gaps are capped so an offline period is not integrated as continuous flow."""
    h = (b - a).total_seconds() / 3600
    if simulated and h < 5 / 60:
        cfg = get_settings()
        h = cfg.simulator_interval_s * cfg.simulator_time_scale / 3600
    return min(h, MAX_GAP_H)


def _integrate(readings: list[SensorReading], simulated: bool) -> float:
    return sum(r.value * _hours(a.ts, r.ts, simulated) for a, r in zip(readings, readings[1:]))


def _confidence(deviation: float, n: int, base: float = 0.35) -> float:
    """Heuristic: grows with deviation magnitude and with the number of samples."""
    return round(min(0.95, (base + min(abs(deviation), 1.0) * 0.6) * min(1.0, n / 6)), 2)


def detect(db: Session, field: Field, now: datetime | None = None) -> list[Anomaly]:
    now = now or utcnow()
    since = now - WINDOW
    found: list[dict] = []
    events = (db.query(IrrigationEvent).filter(IrrigationEvent.field_id == field.id,
              (IrrigationEvent.ended_at.is_(None)) | (IrrigationEvent.ended_at >= since)).all())
    flow_s = next((s for s in field.sensors if s.type == "water_flow"), None)
    level_s = next((s for s in field.sensors if s.type == "water_level"), None)
    moist_s = next((s for s in field.sensors if s.type == "soil_moisture"), None)
    nominal = field.flow_rate_m3h

    flow = _readings(db, flow_s.id, since) if flow_s else []
    sim = bool(flow_s and flow_s.is_simulated)
    during = [r for r in flow if _in_event(r.ts, events, now)]
    idle = [r for r in flow if not _in_event(r.ts, events, now)]

    if len(during) >= 3:
        vals = [r.value for r in during]
        med = statistics.median(vals)
        dev = (med - nominal) / nominal
        # Prefer the metered volume recorded on the irrigation sessions; integrate readings otherwise.
        recorded = [e.volume_m3 for e in events if e.volume_m3 and e.volume_source == "flow_meter"]
        metered = (sum(recorded) if recorded
                   else _integrate(during, sim))
        if dev >= 0.20:
            loss = metered * dev / (1 + dev)
            found.append(dict(
                kind="flow_excess", confidence=_confidence(dev, len(during)), expected_value=nominal,
                actual_value=round(med, 1), unit="м³/ч", estimated_loss_m3=round(loss, 1),
                title="Расход выше ожидаемого во время полива",
                description=(f"Счётчик показывает {med:.0f} м³/ч при номинальной подаче {nominal:.0f} м³/ч "
                             f"(+{dev * 100:.0f} %). Возможны потери воды между счётчиком и полем "
                             f"(ориентировочно {loss:.0f} м³ за наблюдаемый период). {CHECK_ADVICE}"),
                details={"samples": len(during), "deviation_pct": round(dev * 100, 1),
                         "metered_m3": round(metered, 1), "method": "медиана расхода vs номинал"}))
        elif dev <= -0.30:
            found.append(dict(
                kind="flow_deficit", confidence=_confidence(dev, len(during), 0.25), expected_value=nominal,
                actual_value=round(med, 1), unit="м³/ч", estimated_loss_m3=None,
                title="Расход ниже номинального",
                description=(f"Во время полива поступает {med:.0f} м³/ч вместо {nominal:.0f} м³/ч "
                             f"({dev * 100:.0f} %). Возможны потери выше по каналу, засор или низкое давление. "
                             f"Полив займёт больше времени. {CHECK_ADVICE}"),
                details={"samples": len(during), "deviation_pct": round(dev * 100, 1)}))
        if med > 0 and len(vals) >= 4:
            cv = statistics.pstdev(vals) / statistics.mean(vals)
            if cv > 0.25:
                found.append(dict(
                    kind="flow_unstable", confidence=_confidence(cv, len(vals), 0.2), expected_value=None,
                    actual_value=round(cv * 100, 1), unit="% CV", estimated_loss_m3=None,
                    title="Нестабильный расход воды",
                    description=(f"Коэффициент вариации расхода {cv * 100:.0f} % — резкие скачки подачи. "
                                 f"Возможны прорывы, перебои насоса или неисправность счётчика. {CHECK_ADVICE}"),
                    details={"samples": len(vals)}))

    # Trailing streak of non-zero idle readings: a fresh leak must not be diluted by older zero readings.
    idle_threshold = max(0.5, 0.01 * nominal)  # meter noise floor
    idle_flow: list[SensorReading] = []
    for r in reversed(idle):
        if r.value <= idle_threshold:
            break
        idle_flow.insert(0, r)
    if len(idle_flow) >= 3:
        mean = statistics.mean(r.value for r in idle_flow)
        loss = _integrate(idle_flow, sim)
        found.append(dict(
            kind="flow_idle", confidence=_confidence(mean / nominal + 0.3, len(idle_flow), 0.4),
            expected_value=0.0, actual_value=round(mean, 1), unit="м³/ч", estimated_loss_m3=round(loss, 1),
            title="Расход воды вне сеанса полива",
            description=(f"Счётчик фиксирует ~{mean:.1f} м³/ч, хотя полив не ведётся. Возможна утечка, "
                         f"незакрытая задвижка или несанкционированный отбор "
                         f"(~{loss:.0f} м³ за период наблюдения). {CHECK_ADVICE}"),
            details={"samples": len(idle_flow)}))

    if level_s:
        lv = _readings(db, level_s.id, since)
        no_draw = [r for r in lv if not _in_event(r.ts, events, now)]
        if len(no_draw) >= 4 and not idle_flow:
            drop = no_draw[0].value - no_draw[-1].value
            if drop >= 5:
                found.append(dict(
                    kind="level_drop_idle", confidence=_confidence(drop / 30, len(no_draw), 0.3),
                    expected_value=round(no_draw[0].value, 1), actual_value=round(no_draw[-1].value, 1),
                    unit="см", estimated_loss_m3=None,
                    title="Уровень воды падает без водоотбора",
                    description=(f"Уровень снизился на {drop:.0f} см без зарегистрированного расхода. "
                                 f"Возможна фильтрация из водоёма/канала или отбор в обход счётчика. "
                                 f"{CHECK_ADVICE}"),
                    details={"samples": len(no_draw)}))

    # Soil response to a finished irrigation (needs a moisture probe and a metered volume)
    finished = [e for e in events if e.ended_at and e.volume_m3 and e.volume_source == "flow_meter"]
    if moist_s and finished:
        e = max(finished, key=lambda x: x.ended_at)
        before = (db.query(SensorReading).filter(SensorReading.sensor_id == moist_s.id,
                  SensorReading.ts <= e.started_at).order_by(SensorReading.ts.desc()).first())
        after = (db.query(SensorReading).filter(SensorReading.sensor_id == moist_s.id,
                 SensorReading.ts >= e.ended_at).order_by(SensorReading.ts).first())
        if before and after:
            soil = SOILS[field.soil_type]
            zr = root_depth_for(field)
            stored_m3 = max(0.0, (after.value - before.value) / 100) * zr * 1000 * field.area_ha * 10
            ea = IRRIGATION_METHODS[field.irrigation_method]["efficiency"]
            ratio = stored_m3 / e.volume_m3
            near_fc = after.value / 100 >= soil.theta_fc - 0.01
            if ratio < 0.6 * ea and not near_fc:
                found.append(dict(
                    kind="low_soil_response", confidence=0.5, expected_value=round(e.volume_m3 * ea, 0),
                    actual_value=round(stored_m3, 0), unit="м³",
                    estimated_loss_m3=round(e.volume_m3 * ea - stored_m3, 0),
                    title="Слабая реакция влажности почвы на полив",
                    description=(f"По счётчику подано {e.volume_m3:.0f} м³, ожидалось накопление ~"
                                 f"{e.volume_m3 * ea:.0f} м³ в корневой зоне, датчик показывает ~{stored_m3:.0f} м³. "
                                 f"Возможны сброс, сток или неравномерный полив; датчик может стоять "
                                 f"нерепрезентативно. {CHECK_ADVICE}"),
                    details={"event_id": e.id, "ratio": round(ratio, 2)}))

    return [_upsert(db, field, f, sim) for f in found]


def root_depth_for(field: Field) -> float:
    from ..agronomy import CROPS
    from datetime import date
    crop = CROPS[field.crop]
    dap = (date.today() - field.planting_date).days + 1 if field.planting_date else None
    return root_depth(crop, dap)


def _upsert(db: Session, field: Field, f: dict, simulated: bool) -> Anomaly:
    existing = (db.query(Anomaly).filter(Anomaly.field_id == field.id, Anomaly.kind == f["kind"],
                Anomaly.status.in_(["open", "acknowledged"]),
                Anomaly.detected_at >= utcnow() - timedelta(hours=12)).first())
    if existing:
        for k in ("confidence", "expected_value", "actual_value", "estimated_loss_m3", "description", "details"):
            setattr(existing, k, f[k] if k in f else getattr(existing, k))
        return existing
    a = Anomaly(field_id=field.id, is_simulated_data=simulated, **f)
    db.add(a)
    db.flush()
    level = "высокая" if a.confidence >= 0.7 else "средняя" if a.confidence >= 0.45 else "низкая"
    notify(db, field.owner, type="anomaly", severity="critical" if a.confidence >= 0.7 else "warning",
           title=f"{a.title}: {field.name}",
           message=f"Уверенность: {level} ({a.confidence:.0%}). " + a.description.split(". ")[0] + "."
                   + (" [симулированные данные]" if simulated else ""),
           field_id=field.id, link=f"/water-loss?anomaly={a.id}", dedupe_key=f"anom:{field.id}:{a.kind}")
    return a

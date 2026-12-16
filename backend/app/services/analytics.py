"""Water-usage analytics. Applied volumes come from irrigation records (flow meter or
manual entry); baseline volumes are estimates from the farmer's stated practice."""
from __future__ import annotations

from collections import defaultdict
from datetime import timedelta

from sqlalchemy.orm import Session

from ..agronomy import CROPS, IRRIGATION_METHODS
from ..database import utcnow
from ..models import Anomaly, Field, IrrigationEvent, User

OFFSET = timedelta(hours=6)  # Asia/Bishkek


def usage(db: Session, user: User, days: int = 30, field_id: int | None = None) -> dict:
    now = utcnow()
    since = now - timedelta(days=days)
    q = db.query(Field).filter(Field.owner_id == user.id)
    if field_id:
        q = q.filter(Field.id == field_id)
    fields = q.all()
    ids = [f.id for f in fields]
    events = (db.query(IrrigationEvent).filter(IrrigationEvent.field_id.in_(ids),
              IrrigationEvent.started_at >= since).all()) if ids else []

    by_day: dict[str, dict[str, float]] = defaultdict(lambda: defaultdict(float))
    per_field: dict[int, dict] = {}
    for f in fields:
        base = days / f.baseline_interval_days * f.baseline_depth_mm * f.area_ha * 10
        per_field[f.id] = {"field_id": f.id, "name": f.name, "crop": CROPS[f.crop].name_ru, "area_ha": f.area_ha,
                           "applied_m3": 0.0, "metered_m3": 0.0, "manual_m3": 0.0, "events": 0,
                           "baseline_m3": round(base), "method": IRRIGATION_METHODS[f.irrigation_method]["name_ru"]}
    for e in events:
        vol = e.volume_m3 if e.volume_m3 is not None else (e.planned_volume_m3 or 0)
        day = (e.started_at + OFFSET).date().isoformat()
        name = per_field[e.field_id]["name"]
        by_day[day][name] += vol
        pf = per_field[e.field_id]
        pf["applied_m3"] += vol
        pf["events"] += 1
        if e.volume_source == "flow_meter":
            pf["metered_m3"] += vol
        else:
            pf["manual_m3"] += vol

    series = []
    for k in range(days, -1, -1):
        d = ((now + OFFSET).date() - timedelta(days=k)).isoformat()
        row = {"date": d, "total": round(sum(by_day[d].values()), 1)}
        row.update({n: round(v, 1) for n, v in by_day[d].items()})
        series.append(row)

    loss = (db.query(Anomaly).filter(Anomaly.field_id.in_(ids), Anomaly.detected_at >= since).all()) if ids else []
    total_applied = sum(p["applied_m3"] for p in per_field.values())
    total_base = sum(p["baseline_m3"] for p in per_field.values())
    total_area = sum(f.area_ha for f in fields)
    for p in per_field.values():
        p["applied_m3"] = round(p["applied_m3"], 1)
        p["metered_m3"] = round(p["metered_m3"], 1)
        p["manual_m3"] = round(p["manual_m3"], 1)
        p["per_ha_m3"] = round(p["applied_m3"] / p["area_ha"], 1) if p["area_ha"] else 0
        p["vs_baseline_pct"] = round((p["baseline_m3"] - p["applied_m3"]) / p["baseline_m3"] * 100, 1) \
            if p["baseline_m3"] else None
    return {
        "period_days": days,
        "fields": list(per_field.values()),
        "series": series,
        "field_names": [f.name for f in fields],
        "totals": {
            "applied_m3": round(total_applied, 1),
            "baseline_m3": round(total_base),
            "difference_m3": round(total_base - total_applied),
            "difference_pct": round((total_base - total_applied) / total_base * 100, 1) if total_base else None,
            "area_ha": round(total_area, 2),
            "per_ha_m3": round(total_applied / total_area, 1) if total_area else 0,
            "events": len(events),
            "possible_loss_m3": round(sum(a.estimated_loss_m3 or 0 for a in loss if a.status != "false_alarm"), 1),
            "anomalies": len(loss),
        },
        "notes": [
            "Фактический объём — по расходомеру (если есть) или по записи о поливе.",
            "Базовый сценарий — оценка по указанной вами текущей практике (интервал и норма полива), "
            "а не измерение.",
        ],
    }

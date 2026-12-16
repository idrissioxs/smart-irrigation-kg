from __future__ import annotations

from datetime import timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from ..agronomy import SENSOR_TYPES
from ..database import get_db, utcnow
from ..models import Field, IrrigationEvent, Recommendation, Sensor, User
from ..schemas import (FieldCreate, FieldOut, FieldUpdate, IrrigationCreate, IrrigationOut, RecommendationOut)
from ..security import get_current_user, get_owned_field, hash_device_key, new_device_key
from ..services import field_service
from ..services.field_service import active_irrigation, latest_reading

router = APIRouter(prefix="/api", tags=["fields", "irrigation"])


def _naive_utc(dt):
    if dt.tzinfo is not None:
        dt = dt.astimezone(timezone.utc).replace(tzinfo=None)
    return dt


@router.get("/fields", response_model=list[FieldOut])
def list_fields(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return db.query(Field).filter(Field.owner_id == user.id).order_by(Field.id).all()


@router.post("/fields", response_model=FieldOut, status_code=201)
def create_field(data: FieldCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    payload = data.model_dump(exclude={"with_simulated_sensors"})
    f = Field(owner_id=user.id, **payload)
    db.add(f)
    db.flush()
    if data.with_simulated_sensors:
        import secrets
        for t in SENSOR_TYPES:
            db.add(Sensor(field_id=f.id, type=t, name=f"{SENSOR_TYPES[t]['name_ru']} (симулятор)", is_simulated=True,
                          device_uid=f"SIM-{t[:4].upper()}-{secrets.token_hex(4)}",
                          api_key_hash=hash_device_key(new_device_key()), sim_state={}))
    db.commit()
    return f


@router.get("/fields/{field_id}", response_model=FieldOut)
def get_field(field_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return get_owned_field(field_id, user, db)


@router.patch("/fields/{field_id}", response_model=FieldOut)
def update_field(field_id: int, data: FieldUpdate, user: User = Depends(get_current_user),
                 db: Session = Depends(get_db)):
    f = get_owned_field(field_id, user, db)
    for k, v in data.model_dump(exclude_unset=True).items():
        setattr(f, k, v)
    db.commit()
    return f


@router.delete("/fields/{field_id}", status_code=204)
def delete_field(field_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    f = get_owned_field(field_id, user, db)
    db.delete(f)
    db.commit()


@router.get("/fields/{field_id}/overview")
def field_overview(field_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    f = get_owned_field(field_id, user, db)
    latest = {}
    for s in f.sensors:
        r = latest_reading(db, s)
        if r and (s.type not in latest or not s.is_simulated):
            latest[s.type] = {"value": r.value, "ts": r.ts.isoformat() + "Z", "is_simulated": r.is_simulated,
                              "unit": SENSOR_TYPES[s.type]["unit"], "sensor_id": s.id}
    rec = field_service.recommend(db, f, force=False)
    act = active_irrigation(db, f)
    return {
        "field": FieldOut.model_validate(f).model_dump(mode="json"),
        "latest": latest,
        "recommendation": RecommendationOut.model_validate(rec).model_dump(mode="json"),
        "active_irrigation": IrrigationOut.model_validate(act).model_dump(mode="json") if act else None,
        "sensor_count": len(f.sensors),
        "has_simulated": any(s.is_simulated for s in f.sensors),
    }


# ---- recommendations -----------------------------------------------------------

@router.get("/fields/{field_id}/recommendation", response_model=RecommendationOut)
def get_recommendation(field_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return field_service.recommend(db, get_owned_field(field_id, user, db), force=False)


@router.post("/fields/{field_id}/recommendation", response_model=RecommendationOut)
def recompute(field_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return field_service.recommend(db, get_owned_field(field_id, user, db), force=True)


@router.get("/fields/{field_id}/recommendations", response_model=list[RecommendationOut])
def recommendation_history(field_id: int, limit: int = Query(20, ge=1, le=200),
                           user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    f = get_owned_field(field_id, user, db)
    return (db.query(Recommendation).filter(Recommendation.field_id == f.id)
            .order_by(Recommendation.created_at.desc()).limit(limit).all())


@router.get("/recommendations")
def all_recommendations(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    out = []
    for f in db.query(Field).filter(Field.owner_id == user.id).order_by(Field.id).all():
        rec = field_service.recommend(db, f, force=False)
        out.append({"field": FieldOut.model_validate(f).model_dump(mode="json"),
                    "recommendation": RecommendationOut.model_validate(rec).model_dump(mode="json")})
    return out


@router.post("/fields/{field_id}/recommendation/{rec_id}/apply", response_model=IrrigationOut, status_code=201)
def apply_recommendation(field_id: int, rec_id: int, user: User = Depends(get_current_user),
                         db: Session = Depends(get_db)):
    """Start an irrigation session with the recommended volume."""
    f = get_owned_field(field_id, user, db)
    rec = db.get(Recommendation, rec_id)
    if not rec or rec.field_id != f.id:
        raise HTTPException(404, "Рекомендация не найдена")
    if not rec.should_irrigate:
        raise HTTPException(400, "По этой рекомендации полив не требуется")
    if active_irrigation(db, f):
        raise HTTPException(409, "Полив уже идёт")
    ev = IrrigationEvent(field_id=f.id, started_at=utcnow(), planned_volume_m3=rec.volume_m3, volume_m3=0,
                         volume_source="flow_meter" if any(s.type == "water_flow" for s in f.sensors) else "estimated",
                         recommendation_id=rec.id, notes="Запущено по рекомендации")
    db.add(ev)
    db.commit()
    return ev


# ---- irrigation log ------------------------------------------------------------

@router.get("/fields/{field_id}/irrigations", response_model=list[IrrigationOut])
def list_irrigations(field_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    f = get_owned_field(field_id, user, db)
    return (db.query(IrrigationEvent).filter(IrrigationEvent.field_id == f.id)
            .order_by(IrrigationEvent.started_at.desc()).limit(200).all())


@router.post("/fields/{field_id}/irrigations", response_model=IrrigationOut, status_code=201)
def add_irrigation(field_id: int, data: IrrigationCreate, user: User = Depends(get_current_user),
                   db: Session = Depends(get_db)):
    f = get_owned_field(field_id, user, db)
    start = _naive_utc(data.started_at)
    end = _naive_utc(data.ended_at) if data.ended_at else None
    if end and end < start:
        raise HTTPException(422, "Окончание раньше начала")
    if start > utcnow():
        raise HTTPException(422, "Дата полива в будущем")
    if end is None and active_irrigation(db, f):
        raise HTTPException(409, "Полив уже идёт")
    ev = IrrigationEvent(field_id=f.id, started_at=start, ended_at=end, volume_m3=data.volume_m3,
                         volume_source="manual", notes=data.notes)
    db.add(ev)
    db.commit()
    return ev


@router.post("/fields/{field_id}/irrigations/stop", response_model=IrrigationOut)
def stop_irrigation(field_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    f = get_owned_field(field_id, user, db)
    ev = active_irrigation(db, f)
    if not ev:
        raise HTTPException(400, "Сейчас полив не идёт")
    ev.ended_at = utcnow()
    if ev.volume_source == "estimated":
        hours = (ev.ended_at - ev.started_at).total_seconds() / 3600
        ev.volume_m3 = round(hours * f.flow_rate_m3h, 1)
    db.commit()
    return ev


@router.delete("/fields/{field_id}/irrigations/{event_id}", status_code=204)
def delete_irrigation(field_id: int, event_id: int, user: User = Depends(get_current_user),
                      db: Session = Depends(get_db)):
    f = get_owned_field(field_id, user, db)
    ev = db.get(IrrigationEvent, event_id)
    if not ev or ev.field_id != f.id:
        raise HTTPException(404, "Запись не найдена")
    db.delete(ev)
    db.commit()

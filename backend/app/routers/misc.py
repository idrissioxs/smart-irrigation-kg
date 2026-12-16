"""Weather, analytics, dashboard, anomalies, notifications, assistant, reference."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from ..agronomy import reference_payload
from ..database import get_db
from ..models import Anomaly, ChatMessage, Field, Notification, User
from ..schemas import AnomalyOut, AnomalyUpdate, ChatIn, FieldOut, NotificationOut, RecommendationOut
from ..security import get_current_user, get_owned_field
from ..services import analytics, assistant, field_service, leaks
from ..services.field_service import active_irrigation
from ..services.weather import get_weather

router = APIRouter(prefix="/api")


@router.get("/reference", tags=["reference"])
def reference():
    return reference_payload()


# ---- weather -----------------------------------------------------------------

@router.get("/weather", tags=["weather"])
def weather(field_id: int | None = None, lat: float | None = Query(None, ge=-90, le=90),
            lon: float | None = Query(None, ge=-180, le=180), user: User = Depends(get_current_user),
            db: Session = Depends(get_db)):
    mode = field_service.weather_mode(user)
    if field_id:
        f = get_owned_field(field_id, user, db)
        lat, lon = f.latitude, f.longitude
    if lat is None or lon is None:
        lat, lon = 42.87, 74.59  # Bishkek
    return {**get_weather(db, lat, lon, mode), "latitude": lat, "longitude": lon, "mode": mode}


# ---- dashboard & analytics ---------------------------------------------------------

@router.get("/dashboard", tags=["analytics"])
def dashboard(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    fields = db.query(Field).filter(Field.owner_id == user.id).order_by(Field.id).all()
    items = []
    for f in fields:
        rec = field_service.recommend(db, f, force=False)
        m = field_service.latest_reading(db, field_service.sensor_of(f, "soil_moisture"))
        items.append({
            "field": FieldOut.model_validate(f).model_dump(mode="json"),
            "recommendation": RecommendationOut.model_validate(rec).model_dump(mode="json"),
            "moisture": {"value": m.value, "ts": m.ts.isoformat() + "Z", "is_simulated": m.is_simulated} if m else None,
            "irrigating": active_irrigation(db, f) is not None,
            "open_anomalies": db.query(Anomaly).filter(Anomaly.field_id == f.id, Anomaly.status == "open").count(),
        })
    use = analytics.usage(db, user, days=30)
    unread = db.query(Notification).filter(Notification.user_id == user.id, Notification.is_read.is_(False)).count()
    w = get_weather(db, fields[0].latitude, fields[0].longitude, field_service.weather_mode(user)) if fields else None
    return {
        "fields": items,
        "totals": use["totals"],
        "series": use["series"][-14:],
        "unread_notifications": unread,
        "need_irrigation": sum(1 for i in items if i["recommendation"]["should_irrigate"]),
        "insights": assistant.quick_insights(db, user),
        "weather": ({"source": w["source"], "is_demo": w["is_demo"], "current": w["current"],
                     "daily": [d for d in w["daily"] if d["is_forecast"]][:5], "field_name": fields[0].name}
                    if w else None),
    }


@router.get("/analytics/usage", tags=["analytics"])
def usage(days: int = Query(30, ge=1, le=365), field_id: int | None = None,
          user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if field_id:
        get_owned_field(field_id, user, db)
    return analytics.usage(db, user, days, field_id)


# ---- water-loss anomalies ---------------------------------------------------------

@router.get("/anomalies", response_model=list[AnomalyOut], tags=["water-loss"])
def list_anomalies(status: str | None = None, field_id: int | None = None, user: User = Depends(get_current_user),
                   db: Session = Depends(get_db)):
    q = db.query(Anomaly).join(Field).filter(Field.owner_id == user.id)
    if status:
        q = q.filter(Anomaly.status == status)
    if field_id:
        q = q.filter(Anomaly.field_id == field_id)
    return q.order_by(Anomaly.detected_at.desc()).limit(200).all()


@router.patch("/anomalies/{anomaly_id}", response_model=AnomalyOut, tags=["water-loss"])
def update_anomaly(anomaly_id: int, data: AnomalyUpdate, user: User = Depends(get_current_user),
                   db: Session = Depends(get_db)):
    a = db.get(Anomaly, anomaly_id)
    if not a or a.field.owner_id != user.id:
        raise HTTPException(404, "Аномалия не найдена")
    a.status = data.status
    db.commit()
    return a


@router.post("/fields/{field_id}/anomalies/scan", response_model=list[AnomalyOut], tags=["water-loss"])
def scan(field_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    f = get_owned_field(field_id, user, db)
    found = leaks.detect(db, f)
    db.commit()
    return found


# ---- notifications ---------------------------------------------------------------

@router.get("/notifications", response_model=list[NotificationOut], tags=["notifications"])
def notifications(unread_only: bool = False, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    q = db.query(Notification).filter(Notification.user_id == user.id)
    if unread_only:
        q = q.filter(Notification.is_read.is_(False))
    return q.order_by(Notification.created_at.desc()).limit(200).all()


@router.post("/notifications/{nid}/read", status_code=204, tags=["notifications"])
def read_one(nid: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    n = db.get(Notification, nid)
    if not n or n.user_id != user.id:
        raise HTTPException(404, "Уведомление не найдено")
    n.is_read = True
    db.commit()


@router.post("/notifications/read-all", status_code=204, tags=["notifications"])
def read_all(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    db.query(Notification).filter(Notification.user_id == user.id).update({"is_read": True})
    db.commit()


@router.delete("/notifications/{nid}", status_code=204, tags=["notifications"])
def delete_notification(nid: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    n = db.get(Notification, nid)
    if not n or n.user_id != user.id:
        raise HTTPException(404, "Уведомление не найдено")
    db.delete(n)
    db.commit()


# ---- AI assistant ------------------------------------------------------------------

@router.post("/assistant/chat", tags=["assistant"])
def chat(data: ChatIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if data.field_id:
        get_owned_field(data.field_id, user, db)
    hist = (db.query(ChatMessage).filter(ChatMessage.user_id == user.id)
            .order_by(ChatMessage.created_at.desc()).limit(6).all())[::-1]
    result = assistant.answer(db, user, data.message, data.field_id,
                              [{"role": m.role, "content": m.content} for m in hist])
    db.add(ChatMessage(user_id=user.id, role="user", content=data.message, meta={"field_id": data.field_id}))
    db.add(ChatMessage(user_id=user.id, role="assistant", content=result["answer"],
                       meta={k: v for k, v in result.items() if k != "answer"}))
    db.commit()
    return result


@router.get("/assistant/history", tags=["assistant"])
def history(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = (db.query(ChatMessage).filter(ChatMessage.user_id == user.id)
            .order_by(ChatMessage.created_at.desc()).limit(50).all())[::-1]
    return [{"role": m.role, "content": m.content, "meta": m.meta, "created_at": m.created_at.isoformat() + "Z"}
            for m in rows]


@router.delete("/assistant/history", status_code=204, tags=["assistant"])
def clear_history(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    db.query(ChatMessage).filter(ChatMessage.user_id == user.id).delete()
    db.commit()


@router.get("/assistant/insights", tags=["assistant"])
def insights(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    from ..config import get_settings
    return {"insights": assistant.quick_insights(db, user),
            "llm_enabled": bool(get_settings().anthropic_api_key)}

from __future__ import annotations

from datetime import timedelta

from sqlalchemy.orm import Session

from ..database import utcnow
from ..models import Notification, User

PREF_BY_TYPE = {"irrigation": "notify_irrigation", "anomaly": "notify_anomaly",
                "sensor": "notify_sensor", "weather": "notify_weather"}


def notify(db: Session, user: User, *, type: str, title: str, message: str, severity: str = "info",
           field_id: int | None = None, link: str | None = None, dedupe_key: str | None = None,
           dedupe_hours: float = 6) -> Notification | None:
    """Create a notification unless the user disabled this type or a duplicate is recent."""
    pref = PREF_BY_TYPE.get(type)
    if pref and (user.settings or {}).get(pref) is False:
        return None
    if dedupe_key:
        since = utcnow() - timedelta(hours=dedupe_hours)
        exists = (db.query(Notification.id)
                  .filter(Notification.user_id == user.id, Notification.dedupe_key == dedupe_key,
                          Notification.created_at >= since).first())
        if exists:
            return None
    n = Notification(user_id=user.id, field_id=field_id, type=type, severity=severity, title=title,
                     message=message, link=link, dedupe_key=dedupe_key)
    db.add(n)
    return n

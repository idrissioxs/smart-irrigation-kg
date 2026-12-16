"""Weather provider: Open-Meteo (free, no API key) with a clearly-labelled demo mode.

Payload shape (both modes):
{
  "source": "open-meteo" | "demo" | "demo-fallback",
  "is_demo": bool, "fetched_at": iso, "utc_offset_seconds": int,
  "current": {...}, "daily": [...], "hourly": [...], "notes": [...]
}
"""
from __future__ import annotations

import logging
import math
import random
from datetime import date, datetime, timedelta, timezone

import httpx
from sqlalchemy.orm import Session

from ..config import get_settings
from ..database import utcnow
from ..models import WeatherCache
from .et0 import hargreaves_et0

log = logging.getLogger("sikg.weather")

OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast"
BISHKEK_OFFSET = 6 * 3600  # Kyrgyzstan: UTC+6, no DST
DEMO_SEASON_DOY = 196  # mid-July: demo weather represents a summer irrigation day


def _local_now(offset_s: int) -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(seconds=offset_s)


# ---------------------------------------------------------------- live ----

def _fetch_open_meteo(lat: float, lon: float) -> dict:
    s = get_settings()
    params = {
        "latitude": round(lat, 4),
        "longitude": round(lon, 4),
        "current": "temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m",
        "hourly": "temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,et0_fao_evapotranspiration",
        "daily": "temperature_2m_max,temperature_2m_min,precipitation_sum,et0_fao_evapotranspiration,"
                 "wind_speed_10m_max,relative_humidity_2m_mean",
        "past_days": 7,
        "forecast_days": 7,
        "timezone": "auto",
        "wind_speed_unit": "ms",
    }
    r = httpx.get(OPEN_METEO_URL, params=params, timeout=s.weather_timeout_s)
    r.raise_for_status()
    d = r.json()
    offset = int(d.get("utc_offset_seconds", BISHKEK_OFFSET))
    today = _local_now(offset).date().isoformat()
    dd = d["daily"]
    daily = []
    for i, day in enumerate(dd["time"]):
        daily.append({
            "date": day,
            "tmax": dd["temperature_2m_max"][i],
            "tmin": dd["temperature_2m_min"][i],
            "precip_mm": dd["precipitation_sum"][i] or 0.0,
            "et0_mm": dd["et0_fao_evapotranspiration"][i],
            "et0_method": "FAO-56 Penman-Monteith (Open-Meteo)",
            "wind_max": dd["wind_speed_10m_max"][i],
            "rh_mean": (dd.get("relative_humidity_2m_mean") or [None] * len(dd["time"]))[i],
            "is_forecast": day >= today,
        })
    hh = d["hourly"]
    now_local = _local_now(offset).replace(minute=0, second=0, microsecond=0)
    hourly = []
    for i, t in enumerate(hh["time"]):
        ts = datetime.fromisoformat(t)
        if now_local <= ts < now_local + timedelta(hours=48):
            hourly.append({
                "time": t,
                "temperature": hh["temperature_2m"][i],
                "humidity": hh["relative_humidity_2m"][i],
                "precipitation": hh["precipitation"][i],
                "wind_speed": hh["wind_speed_10m"][i],
                "et0_mm": hh["et0_fao_evapotranspiration"][i],
            })
    c = d.get("current", {})
    return {
        "source": "open-meteo",
        "is_demo": False,
        "utc_offset_seconds": offset,
        "timezone": d.get("timezone", "Asia/Bishkek"),
        "current": {
            "time": c.get("time"),
            "temperature": c.get("temperature_2m"),
            "humidity": c.get("relative_humidity_2m"),
            "precipitation": c.get("precipitation"),
            "wind_speed": c.get("wind_speed_10m"),
        },
        "daily": daily,
        "hourly": hourly,
        "notes": ["Данные Open-Meteo (модельный прогноз/реанализ), не наземная метеостанция."],
    }


# ---------------------------------------------------------------- demo ----

def demo_weather(lat: float, lon: float, reason: str | None = None) -> dict:
    """Deterministic synthetic SUMMER weather for demonstrations. Never presented as real."""
    offset = BISHKEK_OFFSET
    now_local = _local_now(offset)
    today = now_local.date()
    daily = []
    for k in range(-7, 7):
        d: date = today + timedelta(days=k)
        rng = random.Random(f"{round(lat, 1)}:{round(lon, 1)}:{d.isoformat()}")
        doy = DEMO_SEASON_DOY + k
        tmax = 31.0 + 2.5 * math.sin(k / 2.3) + rng.uniform(-1.5, 1.5)
        tmin = tmax - 13.5 + rng.uniform(-1.0, 1.0)
        rain = 0.0
        if k == 2:
            rain = 9.0  # a forecast shower in 2 days (tests the "postpone" logic)
        elif k == -4:
            rain = 3.0
        if rain:
            tmax -= 4
        et0 = hargreaves_et0(tmax, tmin, lat, doy)
        daily.append({
            "date": d.isoformat(),
            "tmax": round(tmax, 1),
            "tmin": round(tmin, 1),
            "precip_mm": rain,
            "et0_mm": round(et0, 2),
            "et0_method": "Hargreaves-Samani (FAO-56 Eq. 52), демо",
            "wind_max": round(3.5 + rng.uniform(-1, 1.5), 1),
            "rh_mean": round(40 + rng.uniform(-6, 6) + (20 if rain else 0)),
            "is_forecast": k >= 0,
        })
    hourly = []
    start = now_local.replace(minute=0, second=0, microsecond=0)
    by_date = {x["date"]: x for x in daily}
    for h in range(48):
        t = start + timedelta(hours=h)
        day = by_date.get(t.date().isoformat(), daily[-1])
        hr = t.hour
        frac = (math.sin((hr - 9) / 24 * 2 * math.pi) + 1) / 2  # peak ~15:00
        temp = day["tmin"] + (day["tmax"] - day["tmin"]) * frac
        wind = 1.2 + 3.0 * frac
        daylight = max(0.0, math.sin((hr - 6) / 14 * math.pi)) if 6 <= hr <= 20 else 0.0
        et0_h = day["et0_mm"] * daylight / 8.9  # sum of the daylight curve ~= 8.9
        hourly.append({
            "time": t.strftime("%Y-%m-%dT%H:00"),
            "temperature": round(temp, 1),
            "humidity": round(max(15, day["rh_mean"] + 25 * (1 - frac) - 12), 0),
            "precipitation": round(day["precip_mm"] / 24, 2),
            "wind_speed": round(wind, 1),
            "et0_mm": round(et0_h, 3),
        })
    cur = hourly[0]
    notes = ["ДЕМО-РЕЖИМ: синтетическая летняя погода (условия, типичные для июля в Чуйской долине). "
             "Это не реальные наблюдения."]
    if reason:
        notes.append(reason)
    return {
        "source": "demo-fallback" if reason else "demo",
        "is_demo": True,
        "utc_offset_seconds": offset,
        "timezone": "Asia/Bishkek",
        "current": {
            "time": cur["time"], "temperature": cur["temperature"], "humidity": cur["humidity"],
            "precipitation": cur["precipitation"], "wind_speed": cur["wind_speed"],
        },
        "daily": daily,
        "hourly": hourly,
        "notes": notes,
    }


# -------------------------------------------------------------- public ----

def get_weather(db: Session, lat: float, lon: float, mode: str = "live") -> dict:
    """Return weather for a location. mode: 'live' (Open-Meteo, cached) or 'demo'."""
    if mode == "demo":
        w = demo_weather(lat, lon)
        w["fetched_at"] = utcnow().isoformat() + "Z"
        return w

    s = get_settings()
    key = f"om:{lat:.2f}:{lon:.2f}"
    cached = db.query(WeatherCache).filter_by(cache_key=key).one_or_none()
    if cached and utcnow() - cached.fetched_at < timedelta(minutes=s.weather_cache_minutes):
        return {**cached.payload, "fetched_at": cached.fetched_at.isoformat() + "Z", "cached": True}
    try:
        payload = _fetch_open_meteo(lat, lon)
    except Exception as exc:  # network down, API changed, etc.
        log.warning("Open-Meteo unavailable (%s); using demo fallback", exc)
        if cached:  # stale but real data is better than synthetic
            return {**cached.payload, "fetched_at": cached.fetched_at.isoformat() + "Z", "cached": True,
                    "stale": True}
        w = demo_weather(lat, lon, reason="Внешний погодный сервис недоступен — показаны демо-данные.")
        w["fetched_at"] = utcnow().isoformat() + "Z"
        return w
    now = utcnow()
    if cached:
        cached.payload, cached.fetched_at = payload, now
    else:
        db.add(WeatherCache(cache_key=key, payload=payload, fetched_at=now))
    db.commit()
    return {**payload, "fetched_at": now.isoformat() + "Z", "cached": False}

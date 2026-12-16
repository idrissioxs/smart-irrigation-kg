"""AI Assistant.

Two layers:
1. A deterministic, grounded assistant (always available): intent detection + answers
   built ONLY from the user's stored data (sensor readings, engine results, anomalies,
   weather). It never invents measurements; missing data is stated explicitly.
2. Optional LLM layer (Claude) when ANTHROPIC_API_KEY is set: receives the same grounded
   facts as JSON and is instructed to use nothing else. Any error/refusal -> layer 1.
"""
from __future__ import annotations

import json
import logging
import re
from datetime import timedelta

from sqlalchemy.orm import Session

from ..agronomy import CROPS, SENSOR_TYPES, SOILS
from ..config import get_settings
from ..database import utcnow
from ..models import Anomaly, Field, IrrigationEvent, User
from .field_service import field_weather, latest_reading, run_engine, sensor_of

log = logging.getLogger("sikg.assistant")

PROV_RU = {"measured": "измерено датчиком", "simulated": "симуляция датчика", "estimated": "расчётная оценка",
           "forecast": "прогноз", "user": "введено пользователем", "reference": "справочник FAO-56",
           "sensor": "датчик"}

INTENTS: list[tuple[str, tuple[str, ...]]] = [
    ("anomaly", ("аномал", "утечк", "потер", "leak", "loss", "необычн", "странн", "подозр")),
    ("weather", ("погод", "дожд", "осадк", "ветер", "жар", "weather", "rain", "прогноз")),
    ("plan", ("план", "недел", "график", "расписан", "schedule", "plan", "когда")),
    ("explain", ("почему", "объясн", "как рассч", "откуда", "why", "explain", "формул")),
    ("irrigate", ("полив", "полить", "сколько вод", "норм", "irrigat", "water")),
    ("status", ("состоян", "как дела", "влажн", "статус", "status", "moisture", "датчик")),
    ("overview", ("все пол", "обзор", "сводк", "overview", "итог")),
    ("help", ("привет", "помощ", "что ты умеешь", "help", "hello", "здравств", "салам")),
]


def detect_intent(text: str) -> str:
    t = text.lower()
    for name, keys in INTENTS:
        if any(k in t for k in keys):
            return name
    return "unknown"


def resolve_field(db: Session, user: User, text: str, field_id: int | None) -> Field | None:
    fields = db.query(Field).filter(Field.owner_id == user.id).all()
    if field_id:
        return next((f for f in fields if f.id == field_id), None)
    t = text.lower()
    for f in fields:
        words = [w for w in re.split(r"[\s\-—,.()]+", f.name.lower()) if len(w) >= 4]
        crop_stem = CROPS[f.crop].name_ru.lower()[:5]
        if any(w[:-1] in t for w in words) or crop_stem in t:
            return f
    return fields[0] if len(fields) == 1 else None


def field_facts(db: Session, field: Field) -> dict:
    """Grounded, provenance-tagged facts about a field."""
    weather = field_weather(db, field)
    res = run_engine(db, field, weather)
    readings = {}
    for typ in SENSOR_TYPES:
        s = sensor_of(field, typ)
        r = latest_reading(db, s)
        if r:
            readings[typ] = {"value": r.value, "unit": SENSOR_TYPES[typ]["unit"],
                             "time_utc": r.ts.isoformat() + "Z",
                             "provenance": "simulated" if r.is_simulated else "measured"}
    anomalies = (db.query(Anomaly).filter(Anomaly.field_id == field.id, Anomaly.status.in_(["open", "acknowledged"]))
                 .order_by(Anomaly.detected_at.desc()).limit(5).all())
    last_irr = (db.query(IrrigationEvent).filter(IrrigationEvent.field_id == field.id)
                .order_by(IrrigationEvent.started_at.desc()).first())
    days = [d for d in weather.get("daily", []) if d.get("is_forecast")][:5]
    return {
        "field": {"id": field.id, "name": field.name, "crop": CROPS[field.crop].name_ru,
                  "soil": SOILS[field.soil_type].name_ru, "area_ha": field.area_ha,
                  "method": field.irrigation_method},
        "sensor_readings": readings,
        "engine": {k: res.get(k) for k in ("decision", "should_irrigate", "urgency", "summary", "stage_ru",
                                           "net_depth_mm", "gross_depth_mm", "volume_m3", "duration_h",
                                           "recommended_start_local", "next_check_local", "days_until_needed",
                                           "water_status", "savings", "steps", "assumptions", "timing_note")},
        "weather": {"source": weather.get("source"), "is_demo": weather.get("is_demo"),
                    "current": weather.get("current"),
                    "forecast": [{k: d.get(k) for k in ("date", "tmax", "tmin", "precip_mm", "et0_mm", "wind_max")}
                                 for d in days]},
        "open_anomalies": [{"title": a.title, "confidence": a.confidence, "description": a.description,
                            "estimated_loss_m3": a.estimated_loss_m3, "simulated_data": a.is_simulated_data}
                           for a in anomalies],
        "last_irrigation": ({"started_utc": last_irr.started_at.isoformat() + "Z",
                             "volume_m3": last_irr.volume_m3, "volume_source": last_irr.volume_source,
                             "in_progress": last_irr.ended_at is None} if last_irr else None),
    }


def _fmt_dt(iso: str | None) -> str:
    if not iso:
        return "—"
    return iso[8:10] + "." + iso[5:7] + " " + iso[11:16]


# ------------------------------------------------------------ rule-based ----

def _answer_field(intent: str, f: dict) -> str:
    name = f["field"]["name"]
    e = f["engine"]
    ws = e.get("water_status") or {}
    rd = f["sensor_readings"]
    lines: list[str] = []
    demo = " (погода — демо-данные)" if f["weather"].get("is_demo") else ""

    if intent in ("status", "unknown"):
        lines.append(f"**{name}** — {f['field']['crop']}, {f['field']['area_ha']} га, стадия: {e.get('stage_ru') or '—'}.")
        if "soil_moisture" in rd:
            m = rd["soil_moisture"]
            lines.append(f"• Влажность почвы: {m['value']:.1f} % ({PROV_RU[m['provenance']]}, {_fmt_dt(m['time_utc'])} UTC).")
        else:
            lines.append("• Датчика влажности нет — дефицит влаги оценён по водному балансу (точность ниже).")
        if ws:
            lines.append(f"• Дефицит влаги: {ws['depletion_mm']} мм из допустимых {ws['raw_mm']} мм "
                         f"(запас доступной влаги ~{ws.get('available_pct')} %).")
        if "temperature" in rd:
            lines.append(f"• Температура: {rd['temperature']['value']:.1f} °C ({PROV_RU[rd['temperature']['provenance']]}).")
        lines.append(f"• Вывод: {e['summary']}")
        if f["open_anomalies"]:
            lines.append(f"• Открытых предупреждений о потерях воды: {len(f['open_anomalies'])}.")
    elif intent == "irrigate":
        lines.append(f"**{name}:** {e['summary']}")
        if e.get("should_irrigate"):
            lines.append(f"• Норма нетто {e['net_depth_mm']} мм, брутто {e['gross_depth_mm']} мм → ~{e['volume_m3']:.0f} м³.")
            if e.get("duration_h"):
                lines.append(f"• Продолжительность ~{e['duration_h']} ч, начало {_fmt_dt(e.get('recommended_start_local'))} (местное).")
            if e.get("timing_note"):
                lines.append(f"• {e['timing_note']}")
        lines.append("Спросите «почему?», чтобы увидеть расчёт по шагам.")
    elif intent == "explain":
        lines.append(f"Как получена рекомендация для **{name}**{demo}:")
        for i, s in enumerate(e.get("steps") or [], 1):
            lines.append(f"{i}. {s['title']}: {s['result']}  _[{PROV_RU.get(s.get('provenance'), s.get('provenance'))}]_")
        if e.get("assumptions"):
            lines.append("Допущения: " + " ".join(e["assumptions"][:3]))
    elif intent == "weather":
        w = f["weather"]
        src = "демо-данные (синтетические)" if w.get("is_demo") else "Open-Meteo (модельный прогноз)"
        c = w.get("current") or {}
        lines.append(f"Погода у поля **{name}** — источник: {src}.")
        if c.get("temperature") is not None:
            lines.append(f"Сейчас: {c['temperature']} °C, влажность воздуха {c.get('humidity')} %, ветер {c.get('wind_speed')} м/с.")
        for d in w["forecast"]:
            lines.append(f"• {d['date'][8:10]}.{d['date'][5:7]}: {d['tmin']}…{d['tmax']} °C, осадки {d['precip_mm']} мм, "
                         f"ET0 {d['et0_mm']} мм")
        rain = sum((d.get("precip_mm") or 0) for d in w["forecast"][:2])
        if rain >= 5:
            lines.append(f"Ожидается {rain:.0f} мм осадков в ближайшие 2 дня — это учтено в рекомендации.")
    elif intent == "plan":
        lines.append(f"План полива для **{name}** (на основе прогноза{demo}):")
        if e.get("should_irrigate"):
            lines.append(f"• Сейчас/в ближайшие сутки: {e['gross_depth_mm']} мм (~{e['volume_m3']:.0f} м³), "
                         f"начало {_fmt_dt(e.get('recommended_start_local'))}.")
        elif e.get("decision") == "postpone_rain":
            lines.append(f"• Полив отложен из-за прогноза осадков; повторная проверка {_fmt_dt(e.get('next_check_local'))}.")
        elif e.get("days_until_needed"):
            lines.append(f"• Следующий полив ориентировочно через {e['days_until_needed']:.0f} дн. "
                         f"(проверка {_fmt_dt(e.get('next_check_local'))}).")
        else:
            lines.append("• В горизонте прогноза полив не требуется.")
        s = e.get("savings") or {}
        if s:
            lines.append(f"• Потребность на 7 дней (оценка): ~{s['smart_m3']} м³ против ~{s['baseline_m3']} м³ "
                         f"при {s['baseline_description']}.")
        lines.append("Это ориентир: план пересчитывается при каждом новом показании датчика и обновлении прогноза.")
    elif intent == "anomaly":
        if not f["open_anomalies"]:
            lines.append(f"Для **{name}** открытых предупреждений о потерях воды нет.")
        else:
            lines.append(f"Предупреждения для **{name}**:")
            for a in f["open_anomalies"]:
                lvl = "высокая" if a["confidence"] >= 0.7 else "средняя" if a["confidence"] >= 0.45 else "низкая"
                lines.append(f"• {a['title']} — уверенность {lvl} ({a['confidence']:.0%})"
                             + (f", возможные потери ~{a['estimated_loss_m3']:.0f} м³" if a["estimated_loss_m3"] else "")
                             + (" [симулированные данные]" if a["simulated_data"] else "") + ".")
            lines.append("Это не доказанная утечка: подтвердите осмотром канала/трубопровода или контрольным замером.")
    return "\n".join(lines)


def rule_based_answer(db: Session, user: User, text: str, field: Field | None) -> tuple[str, dict]:
    intent = detect_intent(text)
    fields = db.query(Field).filter(Field.owner_id == user.id).all()
    if intent == "help":
        return ("Я помогаю с поливом на основе ваших данных. Примеры вопросов:\n"
                "• «Какое состояние поля Сокулук?»\n• «Нужно ли поливать картофель?»\n"
                "• «Почему такая рекомендация?»\n• «Какой план полива на неделю?»\n"
                "• «Есть ли аномалии расхода воды?»\n• «Какая погода и будет ли дождь?»\n"
                "Я не придумываю измерения: если данных нет, я так и скажу."), {"intent": intent}
    if not fields:
        return "У вас пока нет полей. Добавьте поле в разделе «Мои поля», и я смогу его проанализировать.", \
            {"intent": intent}
    if field is None or intent == "overview":
        lines = ["Сводка по вашим полям:"]
        for fl in fields:
            facts = field_facts(db, fl)
            e = facts["engine"]
            flag = "🔴" if e.get("urgency") == "high" else "🟠" if e.get("should_irrigate") else "🟢"
            lines.append(f"{flag} **{fl.name}**: {e['summary']}")
            if facts["open_anomalies"]:
                lines.append(f"   ⚠ предупреждений о потерях воды: {len(facts['open_anomalies'])}")
        if intent not in ("overview", "unknown", "status", "irrigate"):
            lines.append("Уточните поле (по названию), чтобы получить подробный ответ.")
        return "\n".join(lines), {"intent": intent, "fields": [f.id for f in fields]}
    facts = field_facts(db, field)
    return _answer_field(intent, facts), {"intent": intent, "field_id": field.id}


# ------------------------------------------------------------------- LLM ----

SYSTEM_PROMPT = (
    "Ты — агроном-ассистент системы Smart Irrigation KG для фермеров Кыргызстана. Отвечай по-русски "
    "(или на языке вопроса), кратко и практично. Используй ТОЛЬКО факты из JSON в сообщении пользователя "
    "(показания датчиков, расчёт движка FAO-56, прогноз, предупреждения). Не придумывай измерения, числа, "
    "прогнозы урожайности или цены. Если данных нет — прямо скажи об этом. Всегда различай: измерено датчиком, "
    "симуляция датчика, прогноз, расчётная оценка. Если погода демо или датчик симулирован — упомяни это. "
    "Предупреждения о потерях воды — это аномалии с уровнем уверенности, а не доказанные утечки. "
    "Не меняй рекомендацию движка; можешь объяснить её и дать агрономические пояснения общего характера."
)


def llm_answer(text: str, context: dict, history: list[dict]) -> str | None:
    s = get_settings()
    if not s.anthropic_api_key:
        return None
    try:
        import anthropic

        client = anthropic.Anthropic(api_key=s.anthropic_api_key, timeout=30.0, max_retries=1)
        msgs = [m for m in history[-6:] if m["role"] in ("user", "assistant")]
        msgs.append({"role": "user", "content": f"ДАННЫЕ (JSON):\n{json.dumps(context, ensure_ascii=False, default=str)}"
                                                 f"\n\nВОПРОС ФЕРМЕРА: {text}"})
        # Merge consecutive same-role messages (API requires alternation)
        merged: list[dict] = []
        for m in msgs:
            if merged and merged[-1]["role"] == m["role"]:
                merged[-1]["content"] += "\n\n" + m["content"]
            else:
                merged.append(dict(m))
        if merged and merged[0]["role"] != "user":
            merged.pop(0)
        resp = client.beta.messages.create(
            model=s.anthropic_model,
            max_tokens=4000,
            system=SYSTEM_PROMPT,
            messages=merged,
            output_config={"effort": "low"},
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
        )
        if resp.stop_reason == "refusal":
            return None
        out = "".join(b.text for b in resp.content if b.type == "text").strip()
        return out or None
    except Exception as exc:  # network, auth, rate-limit... -> deterministic fallback
        log.warning("LLM unavailable, falling back to rule-based assistant: %s", exc)
        return None


def answer(db: Session, user: User, text: str, field_id: int | None, history: list[dict]) -> dict:
    field = resolve_field(db, user, text, field_id)
    rb_text, meta = rule_based_answer(db, user, text, field)
    mode = "rule_based"
    final = rb_text
    if get_settings().anthropic_api_key:
        ctx = ({"field_facts": field_facts(db, field)} if field else
               {"fields": [field_facts(db, f) for f in db.query(Field).filter(Field.owner_id == user.id).all()]})
        ctx["rule_based_draft"] = rb_text
        llm = llm_answer(text, ctx, history)
        if llm:
            final, mode = llm, "llm"
    return {"answer": final, "mode": mode, **meta, "generated_at": (utcnow()).isoformat() + "Z"}


def quick_insights(db: Session, user: User) -> list[dict]:
    """Unusual-reading scan used by the dashboard and assistant page."""
    out = []
    since = utcnow() - timedelta(hours=24)
    for f in db.query(Field).filter(Field.owner_id == user.id).all():
        m = latest_reading(db, sensor_of(f, "soil_moisture"))
        soil = SOILS[f.soil_type]
        if m and m.ts >= since:
            if m.value / 100 < soil.theta_wp + 0.02:
                out.append({"field_id": f.id, "severity": "critical",
                            "text": f"{f.name}: влажность {m.value:.1f} % близка к точке завядания ({soil.theta_wp * 100:.0f} %)."})
            elif m.value / 100 > soil.theta_fc + 0.02:
                out.append({"field_id": f.id, "severity": "warning",
                            "text": f"{f.name}: влажность {m.value:.1f} % выше полевой влагоёмкости — возможен перелив."})
        n_open = db.query(Anomaly).filter(Anomaly.field_id == f.id, Anomaly.status == "open").count()
        if n_open:
            out.append({"field_id": f.id, "severity": "warning", "text": f"{f.name}: {n_open} открытых предупреждений о потерях воды."})
    return out

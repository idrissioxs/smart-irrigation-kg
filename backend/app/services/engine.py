"""Smart Irrigation Engine.

Root-zone soil water balance after FAO-56 (Allen et al., 1998), Chapter 8:

  ETc  = Kc * ET0                               (Eq. 56, single crop coefficient)
  Kc   - interpolated between stages            (Eq. 66)
  TAW  = 1000 (theta_FC - theta_WP) Zr          (Eq. 82)
  RAW  = p * TAW                                (Eq. 83)
  p    = p_tab + 0.04 (5 - ETc)                 (Table 22 footnote)
  Ks   = (TAW - Dr) / ((1 - p) TAW)  if Dr>RAW  (Eq. 84)
  Dr   = 1000 (theta_FC - theta) Zr             (depletion from a moisture probe)
  Dr,i = Dr,i-1 + ETc,i - Peff,i - I,i          (Eq. 85, simplified: no runoff / capillary rise)

Irrigation is triggered when Dr >= RAW (no water stress allowed). Net depth refills
to field capacity (In = Dr); gross depth In / Ea with field application efficiency Ea.
Volume: 1 mm over 1 ha = 10 m3.

Every number carries its provenance: measured | simulated | forecast | estimated |
reference | user | assumption. Nothing here is a trained ML model.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, timedelta

from ..agronomy import CROPS, EFFICIENCY_SOURCE, IRRIGATION_METHODS, SOILS, Crop
from .et0 import effective_rainfall

ZR_MIN_M = 0.15  # FAO-56: initial effective root depth 0.15-0.20 m
PERENNIALS = {"alfalfa", "apple"}
MOISTURE_MAX_AGE_H = 6
SPRINKLER_MAX_WIND_MS = 4.0  # assumption: wind drift becomes significant above ~4 m/s
GOOD_HOURS = [5, 6, 7, 8, 19, 20, 21]  # early morning / evening: lower evaporation losses


@dataclass
class FieldInput:
    crop: str
    soil_type: str
    area_ha: float
    irrigation_method: str
    flow_rate_m3h: float
    planting_date: date | None
    baseline_interval_days: int
    baseline_depth_mm: float
    latitude: float


@dataclass
class MoistureInput:
    theta_pct: float
    ts: datetime  # UTC
    is_simulated: bool


@dataclass
class IrrigationInput:
    day: date  # local date
    net_mm: float


def stage_and_kc(crop: Crop, dap: int) -> tuple[str, float]:
    """Growth stage name and Kc for days-after-planting (FAO-56 Eq. 66)."""
    l1, l2, l3, l4 = crop.stages
    if dap <= l1:
        return "initial", crop.kc_ini
    if dap <= l1 + l2:
        return "development", crop.kc_ini + (dap - l1) / l2 * (crop.kc_mid - crop.kc_ini)
    if dap <= l1 + l2 + l3:
        return "mid", crop.kc_mid
    return "late", crop.kc_mid + (dap - l1 - l2 - l3) / l4 * (crop.kc_end - crop.kc_mid)


STAGE_RU = {"initial": "начальная", "development": "развитие", "mid": "середина сезона",
            "late": "поздняя", "unknown": "не задана"}


def root_depth(crop: Crop, dap: int | None) -> float:
    """Effective root depth, m. ASSUMPTION: linear growth from 0.15 m to Zr_max by mid-season."""
    if crop.key in PERENNIALS or dap is None:
        return crop.zr_max_m
    l1, l2, _, _ = crop.stages
    frac = min(1.0, max(0.0, dap / (l1 + l2)))
    return ZR_MIN_M + (crop.zr_max_m - ZR_MIN_M) * frac


def _r(x: float | None, n: int = 2) -> float | None:
    return None if x is None else round(x, n)


def compute(
    f: FieldInput,
    weather: dict,
    now_utc: datetime,
    moisture: MoistureInput | None = None,
    irrigations: list[IrrigationInput] | None = None,
    air_temp_sensor: float | None = None,
) -> dict:
    crop = CROPS[f.crop]
    soil = SOILS[f.soil_type]
    method = IRRIGATION_METHODS[f.irrigation_method]
    ea = method["efficiency"]
    offset = timedelta(seconds=int(weather.get("utc_offset_seconds", 21600)))
    now_local = now_utc + offset
    today = now_local.date()
    irrigations = irrigations or []

    inputs: list[dict] = []
    steps: list[dict] = []
    assumptions: list[str] = [
        "Модель водного баланса FAO-56 без учёта поверхностного стока, капиллярного подъёма и глубокой "
        "фильтрации между поливами.",
        "Эффективные осадки: 80 % от суточной суммы, если она ≥ 5 мм; меньшие осадки не учитываются.",
        f"КПД полива ({method['name_ru']}): {int(ea * 100)} % — ориентировочное значение ({EFFICIENCY_SOURCE}).",
        "Параметры культуры и почвы — типовые значения FAO-56; рекомендуется локальная калибровка.",
    ]

    def inp(key, label, value, unit, provenance, source=None):
        inputs.append({"key": key, "label": label, "value": value, "unit": unit,
                       "provenance": provenance, "source": source})

    weather_prov = "simulated" if weather.get("is_demo") else "forecast"
    inp("crop", "Культура", crop.name_ru, None, "user")
    inp("area", "Площадь поля", f.area_ha, "га", "user")
    inp("soil", "Тип почвы", soil.name_ru, None, "user")
    inp("method", "Способ полива", method["name_ru"], None, "user")

    # ---- 1. Growth stage & Kc -------------------------------------------------
    dap: int | None = None
    if f.planting_date:
        dap = (today - f.planting_date).days + 1
        inp("planting_date", "Дата посева/начала вегетации", f.planting_date.isoformat(), None, "user")
    else:
        assumptions.append("Дата посева не указана: принята стадия «середина сезона» (Kc mid).")

    base = {
        "crop": crop.key, "crop_name": crop.name_ru, "inputs": inputs, "steps": steps,
        "assumptions": assumptions, "weather_source": weather.get("source"),
        "weather_is_demo": bool(weather.get("is_demo")), "computed_at": now_utc.isoformat() + "Z",
        "efficiency": ea,
    }

    if dap is not None and dap < 1:
        return {**base, "decision": "out_of_season", "should_irrigate": False, "urgency": "none",
                "summary": f"Культура ещё не посеяна (посев {f.planting_date:%d.%m.%Y}). Полив не требуется.",
                "net_depth_mm": 0, "gross_depth_mm": 0, "volume_m3": 0, "duration_h": None,
                "recommended_start_local": None, "next_check_local": None, "water_status": None,
                "savings": None, "stage": "before_planting"}
    if dap is not None and dap > crop.season_days and crop.key not in PERENNIALS:
        return {**base, "decision": "out_of_season", "should_irrigate": False, "urgency": "none",
                "summary": f"Вегетационный период завершён ({dap} дн. после посева при длине сезона "
                           f"{crop.season_days} дн.). Полив не требуется.",
                "net_depth_mm": 0, "gross_depth_mm": 0, "volume_m3": 0, "duration_h": None,
                "recommended_start_local": None, "next_check_local": None, "water_status": None,
                "savings": None, "stage": "season_ended"}

    if dap is None:
        stage, kc = "mid", crop.kc_mid
    elif crop.key in PERENNIALS and dap > crop.season_days:
        stage, kc = "mid", crop.kc_mid
        assumptions.append("Многолетняя культура: после первого цикла принят Kc середины сезона.")
    else:
        stage, kc = stage_and_kc(crop, dap)
    steps.append({"title": "Стадия развития и коэффициент культуры",
                  "formula": "Kc по FAO-56 (табл. 12, интерполяция ур. 66)",
                  "result": f"{STAGE_RU[stage]}, день {dap if dap else '—'}; Kc = {kc:.2f}",
                  "provenance": "reference"})

    # ---- 2. Weather / ET0 -----------------------------------------------------
    daily = {d["date"]: d for d in weather.get("daily", [])}
    today_w = daily.get(today.isoformat())
    if today_w is None or today_w.get("et0_mm") is None:
        return {**base, "decision": "no_data", "should_irrigate": False, "urgency": "none",
                "summary": "Нет погодных данных для расчёта ET0 — рекомендация невозможна.",
                "net_depth_mm": 0, "gross_depth_mm": 0, "volume_m3": 0, "duration_h": None,
                "recommended_start_local": None, "next_check_local": None, "water_status": None,
                "savings": None, "stage": stage}
    et0 = float(today_w["et0_mm"])
    etc = kc * et0
    inp("et0", "Эталонная эвапотранспирация ET0 (сегодня)", _r(et0), "мм/сут", weather_prov,
        today_w.get("et0_method"))
    inp("tmax", "Температура макс. (сегодня)", today_w.get("tmax"), "°C", weather_prov)
    if air_temp_sensor is not None:
        inp("air_temp", "Температура (датчик)", _r(air_temp_sensor, 1), "°C", "sensor")
    steps.append({"title": "Водопотребление культуры", "formula": "ETc = Kc × ET0",
                  "result": f"{kc:.2f} × {et0:.2f} = {etc:.2f} мм/сут", "provenance": "estimated"})

    # ---- 3. Root zone, TAW, RAW ----------------------------------------------
    zr = root_depth(crop, dap)
    if crop.key not in PERENNIALS and dap is not None:
        assumptions.append("Глубина корней растёт линейно от 0,15 м до максимальной к началу середины сезона.")
    taw = soil.taw_per_m * zr
    p = min(0.8, max(0.1, crop.p + 0.04 * (5 - etc)))
    raw = p * taw
    steps.append({"title": "Доступная влага корневой зоны",
                  "formula": "TAW = 1000·(θFC − θWP)·Zr;  RAW = p·TAW;  p = p₀ + 0,04·(5 − ETc)",
                  "result": f"Zr = {zr:.2f} м, θFC = {soil.theta_fc:.3f}, θWP = {soil.theta_wp:.3f} → "
                            f"TAW = {taw:.1f} мм; p = {p:.2f} → RAW = {raw:.1f} мм",
                  "provenance": "reference"})

    # ---- 4. Current depletion Dr ---------------------------------------------
    dr: float
    dr_prov: str
    theta_pct: float | None = None
    fresh = moisture is not None and (now_utc - moisture.ts) <= timedelta(hours=MOISTURE_MAX_AGE_H)
    if fresh:
        assert moisture is not None
        theta_pct = moisture.theta_pct
        dr_raw = 1000 * (soil.theta_fc - theta_pct / 100) * zr
        dr = min(taw, max(0.0, dr_raw))
        dr_prov = "simulated" if moisture.is_simulated else "measured"
        inp("theta", "Влажность почвы (датчик)", _r(theta_pct, 1), "% об.", dr_prov,
            f"показание от {(moisture.ts + offset):%d.%m %H:%M}")
        steps.append({"title": "Дефицит влаги по датчику", "formula": "Dr = 1000·(θFC − θ)·Zr",
                      "result": f"1000·({soil.theta_fc:.3f} − {theta_pct / 100:.3f})·{zr:.2f} = {dr:.1f} мм"
                                + (" (ограничено диапазоном 0…TAW)" if dr != dr_raw else ""),
                      "provenance": dr_prov})
        if moisture.is_simulated:
            assumptions.append("Влажность почвы получена от СИМУЛЯТОРА датчика, а не от реального устройства.")
    else:
        # Water balance over the past 7 days of weather
        past_days = sorted(d for d in daily if d < today.isoformat())[-7:]
        last_irr = max((i.day for i in irrigations), default=None)
        start_idx = 0
        if last_irr and last_irr.isoformat() >= (past_days[0] if past_days else today.isoformat()):
            start_idx = next((k for k, d in enumerate(past_days) if d > last_irr.isoformat()), len(past_days))
            assumptions.append(f"Без датчика влажности: принято, что после полива {last_irr:%d.%m} почва была "
                               "доведена до полевой влагоёмкости.")
        else:
            assumptions.append("Без датчика влажности и без недавних поливов: принято, что 7 дней назад "
                               "почва была на уровне полевой влагоёмкости. Точность ниже — установите датчик "
                               "или внесите последний полив.")
        dr = 0.0
        for d in past_days[start_idx:]:
            w = daily[d]
            dd = date.fromisoformat(d)
            kc_d = kc if dap is None else stage_and_kc(crop, max(1, (dd - f.planting_date).days + 1))[1]
            dr += kc_d * float(w.get("et0_mm") or 0) - effective_rainfall(w.get("precip_mm") or 0)
            dr -= sum(i.net_mm for i in irrigations if i.day == dd)
            dr = min(taw, max(0.0, dr))
        dr_prov = "estimated"
        steps.append({"title": "Дефицит влаги по водному балансу",
                      "formula": "Dr,i = Dr,i−1 + ETc,i − Peff,i − I,i (за прошедшие дни)",
                      "result": f"Dr = {dr:.1f} мм (оценка)", "provenance": "estimated"})
    inp("dr", "Дефицит влаги в корневой зоне Dr", _r(dr, 1), "мм", dr_prov)
    ks = 1.0 if dr <= raw else max(0.0, (taw - dr) / ((1 - p) * taw))

    # ---- 5. Forecast: next 24h and 48h ---------------------------------------
    hourly = weather.get("hourly", [])[:24]
    if hourly:
        et0_24 = sum(float(h.get("et0_mm") or 0) for h in hourly)
        p_24 = sum(float(h.get("precipitation") or 0) for h in hourly)
    else:
        et0_24, p_24 = et0, float(today_w.get("precip_mm") or 0)
    etc_24 = kc * et0_24
    peff_24 = effective_rainfall(p_24)
    fut = [daily[d] for d in sorted(daily) if d > today.isoformat()]
    peff_48 = sum(effective_rainfall(float(d.get("precip_mm") or 0)) for d in fut[:2])
    p_48 = sum(float(d.get("precip_mm") or 0) for d in fut[:2])
    inp("rain_48h", "Осадки в прогнозе (2 сут.)", _r(p_48, 1), "мм", weather_prov)
    dr_24 = min(taw, max(0.0, dr + etc_24 - peff_24))
    steps.append({"title": "Прогноз на 24 часа", "formula": "Dr(+24ч) = Dr + Kc·ΣET0(24ч) − Peff(24ч)",
                  "result": f"{dr:.1f} + {etc_24:.1f} − {peff_24:.1f} = {dr_24:.1f} мм (порог RAW = {raw:.1f})",
                  "provenance": "estimated"})

    # ---- 6. Decision ----------------------------------------------------------
    rain_covers = peff_48 >= 0.5 * dr and peff_48 > 0
    decision: str
    urgency: str
    if dr >= raw:
        if rain_covers and ks >= 0.8:
            decision, urgency = "postpone_rain", "low"
        else:
            decision = "irrigate_now"
            urgency = "high" if dr >= raw + 0.5 * (taw - raw) else "medium"
    elif dr_24 >= raw:
        decision, urgency = ("postpone_rain", "low") if rain_covers else ("irrigate_24h", "medium")
    else:
        decision, urgency = "not_needed", "none"

    # Daily net demand from the forecast -> days until threshold
    fut_net = [max(0.0, kc * float(d.get("et0_mm") or 0) - effective_rainfall(float(d.get("precip_mm") or 0)))
               for d in fut[:6]]
    days_until: float | None = None
    if decision == "not_needed":
        remaining = raw - dr
        acc, days_until = 0.0, None
        for k, n in enumerate(fut_net, start=1):
            acc += n
            if acc >= remaining:
                days_until = float(k)
                break
        if days_until is None:
            avg = (sum(fut_net) / len(fut_net)) if fut_net else 0
            days_until = round(remaining / avg, 1) if avg > 0.05 else None

    should = decision in ("irrigate_now", "irrigate_24h")
    net = dr_24 if decision == "irrigate_24h" else dr
    if not should:
        net = 0.0
    gross = net / ea if should else 0.0
    volume = gross * f.area_ha * 10
    duration = volume / f.flow_rate_m3h if should and f.flow_rate_m3h > 0 else None
    if should:
        steps.append({"title": "Норма полива", "formula": "In = Dr (до полевой влагоёмкости); Ig = In / Ea; "
                      "V = Ig × S × 10",
                      "result": f"In = {net:.1f} мм; Ig = {net:.1f} / {ea:.2f} = {gross:.1f} мм; "
                                f"V = {gross:.1f} × {f.area_ha} га × 10 = {volume:.0f} м³",
                      "provenance": "estimated"})
        if duration:
            steps.append({"title": "Продолжительность", "formula": "t = V / Q (номинальная подача)",
                          "result": f"{volume:.0f} / {f.flow_rate_m3h:.0f} м³/ч = {duration:.1f} ч",
                          "provenance": "estimated"})

    # ---- 7. Timing -------------------------------------------------------------
    start_local: datetime | None = None
    timing_note = None
    if should:
        candidates = []
        for h in weather.get("hourly", [])[:24 if decision == "irrigate_now" else 36]:
            t = datetime.fromisoformat(h["time"])
            if t.hour not in GOOD_HOURS or t < now_local - timedelta(minutes=30):
                continue
            if float(h.get("precipitation") or 0) > 0.5:
                continue
            wind = float(h.get("wind_speed") or 0)
            if f.irrigation_method == "sprinkler" and wind > SPRINKLER_MAX_WIND_MS:
                continue
            score = float(h.get("et0_mm") or 0) + 0.05 * wind + 0.002 * (t - now_local).total_seconds() / 3600
            candidates.append((score, t))
        if candidates:
            start_local = min(candidates)[1]
        else:
            start_local = (now_local + timedelta(hours=1)).replace(minute=0, second=0, microsecond=0)
            timing_note = "Подходящее утреннее/вечернее окно не найдено — начать как можно раньше."
        if decision == "irrigate_now" and urgency == "high":
            first = min((t for _, t in candidates), default=start_local)
            if (first - now_local) > timedelta(hours=6):
                start_local = (now_local + timedelta(minutes=30)).replace(second=0, microsecond=0)
                timing_note = "Сильный дефицит влаги: начать полив как можно скорее, не дожидаясь вечера."
        assumptions.append("Предпочтительное время полива — 05:00–09:00 или 19:00–22:00 (меньше испарение и "
                           "ветровой снос); для дождевания исключены часы с ветром > 4 м/с.")
        if duration and duration > 8:
            timing_note = ((timing_note + " ") if timing_note else "") + (
                f"Полив длится ~{duration:.0f} ч при подаче {f.flow_rate_m3h:.0f} м³/ч — можно разбить на "
                "несколько поливов или по участкам.")

    next_check = None
    if decision == "postpone_rain":
        next_check = (now_local + timedelta(hours=24)).replace(minute=0, second=0, microsecond=0)
    elif decision == "not_needed" and days_until is not None:
        next_check = datetime.combine(today + timedelta(days=max(1, int(days_until))), datetime.min.time()) \
            + timedelta(hours=6)

    # ---- 8. Savings vs baseline (estimate) -------------------------------------
    horizon = 7
    fc_days = fut[:horizon]
    smart_net = sum(max(0.0, kc * float(d.get("et0_mm") or 0) - effective_rainfall(float(d.get("precip_mm") or 0)))
                    for d in fc_days)
    smart_net *= horizon / max(1, len(fc_days))
    smart_7d = smart_net / ea * f.area_ha * 10
    base_7d = horizon / max(1, f.baseline_interval_days) * f.baseline_depth_mm * f.area_ha * 10
    savings = {
        "horizon_days": horizon,
        "baseline_m3": round(base_7d),
        "smart_m3": round(smart_7d),
        "savings_m3": round(base_7d - smart_7d),
        "savings_pct": round((base_7d - smart_7d) / base_7d * 100, 1) if base_7d > 0 else None,
        "baseline_description": f"текущая практика: полив каждые {f.baseline_interval_days} дн. нормой "
                                f"{f.baseline_depth_mm:.0f} мм (задано пользователем)",
        "provenance": "estimated",
        "note": "Оценка: потребность культуры по прогнозу ET0 и осадков на 7 дней с учётом КПД полива, "
                "в сравнении с базовым сценарием. Не является измеренной экономией.",
    }
    if base_7d < smart_7d:
        savings["note"] += " Базовый сценарий даёт меньше воды, чем требуется культуре, — возможен недополив."

    # ---- 9. Summary --------------------------------------------------------------
    def fmt_t(t: datetime | None) -> str:
        return t.strftime("%d.%m %H:%M") if t else "—"

    if decision == "irrigate_now":
        summary = (f"Полив нужен сейчас: дефицит влаги {dr:.0f} мм превысил допустимый порог {raw:.0f} мм. "
                   f"Рекомендуемая норма {gross:.0f} мм (~{volume:.0f} м³)"
                   + (f", начало {fmt_t(start_local)}." if start_local else "."))
    elif decision == "irrigate_24h":
        summary = (f"Полив потребуется в ближайшие 24 ч: дефицит достигнет {dr_24:.0f} мм при пороге {raw:.0f} мм. "
                   f"Рекомендуется {gross:.0f} мм (~{volume:.0f} м³), начало {fmt_t(start_local)}.")
    elif decision == "postpone_rain":
        summary = (f"Полив можно отложить: в ближайшие 2 суток ожидается {p_48:.0f} мм осадков "
                   f"(эффективно ~{peff_48:.0f} мм), стресс растений пока слабый. Повторная проверка через 24 ч.")
    else:
        when = (f" Ориентировочно полив понадобится через {days_until:.0f} дн." if days_until else "")
        summary = f"Полив не нужен: дефицит {dr:.0f} мм ниже порога {raw:.0f} мм.{when}"
    if weather.get("is_demo"):
        summary += " (Расчёт на демо-погоде.)"

    return {
        **base,
        "decision": decision,
        "should_irrigate": should,
        "urgency": urgency,
        "summary": summary,
        "stage": stage,
        "stage_ru": STAGE_RU[stage],
        "days_after_planting": dap,
        "net_depth_mm": round(net, 1),
        "gross_depth_mm": round(gross, 1),
        "volume_m3": round(volume, 1),
        "duration_h": _r(duration, 1),
        "recommended_start_local": start_local.isoformat() if start_local else None,
        "recommended_start_utc": (start_local - offset).isoformat() + "Z" if start_local else None,
        "next_check_local": next_check.isoformat() if next_check else None,
        "timing_note": timing_note,
        "days_until_needed": days_until,
        "water_status": {
            "theta_pct": _r(theta_pct, 1),
            "theta_fc_pct": round(soil.theta_fc * 100, 1),
            "theta_wp_pct": round(soil.theta_wp * 100, 1),
            "theta_threshold_pct": round((soil.theta_fc - raw / (1000 * zr)) * 100, 1),
            "depletion_mm": round(dr, 1),
            "depletion_provenance": dr_prov,
            "taw_mm": round(taw, 1),
            "raw_mm": round(raw, 1),
            "p": round(p, 2),
            "ks": round(ks, 2),
            "root_depth_m": round(zr, 2),
            "kc": round(kc, 2),
            "et0_mm": round(et0, 2),
            "etc_mm": round(etc, 2),
            "rain_48h_mm": round(p_48, 1),
            "available_pct": round((1 - dr / taw) * 100, 0) if taw else None,
        },
        "savings": savings,
    }
